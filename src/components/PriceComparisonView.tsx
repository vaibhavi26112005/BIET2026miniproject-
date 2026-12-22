import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  MapPin,
  MessageSquare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Store,
  Tag,
  TrendingDown,
  X,
} from 'lucide-react';
import type { BusinessProfile, Product, Review } from '../types/index.ts';
import {
  buildPriceComparison,
  type ComparisonFilters,
  type ComparisonSortOption,
  type PublicComparisonItem,
} from '../lib/productComparison.ts';
import { formatINR } from '../lib/currency.ts';
import { SafeImage } from './BrandLogo.tsx';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from './MotionPrimitives.tsx';

interface PriceComparisonViewProps {
  businesses: BusinessProfile[];
  products: Product[];
  reviews: Review[];
  onViewDetails: (product: Product) => void;
  onVisitShop?: (business: BusinessProfile) => void;
  onPromptAuth?: () => void;
  /** Optional hook so CustomerDashboard preserves real search demand tracking */
  onSearchChange?: (payload: {
    query: string;
    category: string;
    location: string;
    minPrice: string;
    maxPrice: string;
    matchedProducts: Product[];
  }) => void;
}

const DEFAULT_FILTERS: ComparisonFilters = {
  query: '',
  shopId: 'All',
  category: 'All',
  location: '',
  minPrice: '',
  maxPrice: '',
  inStockOnly: false,
  minRating: 'all',
  sort: 'price_asc',
};

function formatReviewDate(val: unknown): string {
  if (!val) return '';
  try {
    if (
      typeof val === 'object' &&
      val !== null &&
      'toDate' in val &&
      typeof (val as { toDate: () => Date }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    if (
      typeof val === 'object' &&
      val !== null &&
      'seconds' in val &&
      typeof (val as { seconds: number }).seconds === 'number'
    ) {
      return new Date((val as { seconds: number }).seconds * 1000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
  } catch {
    // ignore
  }
  return '';
}

function StarRatingRow({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = rating >= n - 0.25;
        return (
          <Star
            key={n}
            className={`${cls} ${
              filled ? 'fill-amber-400 text-amber-400' : 'text-slate-300 fill-slate-100'
            }`}
          />
        );
      })}
    </span>
  );
}

export function PriceComparisonView({
  businesses,
  products,
  reviews,
  onViewDetails,
  onVisitShop,
  onPromptAuth,
  onSearchChange,
}: PriceComparisonViewProps) {
  const [filters, setFilters] = useState<ComparisonFilters>(DEFAULT_FILTERS);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(true);
  const [reviewModalItem, setReviewModalItem] = useState<PublicComparisonItem | null>(null);

  const comparison = useMemo(
    () => buildPriceComparison({ products, businesses, reviews, filters }),
    [products, businesses, reviews, filters],
  );

  // Quick-search suggestions built dynamically from real Firestore categories
  const quickSearchTerms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      if (p.isDeleted || p.isActive === false) continue;
      const cat = (p.category || '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  }, [products]);

  // Notify parent dashboard for search analytics (CustomerDashboard only)
  useEffect(() => {
    if (!onSearchChange) return;
    const matchedProducts = comparison.groups.flatMap((g) => g.items.map((it) => it.rawProduct));
    onSearchChange({
      query: filters.query,
      category: filters.category,
      location: filters.location,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      matchedProducts,
    });
  }, [
    onSearchChange,
    filters.query,
    filters.category,
    filters.location,
    filters.minPrice,
    filters.maxPrice,
    comparison.groups,
  ]);

  const hasActiveFilter =
    Boolean(filters.query.trim()) ||
    filters.shopId !== 'All' ||
    filters.category !== 'All' ||
    Boolean(filters.location.trim()) ||
    Boolean(filters.minPrice.trim()) ||
    Boolean(filters.maxPrice.trim()) ||
    filters.inStockOnly ||
    filters.minRating !== 'all';

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const updateFilter = <K extends keyof ComparisonFilters>(key: K, value: ComparisonFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-6 bg-[#F7F5FC] rounded-2xl p-4 sm:p-6 border border-[#E9E3F8]">
      {/* A. Page Heading */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1E1B4B] tracking-tight">
            Price Comparison
          </h2>
          <p className="text-sm text-slate-600">
            Compare prices, ratings and find the best deal!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span>
            <strong className="font-semibold text-[#1E1B4B]">{comparison.totalProducts}</strong> products
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            <strong className="font-semibold text-[#1E1B4B]">{comparison.totalShops}</strong> shops
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            <strong className="font-semibold text-[#1E1B4B]">{comparison.groups.length}</strong> comparison{' '}
            {comparison.groups.length === 1 ? 'group' : 'groups'}
          </span>
        </div>
      </div>

      {/* B. Search & Filter Section */}
      <div className="bg-white border border-[#E6E0F5] rounded-2xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(76,29,149,0.05)] space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6D28D9] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => updateFilter('query', e.target.value)}
              placeholder="Search products, categories, or keywords (e.g. Toys, Teddy Bear, Building Blocks, Laptop)..."
              className="w-full pl-10 pr-9 py-2.5 text-sm bg-[#FBFAFF] border border-[#DDD6FE] rounded-xl text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/25 focus:border-[#7C3AED]"
            />
            {filters.query && (
              <button
                type="button"
                onClick={() => updateFilter('query', '')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={filters.sort}
              onChange={(e) => updateFilter('sort', e.target.value as ComparisonSortOption)}
              aria-label="Sort products"
              className="px-3.5 py-2.5 text-sm bg-white border border-[#DDD6FE] rounded-xl text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/25 focus:border-[#7C3AED]"
            >
              <option value="price_asc">Lowest Price First</option>
              <option value="price_desc">Highest Price First</option>
              <option value="rating">Highest Rated First</option>
              <option value="most_reviewed">Most Reviewed</option>
              <option value="recent">Recently Added</option>
            </select>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#5B21B6] bg-[#F3EEFF] hover:bg-[#EAE1FF] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters
            </button>
          </div>
        </div>

        {/* Dynamic quick-category shortcuts derived strictly from Firestore */}
        {quickSearchTerms.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-slate-500">Quick browse:</span>
            {quickSearchTerms.map((term) => {
              const active = filters.category === term && !filters.query.trim();
              return (
                <button
                  key={term}
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      query: '',
                      category: prev.category === term ? 'All' : term,
                    }))
                  }
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-[#F5F2FC] text-[#4C1D95] hover:bg-[#EAE2FB]'
                  }`}
                >
                  {term}
                </button>
              );
            })}
          </div>
        )}

        {showAdvancedFilters && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Shop</label>
              <select
                value={filters.shopId}
                onChange={(e) => updateFilter('shopId', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="All">All Shops ({comparison.availableShops.length})</option>
                {comparison.availableShops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
              <select
                value={filters.category}
                onChange={(e) => updateFilter('category', e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="All">All Categories</option>
                {comparison.availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                City / Location
              </label>
              <input
                type="text"
                list="cmp-location-options"
                value={filters.location}
                onChange={(e) => updateFilter('location', e.target.value)}
                placeholder="Any city"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED]"
              />
              <datalist id="cmp-location-options">
                {comparison.availableLocations.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Price Range (₹)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  value={filters.minPrice}
                  onChange={(e) => updateFilter('minPrice', e.target.value)}
                  placeholder="Min"
                  aria-label="Minimum price in INR"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED] tabular-nums"
                />
                <span className="text-slate-400 text-xs">-</span>
                <input
                  type="number"
                  min="0"
                  value={filters.maxPrice}
                  onChange={(e) => updateFilter('maxPrice', e.target.value)}
                  placeholder="Max"
                  aria-label="Maximum price in INR"
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED] tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rating</label>
              <select
                value={filters.minRating}
                onChange={(e) =>
                  updateFilter('minRating', e.target.value as ComparisonFilters['minRating'])
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#7C3AED]"
              >
                <option value="all">Any Rating</option>
                <option value="4">4+ Stars</option>
                <option value="3">3+ Stars</option>
                <option value="2">2+ Stars</option>
                <option value="has_reviews">Has Customer Reviews</option>
              </select>
            </div>

            <div className="flex flex-col justify-end gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none py-1">
                <input
                  type="checkbox"
                  checked={filters.inStockOnly}
                  onChange={(e) => updateFilter('inStockOnly', e.target.checked)}
                  className="rounded border-slate-300 text-[#6D28D9] focus:ring-[#7C3AED]"
                />
                In Stock Only
              </label>

              <button
                type="button"
                onClick={resetFilters}
                disabled={!hasActiveFilter}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* C. Empty State */}
      {comparison.groups.length === 0 ? (
        <div className="bg-white border border-[#E6E0F5] rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#F3EEFF] text-[#6D28D9] flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="font-display font-bold text-lg text-[#1E1B4B]">
            No matching products found
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Try searching a broader term like &ldquo;Toys&rdquo;, &ldquo;Building Blocks&rdquo;, &ldquo;Laptop&rdquo;, or adjust your price and shop filters.
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-xl cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        /* D. Category-Wise Side-by-Side Comparison Groups */
        <div className="space-y-8">
          {comparison.groups.map((group) => (
            <section
              key={group.id}
              className="bg-white border border-[#E6E0F5] rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(76,29,149,0.05)]"
            >
              {/* E. Group Header & Comparison Summary */}
              <div className="p-4 sm:p-5 border-b border-[#EFEAF9] bg-gradient-to-r from-[#FAF8FF] via-white to-[#F7F5FC] space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#6D28D9]">{group.parentCategory}</p>
                    <h3 className="font-display font-bold text-lg sm:text-xl text-[#1E1B4B]">
                      {group.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{group.subtitle}</p>
                  </div>

                  {group.savingsMessage && (
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shrink-0 self-start lg:self-center">
                      <TrendingDown className="w-4 h-4 shrink-0 text-emerald-600" />
                      <span>{group.savingsMessage}</span>
                    </div>
                  )}
                </div>

                {/* Clean Summary Metrics Strip */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[#EFEAF9] text-xs text-slate-600 tabular-nums">
                  <span>
                    <strong className="font-semibold text-[#0F172A]">{group.productCount}</strong>{' '}
                    {group.productCount === 1 ? 'product' : 'products'}
                  </span>
                  <span>
                    <strong className="font-semibold text-[#0F172A]">{group.shopCount}</strong>{' '}
                    {group.shopCount === 1 ? 'shop' : 'shops'}
                  </span>
                  <span>
                    Lowest:{' '}
                    <strong className="font-mono font-bold text-emerald-700">
                      {formatINR(group.lowestPrice)}
                    </strong>
                  </span>
                  {group.isComparable && (
                    <>
                      <span>
                        Highest:{' '}
                        <strong className="font-mono font-semibold text-[#0F172A]">
                          {formatINR(group.highestPrice)}
                        </strong>
                      </span>
                      <span>
                        Difference:{' '}
                        <strong className="font-mono font-semibold text-[#6D28D9]">
                          {formatINR(group.priceDifference)}
                        </strong>
                      </span>
                      <span>
                        Lowest-priced shop:{' '}
                        <strong className="font-semibold text-[#0F172A]">
                          {group.lowestShopName}
                        </strong>
                      </span>
                    </>
                  )}
                  {!group.isComparable && (
                    <span className="text-slate-500">
                      Available in 1 shop only — no comparable alternatives found yet.
                    </span>
                  )}
                </div>
              </div>

              {/* Side-by-Side Comparison Cards Grid */}
              <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
                {group.items.map((item) => {
                  const isOutOfStock =
                    item.availability === 'Out of Stock' || item.stockQuantity <= 0;
                  const isLowStock = item.availability === 'Low Stock';

                  return (
                    <article
                      key={item.id}
                      className={`group flex flex-col rounded-2xl overflow-hidden border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                        item.isLowestPrice
                          ? 'bg-emerald-50/20 border-emerald-300 ring-1 ring-emerald-200/70'
                          : 'bg-white border-slate-200 hover:border-[#C4B5FD]'
                      }`}
                    >
                      {/* Product Photo (4:3) */}
                      <div className="relative aspect-[4/3] bg-slate-50 border-b border-slate-100 overflow-hidden">
                        <SafeImage
                          src={item.imageUrls[0]}
                          alt={item.name}
                          fallbackTitle={item.name}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        {item.isLowestPrice && (
                          <div className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold shadow-sm">
                            <Tag className="w-3 h-3" />
                            Lowest Price
                          </div>
                        )}
                      </div>

                      {/* Card Body */}
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-2.5">
                          {/* Shop Logo + Name + Match Context */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-[#F5F2FC] border border-[#E6E0F5] overflow-hidden shrink-0 flex items-center justify-center">
                                {item.businessLogoUrl ? (
                                  <SafeImage
                                    src={item.businessLogoUrl}
                                    alt={`${item.businessName} logo`}
                                    fallbackTitle={item.businessName.slice(0, 2)}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Store className="w-3.5 h-3.5 text-[#6D28D9]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#1E1B4B] truncate">
                                  {item.businessName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  {item.businessLocation}
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] font-medium text-slate-500 shrink-0">
                              {item.matchLabel}
                            </span>
                          </div>

                          {/* Product Name & Description */}
                          <div>
                            <h4 className="font-display font-bold text-base text-[#0F172A] leading-snug line-clamp-2">
                              {item.name}
                            </h4>
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                              {item.description || `Listed under ${item.category}.`}
                            </p>
                          </div>

                          {/* Real Customer Rating & Reviews Row */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {item.reviewCount > 0 && item.avgRating !== null ? (
                                <>
                                  <StarRatingRow rating={item.avgRating} />
                                  <span className="text-xs font-semibold text-[#0F172A] tabular-nums">
                                    {item.avgRating.toFixed(1)}
                                  </span>
                                  <span className="text-[11px] text-slate-500 tabular-nums">
                                    ({item.reviewCount}{' '}
                                    {item.reviewCount === 1 ? 'review' : 'reviews'})
                                  </span>
                                </>
                              ) : (
                                <span className="text-[11px] text-slate-500">No reviews yet</span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => setReviewModalItem(item)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6D28D9] hover:text-[#4C1D95] cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <MessageSquare className="w-3 h-3" />
                              Reviews
                            </button>
                          </div>
                        </div>

                        {/* Price, Availability & Actions */}
                        <div className="pt-3 border-t border-slate-100 space-y-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span
                              className={`font-mono font-bold text-xl tabular-nums ${
                                item.isLowestPrice ? 'text-emerald-700' : 'text-[#0F172A]'
                              }`}
                            >
                              {formatINR(item.price)}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                isOutOfStock
                                  ? 'text-rose-600'
                                  : isLowStock
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {item.availability}
                              {!isOutOfStock && item.stockQuantity > 0
                                ? ` · ${item.stockQuantity} left`
                                : ''}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => onViewDetails(item.rawProduct)}
                              className="px-3 py-2 text-xs font-semibold text-[#4C1D95] bg-[#F3EEFF] hover:bg-[#E7DCFF] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (item.rawBusiness && onVisitShop) {
                                  onVisitShop(item.rawBusiness);
                                } else if (onPromptAuth) {
                                  onPromptAuth();
                                } else {
                                  onViewDetails(item.rawProduct);
                                }
                              }}
                              className="px-3 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Visit Shop
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* F. Customer Reviews Modal (Real Firestore Reviews Only) */}
      <AnimatePresence>
        {reviewModalItem && (
          <motion.div
            key="cmp-reviews-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setReviewModalItem(null);
            }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={SPRING_SNAPPY}
              className="bg-white border border-[#E6E0F5] rounded-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col shadow-xl"
            >
              <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#6D28D9]">Customer Reviews</p>
                  <h3 className="font-display font-bold text-lg text-[#0F172A] leading-snug mt-0.5">
                    {reviewModalItem.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {reviewModalItem.businessName} ·{' '}
                    <span className="font-mono font-semibold text-[#0F172A]">
                      {formatINR(reviewModalItem.price)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewModalItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer shrink-0"
                  aria-label="Close reviews"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto flex-1 space-y-4">
                {reviewModalItem.reviewCount > 0 && reviewModalItem.avgRating !== null ? (
                  <>
                    <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#F7F5FC] border border-[#E6E0F5]">
                      <span className="font-mono font-bold text-3xl text-[#1E1B4B] tabular-nums">
                        {reviewModalItem.avgRating.toFixed(1)}
                      </span>
                      <div className="space-y-0.5">
                        <StarRatingRow rating={reviewModalItem.avgRating} size="md" />
                        <p className="text-xs text-slate-600 tabular-nums">
                          Based on {reviewModalItem.reviewCount}{' '}
                          {reviewModalItem.reviewCount === 1 ? 'review' : 'reviews'}
                        </p>
                      </div>
                    </div>

                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="divide-y divide-slate-100"
                    >
                      {reviewModalItem.productReviews.map((rev) => (
                        <div key={rev.id} className="py-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#0F172A]">
                              {rev.reviewerName || 'Customer'}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {formatReviewDate(rev.createdAt)}
                            </span>
                          </div>
                          <StarRatingRow rating={rev.rating} />
                          <p className="text-xs text-slate-700 leading-relaxed">{rev.comment}</p>
                        </div>
                      ))}
                    </motion.div>
                  </>
                ) : (
                  <div className="py-10 text-center space-y-2">
                    <Star className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-[#0F172A]">No reviews yet</p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      This product has not received any customer reviews yet. Open product details to share your experience.
                    </p>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setReviewModalItem(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 bg-white rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = reviewModalItem.rawProduct;
                    setReviewModalItem(null);
                    onViewDetails(target);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-xl cursor-pointer"
                >
                  View Product &amp; Write Review
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
