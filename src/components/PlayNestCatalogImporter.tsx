import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Camera,
  Sparkles,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { BusinessProfile, Product } from '../types/index.ts';
import {
  PLAYNEST_ADDITIONAL_15_PRODUCTS,
  PLAYNEST_ALREADY_ADDED_TITLE_SET,
  PLAYNEST_PHOTO_UPGRADE_KEYS,
  PLAYNEST_PHOTO_UPGRADE_STORAGE_PREFIX,
  PLAYNEST_TARGET_BUSINESS_ID,
  PLAYNEST_TARGET_BUSINESS_NAME,
  computeProductProfit,
  normalizeProductTitle,
} from '../data/playnestNewProducts.ts';
import {
  createProduct,
  saveProductImageRecord,
  updateProduct,
} from '../services/firestoreService.ts';
import { uploadProductImageFiles } from '../lib/uploadClient.ts';
import { formatINR } from '../lib/currency.ts';

interface PlayNestCatalogImporterProps {
  businesses: BusinessProfile[];
  products: Product[];
  currentUserUid: string;
  isAdmin?: boolean;
  onComplete: () => Promise<void> | void;
  onAudit?: (action: string, targetType: string, targetId: string, summary: string) => Promise<void>;
}

type RowAction = 'create' | 'upgrade_photo' | 'done';
type RowStatus = 'ready' | 'upgrade_ready' | 'exists' | 'saving' | 'added' | 'upgraded' | 'error';

function loadUpgradedKeySet(businessId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${PLAYNEST_PHOTO_UPGRADE_STORAGE_PREFIX}${businessId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveUpgradedKeySet(businessId: string, keys: Set<string>): void {
  try {
    localStorage.setItem(
      `${PLAYNEST_PHOTO_UPGRADE_STORAGE_PREFIX}${businessId}`,
      JSON.stringify(Array.from(keys)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Loads a bundled photo or SVG illustration URL and guarantees a JPEG/raster File
 * so permanent Firestore media_assets uploads always pass firestore.rules MIME checks.
 */
async function loadAssetAsUploadFile(assetUrl: string, fileName: string, isSvg: boolean): Promise<File> {
  const resp = await fetch(assetUrl);
  if (!resp.ok) {
    throw new Error(`Could not load image asset "${fileName}".`);
  }
  const blob = await resp.blob();
  const isSvgBlob = isSvg || blob.type === 'image/svg+xml' || /\.svg($|\?)/i.test(assetUrl);

  if (!isSvgBlob && (blob.type === 'image/jpeg' || blob.type === 'image/png' || blob.type === 'image/webp')) {
    return new File([blob], fileName, { type: blob.type });
  }

  const svgObjectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not render illustration "${fileName}".`));
      el.src = svgObjectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable to convert image.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`Failed to encode "${fileName}" as JPEG.`))),
        'image/jpeg',
        0.9,
      );
    });
    const jpegName = fileName.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([jpegBlob], jpegName, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(svgObjectUrl);
  }
}

export function PlayNestCatalogImporter({
  businesses,
  products,
  currentUserUid,
  isAdmin = false,
  onComplete,
  onAudit,
}: PlayNestCatalogImporterProps) {
  const [rowState, setRowState] = useState<Record<string, { status: RowStatus; message?: string }>>({});
  const [upgradedKeys, setUpgradedKeys] = useState<Set<string>>(() =>
    loadUpgradedKeySet(PLAYNEST_TARGET_BUSINESS_ID),
  );
  const [running, setRunning] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const playNestBiz = useMemo(
    () =>
      businesses.find(
        (b) => b.id === PLAYNEST_TARGET_BUSINESS_ID && !b.isDeleted,
      ) ?? null,
    [businesses],
  );

  // Map existing PlayNest product docs strictly by businessId === biz_mxxg4dtx_1b39in
  const existingPlayNestMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (p.businessId === PLAYNEST_TARGET_BUSINESS_ID && !p.isDeleted) {
        map.set(normalizeProductTitle(p.name), p);
      }
    }
    return map;
  }, [products]);

  const itemPlan = useMemo(() => {
    return PLAYNEST_ADDITIONAL_15_PRODUCTS.map((item) => {
      const normName = normalizeProductTitle(item.name);
      const existingDoc = existingPlayNestMap.get(normName) ?? null;
      const isBatch1 = PLAYNEST_ALREADY_ADDED_TITLE_SET.has(normName);
      const isUpgradeCandidate =
        PLAYNEST_PHOTO_UPGRADE_KEYS.has(item.key) &&
        Boolean(existingDoc) &&
        !upgradedKeys.has(item.key);

      const action: RowAction = existingDoc
        ? isUpgradeCandidate
          ? 'upgrade_photo'
          : 'done'
        : isBatch1
          ? 'done'
          : 'create';

      const local = rowState[item.key];
      const status: RowStatus =
        local?.status === 'saving' ||
        local?.status === 'error' ||
        local?.status === 'added' ||
        local?.status === 'upgraded'
          ? local.status
          : action === 'upgrade_photo'
            ? 'upgrade_ready'
            : action === 'create'
              ? 'ready'
              : 'exists';

      return { item, existingDoc, action, status, message: local?.message };
    });
  }, [existingPlayNestMap, upgradedKeys, rowState]);

  const createCount = itemPlan.filter((x) => x.action === 'create').length;
  const upgradeCount = itemPlan.filter((x) => x.action === 'upgrade_photo').length;
  const pendingTotal = createCount + upgradeCount;

  const isAuthorized = Boolean(
    playNestBiz && (currentUserUid === playNestBiz.ownerId || isAdmin),
  );
  if (!playNestBiz || !isAuthorized || (pendingTotal === 0 && !running && !banner)) {
    return null;
  }

  const actionableItems = itemPlan.filter((x) => x.action !== 'done');
  const photoReadyCount = PLAYNEST_ADDITIONAL_15_PRODUCTS.filter((p) => p.assetFormat === 'photo').length;

  const handleRunUpdates = async () => {
    if (!playNestBiz || running || actionableItems.length === 0) return;
    setRunning(true);
    setBanner(null);

    const nextUpgraded = new Set<string>(upgradedKeys);
    const total = actionableItems.length;
    setProgress({ done: 0, total });

    let createdCount = 0;
    let upgradedCount = 0;
    let errorCount = 0;
    const failedNames: string[] = [];

    for (let i = 0; i < total; i++) {
      const { item, existingDoc, action } = actionableItems[i];
      setRowState((prev) => ({
        ...prev,
        [item.key]: {
          status: 'saving',
          message:
            action === 'upgrade_photo'
              ? 'Uploading photorealistic photo…'
              : 'Creating product & uploading image…',
        },
      }));

      try {
        const file = await loadAssetAsUploadFile(
          item.assetUrl,
          item.fileName,
          item.assetFormat === 'illustration',
        );

        if (action === 'upgrade_photo' && existingDoc) {
          // Upload new realistic photo permanently & replace ONLY imageUrls on existing product doc
          const uploaded = await uploadProductImageFiles({
            productId: existingDoc.id,
            files: [file],
          });

          if (uploaded.length === 0) {
            throw new Error('Image upload returned no URL.');
          }

          const media = uploaded[0];
          await saveProductImageRecord({
            productId: existingDoc.id,
            businessId: playNestBiz.id,
            ownerId: isAdmin ? currentUserUid : playNestBiz.ownerId,
            imageUrl: media.imageUrl,
            fileName: media.fileName,
            mimeType: media.mimeType,
            sizeBytes: media.sizeBytes,
            sortOrder: 0,
          });
          // Strictly update ONLY imageUrls; name, description, category, price, cost, profit & stock untouched
          await updateProduct(existingDoc.id, { imageUrls: [media.imageUrl] });

          if (onAudit) {
            await onAudit(
              'product_image_upgraded',
              'product',
              existingDoc.id,
              `Upgraded photo for "${item.name}" to studio photograph`,
            );
          }

          nextUpgraded.add(item.key);
          saveUpgradedKeySet(playNestBiz.id, nextUpgraded);
          setUpgradedKeys(new Set(nextUpgraded));

          upgradedCount += 1;
          setRowState((prev) => ({
            ...prev,
            [item.key]: { status: 'upgraded', message: 'Photo upgraded in Firestore' },
          }));
        } else if (action === 'create') {
          const newProdId = await createProduct({
            businessId: playNestBiz.id,
            businessName: playNestBiz.name,
            businessLocation: playNestBiz.location || 'Davangere',
            ownerId: playNestBiz.ownerId,
            name: item.name,
            description: item.description,
            category: item.category,
            price: item.price,
            costPrice: item.costPrice,
            stockQuantity: item.stockQuantity,
            availability: item.availability,
            imageUrls: [],
            isSample: false,
          });

          if (!newProdId) {
            throw new Error(`Failed to create product "${item.name}".`);
          }

          const uploaded = await uploadProductImageFiles({
            productId: newProdId,
            files: [file],
          });

          if (uploaded.length > 0) {
            const media = uploaded[0];
            await saveProductImageRecord({
              productId: newProdId,
              businessId: playNestBiz.id,
              ownerId: isAdmin ? currentUserUid : playNestBiz.ownerId,
              imageUrl: media.imageUrl,
              fileName: media.fileName,
              mimeType: media.mimeType,
              sizeBytes: media.sizeBytes,
              sortOrder: 0,
            });
            await updateProduct(newProdId, { imageUrls: [media.imageUrl] });
          }

          if (PLAYNEST_PHOTO_UPGRADE_KEYS.has(item.key)) {
            nextUpgraded.add(item.key);
            saveUpgradedKeySet(playNestBiz.id, nextUpgraded);
            setUpgradedKeys(new Set(nextUpgraded));
          }

          if (onAudit) {
            await onAudit(
              'product_created',
              'product',
              newProdId,
              `Added "${item.name}" (${formatINR(item.price)}) to ${playNestBiz.name}`,
            );
          }

          createdCount += 1;
          setRowState((prev) => ({
            ...prev,
            [item.key]: { status: 'added', message: 'Saved with permanent photo' },
          }));
        }
      } catch (err: unknown) {
        errorCount += 1;
        const msg = err instanceof Error ? err.message : 'Failed to update product.';
        failedNames.push(`${item.name} (${msg})`);
        setRowState((prev) => ({
          ...prev,
          [item.key]: { status: 'error', message: msg },
        }));
      }

      setProgress({ done: i + 1, total });
    }

    try {
      await onComplete();
    } catch {
      // Refresh errors surface via parent dashboard
    }

    if (errorCount > 0) {
      setBanner({
        type: 'err',
        text: `Upgraded ${upgradedCount} photo(s), added ${createdCount} product(s), ${errorCount} failed: ${failedNames.join('; ')}. Please retry.`,
      });
    } else {
      const parts: string[] = [];
      if (upgradedCount > 0) parts.push(`upgraded ${upgradedCount} product photo(s)`);
      if (createdCount > 0) parts.push(`added ${createdCount} new product(s)`);
      setBanner({
        type: 'ok',
        text: `Successfully ${parts.join(' and ')} for ${PLAYNEST_TARGET_BUSINESS_NAME}. All prices, costs, descriptions, stock levels, Batch 1 items, and FunZone Toys were left untouched.`,
      });
    }
    setRunning(false);
  };

  const buttonLabel = running
    ? `Updating ${progress.done}/${progress.total}…`
    : upgradeCount > 0 && createCount === 0
      ? `Upgrade ${upgradeCount} Product Photo${upgradeCount === 1 ? '' : 's'} in Firestore`
      : createCount > 0 && upgradeCount === 0
        ? `Add ${createCount} Product${createCount === 1 ? '' : 's'} to PlayNest`
        : pendingTotal > 0
          ? `Apply ${pendingTotal} Updates (Upgrade ${upgradeCount} + Add ${createCount})`
          : 'All Photos Upgraded';

  return (
    <section className="mb-6 bg-white border border-blue-200 rounded-2xl p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
            <Sparkles className="w-4 h-4" />
            <span>PlayNest Photo Upgrade · {photoReadyCount}/15 Photorealistic Studio Shots ({playNestBiz.id})</span>
          </div>
          <h3 className="font-display font-bold text-base text-[#0F172A]">
            {upgradeCount > 0 && createCount === 0
              ? `Replace ${upgradeCount} PlayNest Illustration${upgradeCount === 1 ? '' : 's'} with Realistic Studio Photos`
              : `Update ${PLAYNEST_TARGET_BUSINESS_NAME} Product Photos`}
          </h3>
          <p className="text-xs text-slate-600">
            Replaces only the image URLs permanently in Firestore (<code className="text-[11px]">/api/media/...</code>) using 6 newly shot photorealistic product photographs (including Mini City Emergency Vehicle Collection). All names, descriptions, categories, prices, cost prices, profits, stock counts, Batch 1 items, and FunZone Toys stay untouched. 3 remaining illustrations can be upgraded next.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-2.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {expanded ? 'Hide Preview' : 'Preview'}
          </button>

          <button
            type="button"
            disabled={running || pendingTotal === 0}
            onClick={handleRunUpdates}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#2563EB] text-white text-xs font-semibold rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : pendingTotal === 0 ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
            {buttonLabel}
          </button>
        </div>
      </div>

      {running && progress.total > 0 && (
        <div className="space-y-1">
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Uploading &amp; saving {progress.done} of {progress.total} permanent images in Firestore…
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

      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {itemPlan.map(({ item, status, message }) => {
            const { profitPerUnit, profitMarginPct } = computeProductProfit(item.price, item.costPrice);
            return (
              <div
                key={item.key}
                className={`border rounded-xl overflow-hidden flex flex-col ${
                  status === 'upgrade_ready'
                    ? 'border-blue-300 bg-blue-50/30'
                    : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="aspect-[4/3] bg-white overflow-hidden border-b border-slate-100">
                  <img
                    src={item.assetUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-medium text-[#2563EB] truncate">{item.category}</span>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          item.assetFormat === 'photo' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.assetFormat === 'photo' ? 'Photo' : 'Next Batch'}
                      </span>
                    </div>
                    <p className="font-semibold text-[#0F172A] leading-snug line-clamp-2">{item.name}</p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 space-y-1 tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-sm text-[#0F172A]">{formatINR(item.price)}</span>
                      <span className="text-[10px] font-semibold text-emerald-700">
                        +{formatINR(profitPerUnit)} ({profitMarginPct}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-0.5 text-[10px]">
                      <span className="text-slate-500">Stock {item.stockQuantity}</span>
                      <span
                        className={`font-semibold ${
                          status === 'upgraded' || status === 'added' || status === 'exists'
                            ? 'text-emerald-700'
                            : status === 'upgrade_ready' || status === 'saving'
                              ? 'text-[#2563EB]'
                              : status === 'error'
                                ? 'text-rose-600'
                                : 'text-slate-600'
                        }`}
                      >
                        {status === 'upgraded'
                          ? 'Photo Updated'
                          : status === 'upgrade_ready'
                            ? 'New Photo Ready'
                            : status === 'added'
                              ? 'Saved'
                              : status === 'exists'
                                ? item.assetFormat === 'photo'
                                  ? 'Studio Photo'
                                  : 'Pending Batch'
                                : status === 'saving'
                                  ? 'Saving…'
                                  : status === 'error'
                                    ? 'Error'
                                    : 'Ready'}
                      </span>
                    </div>
                    {message && status === 'error' && (
                      <p className="text-[10px] text-rose-600 leading-tight">{message}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
