import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImageOff,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { BusinessProfile, Product } from '../types/index.ts';
import { saveProductImageRecord, updateProduct } from '../services/firestoreService.ts';
import { uploadProductImageFiles } from '../lib/uploadClient.ts';
import { formatINR } from '../lib/currency.ts';

import blushBloomKurtiImg from '../assets/images/blush_bloom_kurti_1797951809058.jpg';
import chocolateCakeImg from '../assets/images/prod_chocolate_cake_1797355249215.jpg';
import blackForestCakeImg from '../assets/images/nandi_black_forest_cake_1797951807625.jpg';
import redVelvetCakeImg from '../assets/images/nandi_red_velvet_cake_1797951809205.jpg';
import butterscotchCakeImg from '../assets/images/nandi_butterscotch_cake_1797951807794.jpg';
import vegPizzaImg from '../assets/images/nandi_veg_pizza_1797951809534.jpg';
import vegBurgerImg from '../assets/images/nandi_veg_burger_1797951809663.jpg';

interface MissingProductImagesImporterProps {
  businesses: BusinessProfile[];
  products: Product[];
  currentUserUid: string;
  isAdmin?: boolean;
  onComplete: () => Promise<void> | void;
  onAudit?: (action: string, targetType: string, targetId: string, summary: string) => Promise<void>;
}

interface CuratedProductPhoto {
  productId: string;
  fileName: string;
  assetUrl: string;
  label: string;
}

/**
 * Unique, product-specific photorealistic studio photographs ready to be saved permanently
 * to Firestore media_assets (/api/media/...) without modifying any other product fields.
 */
const CURATED_STUDIO_PHOTOS: CuratedProductPhoto[] = [
  {
    productId: 'prod_mxuqkrwe_uunfes',
    fileName: 'blush_bloom_kurti.jpg',
    assetUrl: blushBloomKurtiImg,
    label: 'Embroidered Cotton Kurti',
  },
  {
    productId: 'prod_mxxdb0w1_umg6y9',
    fileName: 'nandi_chocolate_cake.jpg',
    assetUrl: chocolateCakeImg,
    label: 'Chocolate Cake',
  },
  {
    productId: 'prod_mxxbtuc9_wra7y1',
    fileName: 'nandi_black_forest_cake.jpg',
    assetUrl: blackForestCakeImg,
    label: 'Black Forest Cake',
  },
  {
    productId: 'prod_mxxbtuca_avu1wf',
    fileName: 'nandi_red_velvet_cake.jpg',
    assetUrl: redVelvetCakeImg,
    label: 'Red Velvet Cake',
  },
  {
    productId: 'prod_mxxbtuca_w4aaq6',
    fileName: 'nandi_butterscotch_cake.jpg',
    assetUrl: butterscotchCakeImg,
    label: 'Butterscotch Cake',
  },
  {
    productId: 'prod_mxxbtucc_v6rab2',
    fileName: 'nandi_veg_pizza.jpg',
    assetUrl: vegPizzaImg,
    label: 'Veg Pizza',
  },
  {
    productId: 'prod_mxxbtucc_ome5ox',
    fileName: 'nandi_veg_burger.jpg',
    assetUrl: vegBurgerImg,
    label: 'Veg Burger',
  },
];

const CURATED_PHOTO_BY_PRODUCT_ID = new Map<string, CuratedProductPhoto>(
  CURATED_STUDIO_PHOTOS.map((entry) => [entry.productId, entry]),
);

const PLACEHOLDER_URL_PATTERN = /(placeholder|no[-_]?image|default[-_]?prod|via\.placeholder|picsum\.photos|dummyimage)/i;

function isProductImageMissing(product: Product): boolean {
  const urls = Array.isArray(product.imageUrls) ? product.imageUrls : [];
  const firstValid = urls.find((u) => {
    if (typeof u !== 'string') return false;
    const trimmed = u.trim();
    if (!trimmed) return false;
    if (PLACEHOLDER_URL_PATTERN.test(trimmed)) return false;
    if (trimmed.startsWith('/api/media/') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return true;
    }
    return false;
  });
  return !firstValid;
}

async function fetchBundledAssetAsFile(assetUrl: string, fileName: string): Promise<File> {
  const res = await fetch(assetUrl);
  if (!res.ok) {
    throw new Error(`Could not load studio photo "${fileName}".`);
  }
  const blob = await res.blob();
  const mime =
    blob.type === 'image/png' || blob.type === 'image/webp' || blob.type === 'image/jpeg'
      ? blob.type
      : 'image/jpeg';
  return new File([blob], fileName, { type: mime });
}

type RowStatus = 'ready' | 'saving' | 'saved' | 'error';

export function MissingProductImagesImporter({
  businesses,
  products,
  currentUserUid,
  isAdmin = false,
  onComplete,
  onAudit,
}: MissingProductImagesImporterProps) {
  const [rowState, setRowState] = useState<Record<string, { status: RowStatus; message?: string }>>({});
  const [runningBatch, setRunningBatch] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [showRemaining, setShowRemaining] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const bizMap = useMemo(() => {
    const m = new Map<string, BusinessProfile>();
    for (const b of businesses) {
      if (!b.isDeleted) m.set(b.id, b);
    }
    return m;
  }, [businesses]);

  const missingProducts = useMemo(() => {
    return products
      .filter((p) => !p.isDeleted && p.isActive !== false && isProductImageMissing(p))
      .filter((p) => {
        if (isAdmin) return true;
        const biz = bizMap.get(p.businessId);
        return Boolean(biz && biz.ownerId === currentUserUid);
      })
      .sort((a, b) => {
        const shopA = bizMap.get(a.businessId)?.name || a.businessName || '';
        const shopB = bizMap.get(b.businessId)?.name || b.businessName || '';
        return shopA.localeCompare(shopB) || a.name.localeCompare(b.name);
      });
  }, [products, bizMap, isAdmin, currentUserUid]);

  const readyToApply = useMemo(
    () =>
      missingProducts
        .map((product) => ({
          product,
          biz: bizMap.get(product.businessId),
          photo: CURATED_PHOTO_BY_PRODUCT_ID.get(product.id) ?? null,
        }))
        .filter((x): x is { product: Product; biz: BusinessProfile | undefined; photo: CuratedProductPhoto } =>
          Boolean(x.photo),
        ),
    [missingProducts, bizMap],
  );

  const remainingProducts = useMemo(
    () => missingProducts.filter((p) => !CURATED_PHOTO_BY_PRODUCT_ID.has(p.id)),
    [missingProducts],
  );

  const remainingByShop = useMemo(() => {
    const map = new Map<string, { shopName: string; businessId: string; items: Product[] }>();
    for (const p of remainingProducts) {
      const shopName = bizMap.get(p.businessId)?.name || p.businessName || 'Registered Shop';
      const existing = map.get(p.businessId);
      if (existing) {
        existing.items.push(p);
      } else {
        map.set(p.businessId, { shopName, businessId: p.businessId, items: [p] });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [remainingProducts, bizMap]);

  if (missingProducts.length === 0 && !banner && !runningBatch) {
    return null;
  }

  const persistSingleProductImage = async (product: Product, file: File, summaryLabel: string) => {
    const biz = bizMap.get(product.businessId);
    const uploaded = await uploadProductImageFiles({
      productId: product.id,
      files: [file],
    });
    if (uploaded.length === 0) {
      throw new Error('Image upload returned no URL.');
    }
    const media = uploaded[0];
    await saveProductImageRecord({
      productId: product.id,
      businessId: product.businessId,
      ownerId: isAdmin ? currentUserUid : biz?.ownerId || currentUserUid,
      imageUrl: media.imageUrl,
      fileName: media.fileName,
      mimeType: media.mimeType,
      sizeBytes: media.sizeBytes,
      sortOrder: 0,
    });
    // Strictly update ONLY imageUrls; name, description, category, price, cost price, stock & shop stay untouched
    await updateProduct(product.id, { imageUrls: [media.imageUrl] });

    if (onAudit) {
      await onAudit(
        'product_image_added',
        'product',
        product.id,
        `Added permanent studio photo for "${product.name}" (${summaryLabel})`,
      );
    }
  };

  const handleApplyCuratedBatch = async () => {
    if (runningBatch || readyToApply.length === 0) return;
    setRunningBatch(true);
    setBanner(null);
    setProgress({ done: 0, total: readyToApply.length });

    let savedCount = 0;
    const failed: string[] = [];

    for (let i = 0; i < readyToApply.length; i++) {
      const { product, photo, biz } = readyToApply[i];
      setRowState((prev) => ({
        ...prev,
        [product.id]: { status: 'saving', message: 'Uploading to cloud storage…' },
      }));

      try {
        const file = await fetchBundledAssetAsFile(photo.assetUrl, photo.fileName);
        await persistSingleProductImage(product, file, biz?.name || product.businessName || 'Shop');
        savedCount += 1;
        setRowState((prev) => ({
          ...prev,
          [product.id]: { status: 'saved', message: 'Saved permanently' },
        }));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        failed.push(`${product.name} (${msg})`);
        setRowState((prev) => ({
          ...prev,
          [product.id]: { status: 'error', message: msg },
        }));
      }
      setProgress({ done: i + 1, total: readyToApply.length });
    }

    try {
      await onComplete();
    } catch {
      // Parent handles refresh notifications
    }

    if (failed.length > 0) {
      setBanner({
        type: 'err',
        text: `Saved ${savedCount} photo(s); ${failed.length} failed: ${failed.join('; ')}. Please retry.`,
      });
    } else {
      setBanner({
        type: 'ok',
        text: `Saved ${savedCount} unique photorealistic product photo(s) permanently to Firestore (/api/media/...). All names, descriptions, categories, prices, cost prices, stock counts, and existing valid images remained untouched.`,
      });
    }
    setRunningBatch(false);
  };

  const handleManualFileUpload = async (product: Product, file: File | undefined) => {
    if (!file) return;
    setBanner(null);
    setRowState((prev) => ({
      ...prev,
      [product.id]: { status: 'saving', message: 'Uploading…' },
    }));
    try {
      const biz = bizMap.get(product.businessId);
      await persistSingleProductImage(product, file, biz?.name || product.businessName || 'Shop');
      setRowState((prev) => ({
        ...prev,
        [product.id]: { status: 'saved', message: 'Saved permanently' },
      }));
      await onComplete();
      setBanner({
        type: 'ok',
        text: `Uploaded and saved permanent photo for "${product.name}".`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setRowState((prev) => ({
        ...prev,
        [product.id]: { status: 'error', message: msg },
      }));
      setBanner({
        type: 'err',
        text: `Could not upload photo for "${product.name}": ${msg}`,
      });
    }
  };

  return (
    <section className="bg-white border border-violet-200 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#6D28D9]">
            <Sparkles className="w-4 h-4" />
            <span>
              All-Shop Image Audit · {missingProducts.length} product{missingProducts.length === 1 ? '' : 's'} missing photos
            </span>
          </div>
          <h3 className="font-display font-bold text-base text-[#0F172A]">
            Assign Missing Product Photographs
          </h3>
          <p className="text-xs text-slate-600 max-w-2xl">
            Updates only missing <code className="text-[11px]">imageUrls</code> permanently in Firestore (<code className="text-[11px]">/api/media/...</code>). Names, descriptions, categories, selling prices, cost prices, stock quantities, and all existing valid product photos are never modified.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {remainingProducts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRemaining((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              {showRemaining ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {showRemaining ? 'Hide' : 'View'} Remaining ({remainingProducts.length})
            </button>
          )}
          {readyToApply.length > 0 && (
            <button
              type="button"
              disabled={runningBatch}
              onClick={handleApplyCuratedBatch}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#6D28D9] text-white text-xs font-semibold rounded-xl hover:bg-[#5B21B6] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {runningBatch ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              {runningBatch
                ? `Saving ${progress.done}/${progress.total}…`
                : `Save ${readyToApply.length} Ready Studio Photo${readyToApply.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>

      {runningBatch && progress.total > 0 && (
        <div className="space-y-1">
          <div className="w-full h-2 bg-violet-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#6D28D9] transition-all duration-300"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Uploading {progress.done} of {progress.total} product photographs to Firestore…
          </p>
        </div>
      )}

      {banner && (
        <div
          className={`flex items-start gap-2 px-3.5 py-2.5 rounded-xl text-xs border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {readyToApply.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {readyToApply.map(({ product, biz, photo }) => {
            const st = rowState[product.id];
            return (
              <div
                key={product.id}
                className="border border-violet-200 bg-[#F7F5FC]/60 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-white overflow-hidden border-b border-violet-100">
                  <img
                    src={photo.assetUrl}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5 text-xs">
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-semibold text-[#6D28D9] truncate">
                      {biz?.name || product.businessName || 'Shop'}
                    </p>
                    <p className="font-semibold text-[#0F172A] leading-snug line-clamp-2">
                      {product.name}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-violet-100 flex items-center justify-between text-[10px] tabular-nums">
                    <span className="font-mono font-bold text-[#0F172A]">{formatINR(product.price)}</span>
                    <span
                      className={`font-semibold ${
                        st?.status === 'saved'
                          ? 'text-emerald-700'
                          : st?.status === 'saving'
                            ? 'text-[#6D28D9]'
                            : st?.status === 'error'
                              ? 'text-rose-600'
                              : 'text-violet-700'
                      }`}
                    >
                      {st?.status === 'saved'
                        ? 'Saved'
                        : st?.status === 'saving'
                          ? 'Saving…'
                          : st?.status === 'error'
                            ? 'Error'
                            : 'Ready'}
                    </span>
                  </div>
                  {st?.status === 'error' && st.message && (
                    <p className="text-[10px] text-rose-600 leading-tight">{st.message}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showRemaining && remainingByShop.length > 0 && (
        <div className="pt-2 border-t border-slate-200 space-y-4">
          {remainingByShop.map((group) => (
            <div key={group.businessId} className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0F172A]">
                  {group.shopName}{' '}
                  <span className="font-normal text-slate-500">
                    ({group.items.length} remaining without photo)
                  </span>
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {group.items.map((product) => {
                  const st = rowState[product.id];
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                          <ImageOff className="w-4 h-4 text-slate-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">{product.name}</p>
                          <p className="text-[10px] text-slate-500 tabular-nums">
                            {product.category} · {formatINR(product.price)}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[product.id] = el;
                          }}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleManualFileUpload(product, f);
                          }}
                        />
                        <button
                          type="button"
                          disabled={st?.status === 'saving' || runningBatch}
                          onClick={() => fileInputRefs.current[product.id]?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#6D28D9] bg-white border border-violet-200 rounded-lg hover:bg-violet-50 disabled:opacity-50 cursor-pointer"
                        >
                          {st?.status === 'saving' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {st?.status === 'saved' ? 'Updated' : 'Upload'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
