export interface SearchableProduct {
  id?: string;
  name: string;
  category: string;
  businessName: string;
  description?: string;
  businessLocation?: string;
  price: number;
  [key: string]: unknown;
}

/**
 * Maintainable category synonym dictionary.
 * Each canonical key maps to equivalent singular/plural/related terms.
 * Keep entries specific so unrelated products never accidentally match.
 */
export const CATEGORY_SYNONYMS: Record<string, string[]> = {
  dress: ['dress', 'dresses', 'gown', 'gowns', 'frock', 'frocks'],
  shirt: ['shirt', 'shirts', 'tshirt', 'tshirts', 't-shirt', 't-shirts', 'tee', 'tees', 'top', 'tops'],
  clothing: [
    'cloth',
    'cloths',
    'clothes',
    'clothing',
    'garment',
    'garments',
    'apparel',
    'outfit',
    'outfits',
    'attire',
    'wear',
  ],
  pant: ['pant', 'pants', 'trouser', 'trousers', 'jean', 'jeans'],
  saree: ['saree', 'sarees', 'sari', 'saris'],
  kurta: ['kurta', 'kurtas', 'kurti', 'kurtis'],
  shoe: ['shoe', 'shoes', 'footwear', 'sneaker', 'sneakers', 'sandal', 'sandals', 'boot', 'boots', 'slipper', 'slippers'],
  bag: ['bag', 'bags', 'handbag', 'handbags', 'backpack', 'backpacks', 'purse', 'purses', 'tote', 'totes', 'satchel'],
  watch: ['watch', 'watches', 'wristwatch', 'wristwatches', 'timepiece', 'timepieces', 'smartwatch', 'smartwatches'],
  toy: ['toy', 'toys', 'plaything', 'playthings'],
  plush: [
    'plush',
    'plushie',
    'plushies',
    'soft toy',
    'soft toys',
    'stuffed animal',
    'stuffed animals',
    'teddy',
    'teddies',
    'teddy bear',
    'teddy bears',
    'cuddle',
    'hug pillow',
  ],
  building: [
    'building block',
    'building blocks',
    'building toy',
    'building toys',
    'construction toy',
    'construction set',
    'magnetic tile',
    'magnetic tiles',
    'magnetic block',
    'magnetic blocks',
    'blocks',
    'gears',
  ],
  learning: [
    'learning toy',
    'learning toys',
    'educational toy',
    'educational toys',
    'montessori',
    'counting board',
    'sorting board',
    'abacus',
    'alphabet',
    'puzzle',
    'puzzles',
    'science kit',
  ],
  pretend: [
    'pretend play',
    'role play',
    'kitchen set',
    'kitchen play',
    'grocery shop',
    'bakery set',
    'doctor set',
    'tool box',
    'salon kit',
  ],
  rc_vehicle: [
    'remote control',
    'remote control car',
    'rc car',
    'rc sports car',
    'rc racing car',
    'racing car',
    'sports car',
    'toy car',
    'toy vehicle',
    'emergency vehicle',
  ],
  outdoor: ['outdoor toy', 'outdoor game', 'ring toss', 'bubble gun', 'target game', 'activity toy'],
  box: ['box', 'boxes', 'carton', 'cartons'],
  baby: ['baby', 'babies', 'infant', 'infants', 'toddler', 'toddlers'],
  cake: ['cake', 'cakes', 'pastry', 'pastries', 'cupcake', 'cupcakes'],
  bread: ['bread', 'breads', 'loaf', 'loaves', 'bun', 'buns'],
  cookie: ['cookie', 'cookies', 'biscuit', 'biscuits'],
  sweet: ['sweet', 'sweets', 'mithai', 'dessert', 'desserts'],
  phone: ['phone', 'phones', 'mobile', 'mobiles', 'smartphone', 'smartphones'],
  laptop: ['laptop', 'laptops', 'notebook', 'notebooks'],
  audio: ['headphone', 'headphones', 'earbud', 'earbuds', 'speaker', 'speakers', 'earphone', 'earphones'],
  book: ['book', 'books', 'novel', 'novels', 'stationery'],
  jewelry: ['jewel', 'jewels', 'jewelry', 'jewellery', 'ornament', 'ornaments'],
  cosmetic: ['cosmetic', 'cosmetics', 'makeup', 'skincare'],
  perfume: ['perfume', 'perfumes', 'fragrance', 'fragrances', 'scent', 'scents'],
  glass: ['glass', 'glasses', 'spectacle', 'spectacles', 'eyewear'],
  grocery: ['grocery', 'groceries', 'provisions', 'ration', 'staples'],
  furniture: ['furniture', 'chair', 'chairs', 'table', 'tables', 'sofa', 'sofas', 'desk', 'desks'],
  kitchenware: ['kitchenware', 'cookware', 'mixer', 'blender', 'kettle', 'toaster'],
  electronics: ['electronic', 'electronics', 'gadget', 'gadgets', 'appliance', 'appliances'],
};

/**
 * Irregular and spelling-variant lemma overrides.
 */
const IRREGULAR_LEMMAS: Record<string, string> = {
  clothes: 'clothing',
  cloths: 'clothing',
  cloth: 'clothing',
  clothing: 'clothing',
  dresses: 'dress',
  dress: 'dress',
  men: 'man',
  women: 'woman',
  children: 'child',
  feet: 'foot',
  teeth: 'tooth',
  geese: 'goose',
  mice: 'mouse',
  leaves: 'leaf',
  knives: 'knife',
  loaves: 'loaf',
  scarves: 'scarf',
  shelves: 'shelf',
  halves: 'half',
  wolves: 'wolf',
  lives: 'life',
  wives: 'wife',
  sarees: 'saree',
  saris: 'saree',
  sari: 'saree',
  shoes: 'shoe',
  cookies: 'cookie',
  glasses: 'glass',
  watches: 'watch',
  boxes: 'box',
  buses: 'bus',
  babies: 'baby',
  pastries: 'pastry',
  groceries: 'grocery',
  jewellery: 'jewelry',
  tshirts: 'tshirt',
  't-shirt': 'tshirt',
  't-shirts': 'tshirt',
  tshirt: 'tshirt',
};

/**
 * Words that naturally end in 's' and must never have their trailing 's' stripped.
 */
const KEEP_TRAILING_S = new Set([
  'dress',
  'glass',
  'brass',
  'class',
  'pass',
  'mass',
  'bus',
  'plus',
  'lens',
  'gas',
  'jeans',
  'cosmetics',
  'electronics',
  'kids',
]);

// Build reverse index: normalized token -> canonical categories
const TERM_TO_CANONICAL = new Map<string, string[]>();
for (const [canonical, terms] of Object.entries(CATEGORY_SYNONYMS)) {
  for (const term of terms) {
    const key = term.toLowerCase().trim();
    const list = TERM_TO_CANONICAL.get(key) ?? [];
    if (!list.includes(canonical)) list.push(canonical);
    TERM_TO_CANONICAL.set(key, list);
  }
}

export function normalizeText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Reliable English singularization / stemming helper (handles -ies, -es, -ves, -ss, irregulars).
 */
export function lemmatizeWord(rawWord: string): string {
  const word = rawWord.toLowerCase().trim().replace(/^-+|-+$/g, '');
  if (!word) return '';
  if (IRREGULAR_LEMMAS[word]) return IRREGULAR_LEMMAS[word];
  if (KEEP_TRAILING_S.has(word)) return word;
  if (word.length <= 3) return word;

  // babies -> baby, pastries -> pastry (but not cookies -> cooky)
  if (word.length > 4 && word.endsWith('ies')) {
    return `${word.slice(0, -3)}y`;
  }
  // shelves -> shelf, loaves -> loaf
  if (word.length > 4 && word.endsWith('ves')) {
    if (/(?:ea|oa|el|al|ol|ar)ves$/.test(word)) {
      return `${word.slice(0, -3)}f`;
    }
    return `${word.slice(0, -3)}fe`;
  }
  // dresses -> dress, boxes -> box, watches -> watch, brushes -> brush, dishes -> dish
  if (word.length > 4 && word.endsWith('es')) {
    const base = word.slice(0, -2);
    if (/(?:ss|sh|ch|x|z|o)$/.test(base)) {
      return base;
    }
    // shirts/cakes/shoes etc. handled below if ending in -s
  }
  // Trailing singular -s (skip -ss, -us, -is)
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

export function tokenizeAndLemmatize(text: string): { rawTokens: string[]; lemmas: string[] } {
  const norm = normalizeText(text);
  if (!norm) return { rawTokens: [], lemmas: [] };
  const rawTokens = norm.split(' ').filter(Boolean);
  const lemmas = Array.from(new Set(rawTokens.map(lemmatizeWord).filter(Boolean)));
  return { rawTokens, lemmas };
}

export function getCanonicalCategoriesForTerm(wordOrPhrase: string): string[] {
  const norm = normalizeText(wordOrPhrase);
  if (!norm) return [];
  const found = new Set<string>();

  const direct = TERM_TO_CANONICAL.get(norm);
  if (direct) direct.forEach((c) => found.add(c));

  const { rawTokens, lemmas } = tokenizeAndLemmatize(norm);
  for (const t of [...rawTokens, ...lemmas]) {
    const matches = TERM_TO_CANONICAL.get(t);
    if (matches) matches.forEach((c) => found.add(c));
  }

  return Array.from(found);
}

export interface SearchRankResult<T extends SearchableProduct> {
  count: number;
  normalizedQuery: string;
  queryLemmas: string[];
  canonicalCategories: string[];
  products: T[];
  scores: Record<string, number>;
}

/**
 * Scores a product against normalized query tokens, lemmas, and category synonyms.
 * Returns 0 if unrelated.
 */
export function scoreProductMatch(
  product: SearchableProduct,
  rawQuery: string,
): number {
  const normQuery = normalizeText(rawQuery);
  if (!normQuery) return 1;

  const { rawTokens: qRaw, lemmas: qLemmas } = tokenizeAndLemmatize(normQuery);
  if (qLemmas.length === 0) return 1;

  const qCanonicals = getCanonicalCategoriesForTerm(normQuery);

  const normName = normalizeText(product.name);
  const normCategory = normalizeText(product.category);
  const normBiz = normalizeText(product.businessName);
  const normDesc = normalizeText(product.description || '');

  const nameTok = tokenizeAndLemmatize(product.name);
  const catTok = tokenizeAndLemmatize(product.category);
  const bizTok = tokenizeAndLemmatize(product.businessName);
  const descTok = tokenizeAndLemmatize(product.description || '');

  const pCanonicals = Array.from(
    new Set([
      ...getCanonicalCategoriesForTerm(product.category),
      ...getCanonicalCategoriesForTerm(product.name),
    ]),
  );

  let score = 0;

  // 1. Exact phrase matches
  if (normName === normQuery) score += 120;
  else if (normName.includes(normQuery) && normQuery.length >= 3) score += 55;

  if (normCategory === normQuery) score += 100;

  // 2. Canonical category / synonym equivalence (e.g., dress <-> dresses, cloth <-> clothes <-> clothing)
  const sharedCanonicals = qCanonicals.filter((c) => pCanonicals.includes(c));
  if (sharedCanonicals.length > 0) {
    score += 75;
    if (getCanonicalCategoriesForTerm(product.category).some((c) => sharedCanonicals.includes(c))) {
      score += 30;
    }
  }

  // 3. Per-token lemma & safe partial-prefix matching (no noisy random character overlap)
  let matchedNameOrCatTokens = 0;
  let matchedAnyTokens = 0;

  for (let i = 0; i < qLemmas.length; i++) {
    const ql = qLemmas[i];
    const qr = qRaw[i] || ql;
    const qTokenCanons = getCanonicalCategoriesForTerm(qr);

    const exactNameMatch = nameTok.lemmas.includes(ql) || nameTok.rawTokens.includes(qr);
    const exactCatMatch = catTok.lemmas.includes(ql) || catTok.rawTokens.includes(qr);
    const synonymMatch =
      qTokenCanons.length > 0 && qTokenCanons.some((c) => pCanonicals.includes(c));

    // Safe prefix matching only for tokens >= 4 chars (e.g. "choc" -> "chocolate")
    const prefixNameOrCat =
      qr.length >= 4 &&
      ([...nameTok.rawTokens, ...catTok.rawTokens, ...nameTok.lemmas, ...catTok.lemmas].some((t) =>
        t.startsWith(qr) || t.startsWith(ql),
      ));

    if (exactNameMatch) {
      score += 45;
      matchedNameOrCatTokens++;
      matchedAnyTokens++;
    } else if (exactCatMatch) {
      score += 40;
      matchedNameOrCatTokens++;
      matchedAnyTokens++;
    } else if (synonymMatch) {
      score += 35;
      matchedNameOrCatTokens++;
      matchedAnyTokens++;
    } else if (prefixNameOrCat) {
      score += 22;
      matchedNameOrCatTokens++;
      matchedAnyTokens++;
    } else if (
      bizTok.lemmas.includes(ql) ||
      bizTok.rawTokens.includes(qr) ||
      (qr.length >= 4 && normBiz.includes(qr))
    ) {
      score += 18;
      matchedAnyTokens++;
    } else if (
      descTok.lemmas.includes(ql) ||
      descTok.rawTokens.includes(qr) ||
      (qr.length >= 5 && normDesc.includes(qr))
    ) {
      score += 10;
      matchedAnyTokens++;
    }
  }

  // Require full relevance for multi-word queries when no canonical match hits
  if (qLemmas.length > 1 && matchedAnyTokens === 0 && sharedCanonicals.length === 0) {
    return 0;
  }
  if (matchedNameOrCatTokens === qLemmas.length) {
    score += 30;
  }

  return score;
}

export function categoryMatchesFilter(productCategory: string, selectedFilter: string): boolean {
  if (!selectedFilter || selectedFilter === 'All') return true;
  if (productCategory === selectedFilter) return true;
  const prodNorm = normalizeText(productCategory);
  const filterNorm = normalizeText(selectedFilter);
  if (prodNorm === filterNorm) return true;
  const prodCanons = getCanonicalCategoriesForTerm(productCategory);
  const filterCanons = getCanonicalCategoriesForTerm(selectedFilter);
  return filterCanons.some((c) => prodCanons.includes(c));
}

export function searchAndRankProducts<T extends SearchableProduct>(params: {
  products: T[];
  q?: string;
  category?: string;
  location?: string;
  minPrice?: number | null;
  maxPrice?: number | null;
  sort?: 'relevance' | 'price_asc' | 'price_desc' | 'rating';
  ratingLookup?: (product: T) => number;
}): SearchRankResult<T> {
  const rawQuery = (params.q || '').trim();
  const normalizedQuery = normalizeText(rawQuery);
  const { lemmas: queryLemmas } = tokenizeAndLemmatize(normalizedQuery);
  const canonicalCategories = getCanonicalCategoriesForTerm(normalizedQuery);
  const loc = normalizeText(params.location || '');
  const minP = typeof params.minPrice === 'number' && !Number.isNaN(params.minPrice) && params.minPrice > 0 ? params.minPrice : null;
  const maxP = typeof params.maxPrice === 'number' && !Number.isNaN(params.maxPrice) && params.maxPrice > 0 ? params.maxPrice : null;

  const scores: Record<string, number> = {};
  const matched: { product: T; score: number }[] = [];

  for (const p of params.products) {
    if (!categoryMatchesFilter(p.category || '', params.category || 'All')) continue;
    if (loc) {
      const pLoc = normalizeText(String(p.businessLocation || ''));
      if (!pLoc.includes(loc)) continue;
    }
    if (minP !== null && p.price < minP) continue;
    if (maxP !== null && p.price > maxP) continue;

    const sc = normalizedQuery ? scoreProductMatch(p, rawQuery) : 1;
    if (sc <= 0) continue;

    if (p.id) scores[p.id] = sc;
    matched.push({ product: p, score: sc });
  }

  const sortMode = params.sort || (normalizedQuery ? 'relevance' : 'price_asc');
  matched.sort((a, b) => {
    if (sortMode === 'price_asc') {
      if (a.product.price !== b.product.price) return a.product.price - b.product.price;
      return b.score - a.score;
    }
    if (sortMode === 'price_desc') {
      if (b.product.price !== a.product.price) return b.product.price - a.product.price;
      return b.score - a.score;
    }
    if (sortMode === 'rating' && params.ratingLookup) {
      const ra = params.ratingLookup(a.product);
      const rb = params.ratingLookup(b.product);
      if (rb !== ra) return rb - ra;
      return b.score - a.score;
    }
    // Relevance default
    if (b.score !== a.score) return b.score - a.score;
    return a.product.price - b.product.price;
  });

  return {
    count: matched.length,
    normalizedQuery,
    queryLemmas,
    canonicalCategories,
    products: matched.map((m) => m.product),
    scores,
  };
}
