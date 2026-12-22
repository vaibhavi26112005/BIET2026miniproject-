import type { BusinessProfile, Product, Review } from '../types/index.ts';
import { normalizeText, scoreProductMatch, tokenizeAndLemmatize } from './searchNormalize.ts';

export type ComparisonSortOption =
  | 'price_asc'
  | 'price_desc'
  | 'rating'
  | 'most_reviewed'
  | 'recent';

export type MatchLabel = 'Similar Match' | 'Alternative Option' | 'Only Listing';

/**
 * Customer-safe product projection for Price Comparison.
 * Intentionally omits business-owner-only fields such as costPrice.
 */
export interface PublicComparisonItem {
  id: string;
  businessId: string;
  businessName: string;
  businessLogoUrl?: string;
  businessLocation: string;
  name: string;
  description: string;
  category: string;
  price: number;
  stockQuantity: number;
  availability: Product['availability'];
  imageUrls: string[];
  createdAtMs: number;
  avgRating: number | null;
  reviewCount: number;
  productReviews: Review[];
  shopAvgRating: number | null;
  shopReviewCount: number;
  matchLabel: MatchLabel;
  isLowestPrice: boolean;
  /** Original product ref used ONLY when navigating to existing View Details modal */
  rawProduct: Product;
  rawBusiness?: BusinessProfile;
}

export interface ComparisonGroup {
  id: string;
  title: string;
  parentCategory: string;
  subtitle: string;
  items: PublicComparisonItem[];
  productCount: number;
  shopCount: number;
  lowestPrice: number;
  highestPrice: number;
  priceDifference: number;
  lowestShopName: string;
  savingsMessage: string | null;
  isComparable: boolean;
}

export interface ComparisonFilters {
  query: string;
  shopId: string; // 'All' or businessId
  category: string; // 'All' or category string
  location: string;
  minPrice: string;
  maxPrice: string;
  inStockOnly: boolean;
  minRating: 'all' | '4' | '3' | '2' | 'has_reviews';
  sort: ComparisonSortOption;
}

interface SemanticClusterRule {
  id: string;
  title: string;
  parentCategory: string;
  subtitle: string;
  /** Regex matched against combined lowercase name + category + description */
  include: RegExp;
  /** Optional regex matched primarily on name + category for high precision */
  primary?: RegExp;
  /** Exclude regex to avoid mixing unrelated subcategories */
  exclude?: RegExp;
  /** Optional pack-set splitter so 3–4 pc gift bundles compare separately from singles */
  splitBundle?: boolean;
}

/**
 * Dynamic, domain-agnostic product-type taxonomy.
 * Never references any specific shop, brand, or hardcoded product title.
 */
const CLUSTER_RULES: SemanticClusterRule[] = [
  // --- TOYS & PLAY ---
  {
    id: 'plush_toys',
    title: 'Soft Toys & Plushies',
    parentCategory: 'Toys',
    subtitle: 'Compare stuffed animals, teddy bears, and plush toys across shops.',
    primary: /\b(plush|plushie|plushies|teddy|soft\s+toy|stuffed\s+animal|hug\s+pillow)\b/i,
    include: /\b(plush|plushie|plushies|teddy|soft\s+toy|stuffed\s+animal|hug\s+pillow|cuddle)\b/i,
    splitBundle: true,
  },
  {
    id: 'building_construction_toys',
    title: 'Building & Construction Toys',
    parentCategory: 'Toys',
    subtitle: 'Compare magnetic tiles, wooden blocks, gear kits, and construction sets.',
    primary:
      /\b(magnetic\s+(?:tile|tiles|block|blocks|construction|set)|building\s+(?:block|blocks|toy|toys|kit|set)|construction\s+(?:set|vehicle|toy)|gearworks|gear\s+.*building)\b/i,
    include: /\b(magnetic\s+(?:tile|block|construction)|building\s+(?:block|toy|kit)|wooden\s+.*block|gearworks|construction\s+vehicle)\b/i,
  },
  {
    id: 'learning_educational_toys',
    title: 'Learning & Educational Toys',
    parentCategory: 'Toys',
    subtitle: 'Compare Montessori boards, counting toys, clocks, puzzles, and STEM kits.',
    primary:
      /\b(montessori|abacus|counting\s+board|sorting\s+board|alphabet|word\s+matching|learning\s+(?:toy|puzzle|board)|educational|experiment\s+kit|scientist)\b/i,
    include:
      /\b(montessori|abacus|counting\s+board|sorting\s+board|alphabet|word\s+matching|learning\s+(?:toy|puzzle|board)|educational|experiment\s+kit|scientist)\b/i,
  },
  {
    id: 'pretend_role_play_toys',
    title: 'Pretend Play & Role Play Toys',
    parentCategory: 'Toys',
    subtitle: 'Compare kitchen, grocery, bakery, doctor, mechanic, and salon play sets.',
    primary:
      /\b(kitchen\s+play|grocery\s+shop|bakery\s+play|doctor\s+play|tool\s+box|beauty\s+salon|pretend\s+play|role\s+play|masterchef|play\s+set|play\s+toys)\b/i,
    include: /\b(kitchen\s+play|grocery\s+shop|bakery\s+play|doctor\s+play|tool\s+box|beauty\s+salon|pretend\s+play|role\s+play|play\s+set)\b/i,
  },
  {
    id: 'vehicles_rc_toys',
    title: 'Vehicles & Remote Control Toys',
    parentCategory: 'Toys',
    subtitle: 'Compare remote-control cars, racing toys, and rescue vehicle collections.',
    primary: /\b(remote\s+control|rc\s+(?:car|sports|racing|turbo|truck|vehicle)|emergency\s+vehicle|fire\s+truck|police\s+car|ambulance|toy\s+car)\b/i,
    include: /\b(remote\s+control|rc\s+(?:car|sports|racing|turbo|truck|vehicle)|emergency\s+vehicle|fire\s+truck|police\s+car|ambulance|rescue\s+helicopter)\b/i,
    exclude: /\bwooden\s+construction\s+vehicle\b/i,
  },
  {
    id: 'outdoor_activity_toys',
    title: 'Outdoor & Activity Toys',
    parentCategory: 'Toys',
    subtitle: 'Compare ring toss, bubble guns, target games, and active play gear.',
    primary: /\b(ring\s+toss|bubble\s+gun|target\s+game|outdoor\s+(?:toy|game)|activity\s+toy|frisbee|skipping\s+rope|badminton)\b/i,
    include: /\b(ring\s+toss|bubble\s+gun|target\s+game|outdoor\s+(?:toy|game)|activity\s+toy|frisbee|skipping\s+rope)\b/i,
  },

  // --- ELECTRONICS & COMPUTERS ---
  {
    id: 'laptops_computers',
    title: 'Laptops & Computers',
    parentCategory: 'Electronics',
    subtitle: 'Compare laptops, notebooks, and desktop systems.',
    primary: /\b(laptop|laptops|notebook|ultrabook|macbook|chromebook|desktop\s+pc)\b/i,
    include: /\b(laptop|notebook|ultrabook|macbook|chromebook|desktop\s+pc)\b/i,
  },
  {
    id: 'mobile_phones',
    title: 'Mobile Phones & Smartphones',
    parentCategory: 'Electronics',
    subtitle: 'Compare smartphones and mobile devices across stores.',
    primary: /\b(smartphone|mobile\s+phone|cell\s+phone|android\s+phone|iphone|\bphone\b|\bmobile\b)\b/i,
    include: /\b(smartphone|mobile\s+phone|cell\s+phone|iphone|android\s+phone|\bphone\b|\bmobile\b)\b/i,
    exclude: /\b(case|cover|charger|cable|screen\s+guard|stand|toy)\b/i,
  },
  {
    id: 'audio_devices',
    title: 'Headphones, Earbuds & Speakers',
    parentCategory: 'Electronics',
    subtitle: 'Compare wireless audio, headphones, earbuds, and portable speakers.',
    primary: /\b(headphone|headphones|earbud|earbuds|earphone|earphones|tws|bluetooth\s+speaker|speaker)\b/i,
    include: /\b(headphone|headphones|earbud|earbuds|earphone|earphones|tws|bluetooth\s+speaker|soundbar)\b/i,
  },

  // --- FASHION & APPAREL ---
  {
    id: 'dresses_ethnic_wear',
    title: 'Dresses, Gowns & Ethnic Wear',
    parentCategory: 'Clothing & Apparel',
    subtitle: 'Compare dresses, sarees, kurtas, and festive wear.',
    primary: /\b(dress|dresses|gown|frock|saree|sari|kurta|kurti|lehenga|ethnic)\b/i,
    include: /\b(dress|gown|frock|saree|sari|kurta|kurti|lehenga|ethnic)\b/i,
  },
  {
    id: 'shirts_tops',
    title: 'Shirts, T-Shirts & Tops',
    parentCategory: 'Clothing & Apparel',
    subtitle: 'Compare casual shirts, t-shirts, hoodies, and tops.',
    primary: /\b(t-shirt|tshirt|shirt|shirts|polo|hoodie|sweater|blouse|\btop\b|\btops\b)\b/i,
    include: /\b(t-shirt|tshirt|shirt|polo|hoodie|sweater|blouse)\b/i,
  },
  {
    id: 'footwear',
    title: 'Shoes & Footwear',
    parentCategory: 'Footwear',
    subtitle: 'Compare sneakers, sandals, boots, and everyday shoes.',
    primary: /\b(shoe|shoes|sneaker|sneakers|sandal|sandals|boot|boots|slipper|slippers|footwear|heels|loafers)\b/i,
    include: /\b(shoe|sneaker|sandal|boot|slipper|footwear|heels|loafer)\b/i,
  },
  {
    id: 'watches_timepieces',
    title: 'Watches & Smartwatches',
    parentCategory: 'Accessories',
    subtitle: 'Compare analog wristwatches and smartwatches.',
    primary: /\b(smartwatch|wristwatch|\bwatch\b|watches|timepiece|analog\s+watch)\b/i,
    include: /\b(smartwatch|wristwatch|\bwatch\b|timepiece)\b/i,
    exclude: /\b(clock\s+puzzle|wooden\s+clock|wall\s+clock)\b/i,
  },
  {
    id: 'bags_backpacks',
    title: 'Bags, Backpacks & Totes',
    parentCategory: 'Accessories',
    subtitle: 'Compare backpacks, handbags, totes, and travel bags.',
    primary: /\b(backpack|handbag|tote\s+bag|duffel|luggage|satchel|purse|school\s+bag|\bbag\b|\bbags\b)\b/i,
    include: /\b(backpack|handbag|tote\s+bag|duffel|luggage|satchel|purse|school\s+bag)\b/i,
  },

  // --- FOOD & BAKERY ---
  {
    id: 'cakes_pastries',
    title: 'Cakes, Cupcakes & Pastries',
    parentCategory: 'Bakery & Food',
    subtitle: 'Compare fresh cakes, cupcakes, brownies, and pastries.',
    primary: /\b(cake|cakes|cupcake|pastry|pastries|brownie|cheesecake|truffle\s+cake)\b/i,
    include: /\b(cake|cupcake|pastry|brownie|cheesecake)\b/i,
    exclude: /\b(toy|wooden|play\s+set|pretend|bakery\s+play)\b/i,
  },
  {
    id: 'pasta_meals',
    title: 'Pasta, Noodles & Meals',
    parentCategory: 'Food & Dining',
    subtitle: 'Compare freshly prepared pasta, noodles, pizzas, and meal bowls.',
    primary: /\b(pasta|spaghetti|penne|noodles|pizza|burger|biryani|sandwich)\b/i,
    include: /\b(pasta|spaghetti|penne|noodles|pizza|burger|biryani|sandwich)\b/i,
    exclude: /\b(toy|wooden|play\s+set)\b/i,
  },
  {
    id: 'breads_bakery',
    title: 'Breads, Buns & Cookies',
    parentCategory: 'Bakery & Food',
    subtitle: 'Compare artisan loaves, cookies, biscuits, and baked staples.',
    primary: /\b(bread|sourdough|loaf|croissant|cookie|cookies|biscuit|rusk|muffin)\b/i,
    include: /\b(bread|sourdough|loaf|croissant|cookie|biscuit|rusk|muffin)\b/i,
    exclude: /\b(toy|wooden|play\s+set|pretend|bakery\s+play)\b/i,
  },
  {
    id: 'groceries_staples',
    title: 'Groceries & Kitchen Staples',
    parentCategory: 'Grocery',
    subtitle: 'Compare rice, oils, spices, flours, tea, coffee, and daily essentials.',
    primary: /\b(rice|atta|flour|dal|lentil|oil|ghee|spice|masala|coffee|tea|sugar|honey|grocery|groceries)\b/i,
    include: /\b(rice|atta|flour|dal|lentil|cooking\s+oil|ghee|spice|masala|coffee|tea|honey|grocery)\b/i,
    exclude: /\b(toy|wooden|play\s+set|pretend|grocery\s+shop)\b/i,
  },

  // --- HOME, BEAUTY & BOOKS ---
  {
    id: 'furniture_home',
    title: 'Furniture & Home Decor',
    parentCategory: 'Home & Living',
    subtitle: 'Compare chairs, tables, sofas, lamps, and home decor items.',
    primary: /\b(chair|sofa|couch|table|desk|wardrobe|bookshelf|lamp|furniture|curtain|bedsheet|cushion)\b/i,
    include: /\b(chair|sofa|couch|dining\s+table|study\s+desk|wardrobe|bookshelf|furniture|curtain|bedsheet)\b/i,
  },
  {
    id: 'beauty_personal_care',
    title: 'Beauty, Skincare & Fragrance',
    parentCategory: 'Beauty & Personal Care',
    subtitle: 'Compare skincare serums, perfumes, grooming, and beauty items.',
    primary: /\b(serum|moisturizer|cleanser|sunscreen|perfume|fragrance|shampoo|conditioner|lipstick|cosmetic|skincare)\b/i,
    include: /\b(serum|moisturizer|cleanser|sunscreen|perfume|fragrance|shampoo|lipstick|cosmetic|skincare)\b/i,
    exclude: /\b(toy|pretend|kids\s+beauty|play\s+kit)\b/i,
  },
  {
    id: 'books_stationery',
    title: 'Books & Stationery',
    parentCategory: 'Books & Stationery',
    subtitle: 'Compare books, journals, pens, art supplies, and office stationery.',
    primary: /\b(novel|hardcover|paperback|\bbook\b|\bbooks\b|journal|diary|stationery|sketchbook|pen\s+set)\b/i,
    include: /\b(novel|hardcover|paperback|\bbook\b|journal|diary|stationery|sketchbook|pen\s+set)\b/i,
  },
];

function extractTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
      try {
        return (value as { toMillis: () => number }).toMillis();
      } catch {
        return 0;
      }
    }
    if ('seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

function isMultiPieceSet(name: string): boolean {
  return /\b([2-9]|1[0-9])\s*(pcs|pc|pieces|piece|pack|squad|set\s*of)\b/i.test(name) &&
    /\b(plush|plushie|friends|squad|collection|box\s+set)\b/i.test(name);
}

/**
 * Classifies a product into a semantic comparison group dynamically using its
 * name, category, and description. Falls back to the product's own category.
 */
function classifyProductGroup(product: Product): {
  groupId: string;
  title: string;
  parentCategory: string;
  subtitle: string;
} {
  const nameAndCat = `${product.name || ''} ${product.category || ''}`;
  const fullText = `${product.name || ''} ${product.category || ''} ${product.description || ''}`;

  for (const rule of CLUSTER_RULES) {
    if (rule.exclude && rule.exclude.test(fullText)) continue;
    const matched = rule.primary ? rule.primary.test(nameAndCat) : rule.include.test(fullText);
    if (matched) {
      if (rule.splitBundle && isMultiPieceSet(product.name || '')) {
        return {
          groupId: `${rule.id}_bundle`,
          title: `${rule.title} — Multi-Piece Sets`,
          parentCategory: rule.parentCategory,
          subtitle: `Compare multi-piece gift bundles and themed ${rule.title.toLowerCase()} sets.`,
        };
      }
      return {
        groupId: rule.id,
        title: rule.title,
        parentCategory: rule.parentCategory,
        subtitle: rule.subtitle,
      };
    }
  }

  // Fallback to actual product category from Firestore (never dumps unrelated categories together)
  const cleanCat = (product.category || 'General Products').trim();
  const slug = normalizeText(cleanCat).replace(/\s+/g, '_') || 'general';
  return {
    groupId: `cat_${slug}`,
    title: cleanCat,
    parentCategory: cleanCat,
    subtitle: `Products listed under ${cleanCat} across registered shops.`,
  };
}

/**
 * Computes lexical token Jaccard similarity between two product titles to label
 * items as "Similar Match" vs "Alternative Option".
 */
function titleSimilarity(a: string, b: string): number {
  const stopWords = new Set(['set', 'with', 'for', 'and', 'the', 'kids', 'pcs', 'pc', 'cm', 'mini', 'new', 'play']);
  const ta = new Set(tokenizeAndLemmatize(a).lemmas.filter((t) => t.length > 2 && !stopWords.has(t)));
  const tb = new Set(tokenizeAndLemmatize(b).lemmas.filter((t) => t.length > 2 && !stopWords.has(t)));
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  ta.forEach((tok) => {
    if (tb.has(tok)) shared += 1;
  });
  return shared / Math.max(1, new Set([...ta, ...tb]).size);
}

/**
 * Detects whether a user query is a broad category term (like "toys" or "electronics")
 * vs a specific item query (like "teddy bear" or "magnetic tiles").
 */
export function isBroadCategoryQuery(rawQuery: string): boolean {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const broadTerms = new Set([
    'toy',
    'toys',
    'electronic',
    'electronics',
    'cloth',
    'clothes',
    'clothing',
    'apparel',
    'bakery',
    'food',
    'grocery',
    'groceries',
    'furniture',
    'beauty',
    'book',
    'books',
    'stationery',
    'footwear',
    'shoes',
    'accessories',
  ]);
  return broadTerms.has(q);
}

/**
 * Main dynamic comparison builder.
 * Consumes ALL active Firestore products, businesses, and real active reviews.
 * Never fabricates ratings, prices, or savings. Never exposes costPrice.
 */
export function buildPriceComparison(params: {
  products: Product[];
  businesses: BusinessProfile[];
  reviews: Review[];
  filters: ComparisonFilters;
}): {
  groups: ComparisonGroup[];
  totalProducts: number;
  totalShops: number;
  isBroadQuery: boolean;
  availableLocations: string[];
  availableCategories: string[];
  availableShops: { id: string; name: string; location: string }[];
} {
  const { products, businesses, reviews, filters } = params;

  const bizMap = new Map<string, BusinessProfile>();
  const locSet = new Set<string>();
  for (const b of businesses) {
    if (b.isDeleted || b.isActive === false) continue;
    bizMap.set(b.id, b);
    if (b.location?.trim()) locSet.add(b.location.trim());
  }

  // Real product-level and business-level review aggregates from Firestore
  const productReviewsMap = new Map<string, Review[]>();
  const businessRatingsMap = new Map<string, { sum: number; count: number }>();

  for (const r of reviews) {
    if (!r.isActive) continue;
    if (r.targetType === 'product') {
      const list = productReviewsMap.get(r.targetId) ?? [];
      list.push(r);
      productReviewsMap.set(r.targetId, list);
    } else if (r.targetType === 'business') {
      const cur = businessRatingsMap.get(r.targetId) ?? { sum: 0, count: 0 };
      cur.sum += r.rating;
      cur.count += 1;
      businessRatingsMap.set(r.targetId, cur);
    }
  }

  // Sort reviews newest first per product
  productReviewsMap.forEach((list) => {
    list.sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));
  });

  // Collect dynamic filter options from ALL active products/businesses
  const categorySet = new Set<string>();
  const shopMap = new Map<string, { id: string; name: string; location: string }>();

  for (const p of products) {
    if (p.isDeleted || p.isActive === false) continue;
    if (p.category?.trim()) categorySet.add(p.category.trim());
    const biz = bizMap.get(p.businessId);
    if (biz) {
      shopMap.set(biz.id, { id: biz.id, name: biz.name, location: biz.location || '' });
    } else if (p.businessId) {
      shopMap.set(p.businessId, {
        id: p.businessId,
        name: p.businessName || 'Registered Shop',
        location: p.businessLocation || '',
      });
    }
  }

  const rawQ = filters.query.trim();
  const locQ = normalizeText(filters.location);
  const minP = filters.minPrice.trim() ? Number(filters.minPrice) : null;
  const maxP = filters.maxPrice.trim() ? Number(filters.maxPrice) : null;

  // Step 1: Filter products strictly against all active filters & query
  const matchedProducts: { product: Product; score: number }[] = [];
  for (const p of products) {
    if (p.isDeleted || p.isActive === false) continue;
    if (typeof p.price !== 'number' || Number.isNaN(p.price)) continue;

    const biz = bizMap.get(p.businessId);
    const resolvedLocation = `${biz?.location || ''} ${biz?.address || ''} ${p.businessLocation || ''}`.trim();

    if (filters.shopId !== 'All' && p.businessId !== filters.shopId) continue;
    if (filters.category !== 'All' && p.category !== filters.category) continue;
    if (locQ && !normalizeText(resolvedLocation).includes(locQ)) continue;
    if (minP !== null && !Number.isNaN(minP) && minP >= 0 && p.price < minP) continue;
    if (maxP !== null && !Number.isNaN(maxP) && maxP >= 0 && p.price > maxP) continue;
    if (filters.inStockOnly && (p.availability === 'Out of Stock' || p.stockQuantity <= 0)) continue;

    const pReviews = productReviewsMap.get(p.id) ?? [];
    const pCount = pReviews.length;
    const pAvg = pCount > 0 ? pReviews.reduce((s, r) => s + r.rating, 0) / pCount : null;

    if (filters.minRating === 'has_reviews' && pCount === 0) continue;
    if (filters.minRating === '4' && (pAvg === null || pAvg < 4)) continue;
    if (filters.minRating === '3' && (pAvg === null || pAvg < 3)) continue;
    if (filters.minRating === '2' && (pAvg === null || pAvg < 2)) continue;

    // Smart query matching using name, category, description, shop name & parent category
    let score = 1;
    if (rawQ) {
      const classified = classifyProductGroup(p);
      const qNorm = normalizeText(rawQ);
      const isToyPlayset = classified.parentCategory === 'Toys';
      const isFoodOnlyQuery = /\b(cake|cakes|cupcake|cupcakes|pastry|pastries|bakery|bread|grocer|grocery|groceries|rice|flour|spice|spices|pasta|noodle|noodles)\b/i.test(qNorm)
        && !/\b(toy|toys|play\s*set|playset|pretend|wooden|kids)\b/i.test(qNorm);

      // Avoid showing wooden pretend-play toy sets inside pure real-food queries
      if (isToyPlayset && isFoodOnlyQuery) continue;

      const enrichedCategory = [p.category, biz?.category, classified.parentCategory]
        .filter(Boolean)
        .join(' ');

      score = scoreProductMatch(
        {
          id: p.id,
          name: p.name,
          category: enrichedCategory,
          businessName: biz?.name || p.businessName,
          description: p.description,
          businessLocation: resolvedLocation,
          price: p.price,
        },
        rawQ,
      );
      if (score <= 0) continue;
    }

    matchedProducts.push({ product: p, score });
  }

  // Step 2: Organize matched products into intelligent semantic comparison groups
  const buckets = new Map<
    string,
    {
      title: string;
      parentCategory: string;
      subtitle: string;
      entries: { product: Product; score: number }[];
    }
  >();

  for (const entry of matchedProducts) {
    const info = classifyProductGroup(entry.product);
    const existing = buckets.get(info.groupId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      buckets.set(info.groupId, {
        title: info.title,
        parentCategory: info.parentCategory,
        subtitle: info.subtitle,
        entries: [entry],
      });
    }
  }

  // Step 3: Build ComparisonGroup objects with real savings & sorting
  const groups: ComparisonGroup[] = [];
  const globalShopIds = new Set<string>();

  buckets.forEach((bucket, groupId) => {
    const items: PublicComparisonItem[] = bucket.entries.map(({ product }) => {
      const biz = bizMap.get(product.businessId);
      const pReviews = productReviewsMap.get(product.id) ?? [];
      const pCount = pReviews.length;
      const pAvg = pCount > 0 ? Number((pReviews.reduce((s, r) => s + r.rating, 0) / pCount).toFixed(1)) : null;

      const sStat = businessRatingsMap.get(product.businessId);
      const shopAvg = sStat && sStat.count > 0 ? Number((sStat.sum / sStat.count).toFixed(1)) : null;
      const shopCount = sStat?.count ?? 0;

      globalShopIds.add(product.businessId);

      // Customer-safe projection: explicitly excludes costPrice & internal profit fields
      return {
        id: product.id,
        businessId: product.businessId,
        businessName: biz?.name || product.businessName || 'Registered Shop',
        businessLogoUrl: biz?.logoUrl || undefined,
        businessLocation: biz?.location || product.businessLocation || 'Local',
        name: product.name,
        description: (product.description || '').trim(),
        category: product.category,
        price: product.price,
        stockQuantity: product.stockQuantity ?? 0,
        availability: product.availability || 'In Stock',
        imageUrls: product.imageUrls || [],
        createdAtMs: extractTimestampMs(product.createdAt),
        avgRating: pAvg,
        reviewCount: pCount,
        productReviews: pReviews,
        shopAvgRating: shopAvg,
        shopReviewCount: shopCount,
        matchLabel: 'Alternative Option',
        isLowestPrice: false,
        rawProduct: product,
        rawBusiness: biz,
      };
    });

    // Real unique shop count & price spread
    const groupShopIds = new Set(items.map((it) => it.businessId));
    const shopCount = groupShopIds.size;
    const isComparable = shopCount >= 2;

    const prices = items.map((it) => it.price);
    const lowestPrice = Math.min(...prices);
    const highestPrice = Math.max(...prices);
    const priceDifference = Number((highestPrice - lowestPrice).toFixed(2));

    const lowestItems = items.filter((it) => it.price === lowestPrice);
    const lowestShopNames = Array.from(new Set(lowestItems.map((it) => it.businessName)));
    const lowestShopName = lowestShopNames.join(' & ');

    // Assign match labels & lowest price badge (never "Best Overall" based on price alone!)
    for (const item of items) {
      item.isLowestPrice = isComparable && item.price === lowestPrice && priceDifference > 0;
      if (!isComparable) {
        item.matchLabel = 'Only Listing';
      } else {
        const peerMaxSim = items
          .filter((other) => other.businessId !== item.businessId)
          .reduce((mx, other) => Math.max(mx, titleSimilarity(item.name, other.name)), 0);
        item.matchLabel = peerMaxSim >= 0.25 ? 'Similar Match' : 'Alternative Option';
      }
    }

    // Apply requested sort within each group
    items.sort((a, b) => {
      if (filters.sort === 'price_desc') {
        if (b.price !== a.price) return b.price - a.price;
      } else if (filters.sort === 'rating') {
        const ra = a.avgRating ?? -1;
        const rb = b.avgRating ?? -1;
        if (rb !== ra) return rb - ra;
        if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
        if (a.price !== b.price) return a.price - b.price;
      } else if (filters.sort === 'most_reviewed') {
        if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
        const ra = a.avgRating ?? -1;
        const rb = b.avgRating ?? -1;
        if (rb !== ra) return rb - ra;
        if (a.price !== b.price) return a.price - b.price;
      } else if (filters.sort === 'recent') {
        if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
      } else {
        if (a.price !== b.price) return a.price - b.price;
      }
      return a.name.localeCompare(b.name);
    });

    const formattedDiff = priceDifference.toLocaleString('en-IN', {
      maximumFractionDigits: priceDifference % 1 === 0 ? 0 : 2,
    });
    const savingsMessage =
      isComparable && priceDifference > 0
        ? `You can save ₹${formattedDiff} by choosing ${lowestShopNames[0]}!`
        : null;

    groups.push({
      id: groupId,
      title: bucket.title,
      parentCategory: bucket.parentCategory,
      subtitle: bucket.subtitle,
      items,
      productCount: items.length,
      shopCount,
      lowestPrice,
      highestPrice,
      priceDifference,
      lowestShopName,
      savingsMessage,
      isComparable,
    });
  });

  // Sort groups: respect rating/most_reviewed when chosen, otherwise comparable groups first
  groups.sort((a, b) => {
    if (filters.sort === 'rating') {
      const topA = Math.max(-1, ...a.items.map((i) => i.avgRating ?? -1));
      const topB = Math.max(-1, ...b.items.map((i) => i.avgRating ?? -1));
      if (topB !== topA) return topB - topA;
    } else if (filters.sort === 'most_reviewed') {
      const revA = a.items.reduce((s, i) => s + i.reviewCount, 0);
      const revB = b.items.reduce((s, i) => s + i.reviewCount, 0);
      if (revB !== revA) return revB - revA;
    }
    if (a.isComparable !== b.isComparable) return a.isComparable ? -1 : 1;
    if (b.shopCount !== a.shopCount) return b.shopCount - a.shopCount;
    if (b.productCount !== a.productCount) return b.productCount - a.productCount;
    return a.title.localeCompare(b.title);
  });

  return {
    groups,
    totalProducts: matchedProducts.length,
    totalShops: globalShopIds.size,
    isBroadQuery: isBroadCategoryQuery(rawQ),
    availableLocations: Array.from(locSet).sort((a, b) => a.localeCompare(b)),
    availableCategories: Array.from(categorySet).sort((a, b) => a.localeCompare(b)),
    availableShops: Array.from(shopMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
