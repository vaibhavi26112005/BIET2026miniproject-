import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Building2, MapPin, Package, Search, Star, X } from 'lucide-react';
import type { BusinessProfile, Product, Review } from '../types/index.ts';
import { formatINR } from '../lib/currency.ts';
import { BrandLogo, SafeImage } from './BrandLogo.tsx';
import { ImageLightbox, LandscapeImage16x9, type LightboxImageState } from './ImageLightbox.tsx';
import { PriceComparisonView } from './PriceComparisonView.tsx';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from './MotionPrimitives.tsx';

interface PublicExplorerProps {
  businesses: BusinessProfile[];
  products: Product[];
  reviews: Review[];
  onBack: () => void;
  onPromptAuth: () => void;
}

type SortOption = 'recent' | 'price_asc' | 'price_desc' | 'rating';

export function PublicExplorer({ businesses, products, reviews, onBack, onPromptAuth }: PublicExplorerProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'available' | 'all'>('available');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [tab, setTab] = useState<'businesses' | 'products' | 'compare'>('businesses');
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    businesses.forEach((b) => set.add(b.category));
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [businesses, products]);

  const filteredBusinesses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return businesses.filter((b) => {
      const matchesQ = !q || b.name.toLowerCase().includes(q) || b.description.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'All' || b.category === categoryFilter;
      const matchesLoc = !locationFilter.trim() || b.location.toLowerCase().includes(locationFilter.trim().toLowerCase());
      return matchesQ && matchesCat && matchesLoc;
    });
  }, [businesses, searchTerm, categoryFilter, locationFilter]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const minP = minPrice.trim() ? Number(minPrice) : null;
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;

    const list = products.filter((p) => {
      const matchesQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        p.businessName.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'All' || p.category === categoryFilter;
      const matchesLoc =
        !locationFilter.trim() || (p.businessLocation ?? '').toLowerCase().includes(locationFilter.trim().toLowerCase());
      const matchesMin = minP === null || Number.isNaN(minP) || p.price >= minP;
      const matchesMax = maxP === null || Number.isNaN(maxP) || p.price <= maxP;
      const matchesAvail = availabilityFilter === 'all' || p.availability !== 'Out of Stock';
      return matchesQ && matchesCat && matchesLoc && matchesMin && matchesMax && matchesAvail;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.price - b.price;
      if (sortBy === 'price_desc') return b.price - a.price;
      if (sortBy === 'rating') return (b.avgRating ?? 0) - (a.avgRating ?? 0);
      return 0;
    });
  }, [products, searchTerm, categoryFilter, locationFilter, minPrice, maxPrice, availabilityFilter, sortBy]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Home
            </button>
            <BrandLogo />
          </div>
          <button
            onClick={onPromptAuth}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E1B4B] cursor-pointer whitespace-nowrap shrink-0"
          >
            Sign In to Interact
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Explore Local Businesses &amp; Compare Prices (INR)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Browse verified registered storefronts and compare product prices in ₹ INR. Sign in as a Customer to review or contact owners.
            </p>
          </div>
          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start">
            {(
              [
                { id: 'businesses', label: `Businesses (${filteredBusinesses.length})` },
                { id: 'products', label: `Products (${filteredProducts.length})` },
                { id: 'compare', label: 'Price Comparison' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  tab === item.id ? 'text-[#0F172A]' : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {tab === item.id && (
                  <motion.span
                    layoutId="explorer-tab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 bg-white rounded-md shadow-xs"
                  />
                )}
                <span className="relative z-10 whitespace-nowrap">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Search & Filters (Businesses & Products tabs; Price Comparison has its own dedicated panel) */}
        {tab !== 'compare' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 space-y-3">
          <div className="grid sm:grid-cols-4 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search businesses, products, or categories..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="City (e.g. Bengaluru, Mumbai)"
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <input
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min Price (₹)"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max Price (₹)"
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <select
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value as 'available' | 'all')}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="available">Available Only</option>
              <option value="all">Include Out of Stock</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="recent">Sort: Recently Added</option>
              <option value="price_asc">Sort: Lowest Price</option>
              <option value="price_desc">Sort: Highest Price</option>
              <option value="rating">Sort: Highest Rated</option>
            </select>
          </div>
        </div>
        )}

        <AnimatePresence mode="wait">
        {tab === 'businesses' && (
          <motion.div
            key="tab-businesses"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
          {businesses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#0F172A]">
                No businesses available yet. Be the first to register your business.
              </p>
            </div>
          ) : filteredBusinesses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No businesses match your current search filters.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredBusinesses.map((biz, idx) => (
                <motion.div
                  key={biz.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: Math.min(idx * 0.05, 0.3), ease: EASE_OUT_EXPO }}
                  whileHover={{ y: -4 }}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-indigo-200 hover:shadow-md transition-colors"
                >
                  <div className="border-b border-slate-200">
                    <LandscapeImage16x9
                      src={biz.imageUrls?.[0] || biz.logoUrl}
                      alt={biz.name}
                      fallbackTitle={biz.name}
                      imgClassName="transition-transform duration-500 ease-out group-hover:scale-105"
                      onExpand={setLightboxImg}
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-slate-500 mb-1.5">
                        <span>{biz.category}</span>
                        <span className="mx-1.5">·</span>
                        <span>{biz.location}</span>
                      </div>
                      <h3 className="font-display font-bold text-lg text-[#0F172A] mb-2">{biz.name}</h3>
                      <p className="text-sm text-slate-600 line-clamp-3 mb-4">{biz.description}</p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {biz.workingHours || 'Mon–Sat'}
                      </span>
                      <button
                        onClick={onPromptAuth}
                        className="font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                      >
                        Connect / Review →
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
          </motion.div>
        )}

        {tab === 'products' && (
          <motion.div
            key="tab-products"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
          {products.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Package className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#0F172A]">
                No businesses available yet. Be the first to register your business.
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No products match your search or price filters.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((prod, idx) => (
                <motion.div
                  key={prod.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: Math.min(idx * 0.05, 0.3), ease: EASE_OUT_EXPO }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => {
                    setPreviewProduct(prod);
                    setActiveGalleryIdx(0);
                  }}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col cursor-pointer hover:border-indigo-200 hover:shadow-md transition-colors"
                >
                  <div className="border-b border-slate-200">
                    <LandscapeImage16x9
                      src={prod.imageUrls?.[0]}
                      alt={prod.name}
                      fallbackTitle={prod.name}
                      imgClassName="transition-transform duration-500 ease-out group-hover:scale-105"
                      onExpand={setLightboxImg}
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-slate-500 mb-1">
                        <span>{prod.category}</span>
                        <span className="mx-1.5">·</span>
                        <span>{prod.availability}</span>
                      </div>
                      <h3 className="font-display font-bold text-base text-[#0F172A]">{prod.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5 mb-2">
                        {prod.businessName} · {prod.businessLocation || 'Local'}
                      </p>
                      <p className="text-sm text-slate-600 line-clamp-2 mb-4">{prod.description}</p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="font-mono font-bold text-lg text-[#0F172A] tabular-nums">
                        {formatINR(prod.price)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-600 tabular-nums">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                        {(prod.avgRating ?? 4.8).toFixed(1)}
                      </span>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
          </motion.div>
        )}

        {tab === 'compare' && (
          <motion.div
            key="tab-compare"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <PriceComparisonView
              businesses={businesses}
              products={products}
              reviews={reviews}
              onViewDetails={(prod) => {
                setPreviewProduct(prod);
                setActiveGalleryIdx(0);
              }}
              onPromptAuth={onPromptAuth}
            />
          </motion.div>
        )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
      {previewProduct && (
        <motion.div
          key="product-preview-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewProduct(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={SPRING_SNAPPY}
            className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto relative shadow-xl"
          >
            <button
              onClick={() => setPreviewProduct(null)}
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="rounded-xl overflow-hidden border border-slate-200 mb-3 relative group">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${previewProduct.id}_${activeGalleryIdx}`}
                  initial={{ opacity: 0.2, scale: 1.02 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0.2 }}
                  transition={{ duration: 0.2 }}
                  className="w-full"
                >
                  <LandscapeImage16x9
                    src={previewProduct.imageUrls?.[activeGalleryIdx] || previewProduct.imageUrls?.[0]}
                    alt={previewProduct.name}
                    fallbackTitle={previewProduct.name}
                    onExpand={setLightboxImg}
                    showExpandHint
                  />
                </motion.div>
              </AnimatePresence>
            </div>
            {previewProduct.imageUrls && previewProduct.imageUrls.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
                {previewProduct.imageUrls.map((url, idx) => (
                  <button
                    key={`${url}_${idx}`}
                    type="button"
                    onClick={() => setActiveGalleryIdx(idx)}
                    className={`w-20 aspect-video rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-transform ${
                      activeGalleryIdx === idx ? 'border-[#4F46E5] scale-[1.03]' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <SafeImage src={url} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-slate-500">
              {previewProduct.category} · {previewProduct.availability} ({previewProduct.stockQuantity} in stock)
            </p>
            <div className="flex items-start justify-between gap-4 mt-1">
              <h3 className="font-display text-xl font-bold text-[#0F172A]">{previewProduct.name}</h3>
              <span className="font-mono text-xl font-bold text-[#0F172A] tabular-nums">
                {formatINR(previewProduct.price)}
              </span>
            </div>
            <p className="text-xs font-medium text-[#4F46E5] mt-0.5 mb-3">
              {previewProduct.businessName} · {previewProduct.businessLocation || 'Local'}
            </p>
            <p className="text-sm text-slate-600 mb-5">{previewProduct.description}</p>
            <motion.button
              whileTap={{ scale: 0.98 }}
              onClick={onPromptAuth}
              className="w-full py-2.5 bg-[#0F172A] text-white text-xs font-semibold rounded-lg hover:bg-[#1E1B4B] cursor-pointer"
            >
              Sign In to Contact Business or Review
            </motion.button>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      <ImageLightbox image={lightboxImg} onClose={() => setLightboxImg(null)} />
    </div>
  );
}
