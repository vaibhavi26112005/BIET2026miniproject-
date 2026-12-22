import Papa from 'papaparse';

export const EXPENSE_CATEGORIES = [
  'Raw Materials',
  'Employee Salaries',
  'Rent',
  'Electricity',
  'Packaging',
  'Transportation',
  'Marketing',
  'Maintenance',
  'Other Expenses',
] as const;

export type ExpenseCategoryOption = (typeof EXPENSE_CATEGORIES)[number];

export const PAYMENT_METHODS = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Other',
] as const;

export type PaymentMethodOption = (typeof PAYMENT_METHODS)[number];

export type BizTwinCsvType = 'product_costs' | 'sales' | 'expenses';

export interface CsvRowError {
  rowNumber: number;
  message: string;
  raw?: Record<string, string>;
}

export interface ParsedProductCostRow {
  rowNumber: number;
  storeName: string;
  productName: string;
  sellingPriceINR: number;
  estimatedExpenseINR: number;
  profitINR: number;
  profitMarginPct: number;
  existsInCatalog: boolean;
}

export interface ProductCostAnalysisSummary {
  totalProducts: number;
  totalSellingValueINR: number;
  totalEstimatedExpensesINR: number;
  totalUnitProfitINR: number;
  averageProfitMarginPct: number;
  highestProfitProduct: ParsedProductCostRow | null;
  lowestProfitProduct: ParsedProductCostRow | null;
  negativeMarginProducts: ParsedProductCostRow[];
  rows: ParsedProductCostRow[];
}

export interface ParsedSalesRow {
  rowNumber: number;
  date: string;
  productName: string;
  quantitySold: number;
  sellingPrice: number;
  totalRevenue: number;
  customerName?: string;
  dedupeKey: string;
  warning?: string;
}

export interface ParsedExpenseRow {
  rowNumber: number;
  date: string;
  expenseCategory: string;
  description: string;
  amount: number;
  paymentMethod?: string;
  dedupeKey: string;
}

export interface CsvParseResult<TRow> {
  csvType: BizTwinCsvType;
  fileName: string;
  totalRows: number;
  detectedColumns: Record<string, string>;
  missingColumns: string[];
  validRows: TRow[];
  invalidRows: CsvRowError[];
  duplicateRows: CsvRowError[];
  errors: string[];
  productAnalysis?: ProductCostAnalysisSummary;
}

export const PRODUCT_COST_CSV_TEMPLATE =
  'store_name,product_name,selling_price_inr,estimated_expense_inr\n' +
  'Sri Lakshmi Bakery,Dark Chocolate Cake,450,280\n' +
  'Sri Lakshmi Bakery,Vanilla Pastry,80,45\n' +
  'Sri Lakshmi Bakery,Butter Cookies Pack,180,105\n';

export const SALES_CSV_TEMPLATE =
  'Date,Product Name,Quantity Sold,Selling Price,Total Sales Amount,Customer Name\n' +
  '2026-12-01,Dark Chocolate Cake,2,450,900,Walk-in Customer\n' +
  '2026-12-02,Vanilla Pastry,5,80,400,Asha R\n';

export const EXPENSE_CSV_TEMPLATE =
  'Date,Expense Category,Expense Description,Amount,Payment Method\n' +
  '2026-12-01,Rent,Monthly shop rent,18000,Bank Transfer\n' +
  '2026-12-02,Electricity,Store electricity bill,4200,UPI\n' +
  '2026-12-03,Packaging,Cake boxes and carry bags,1250,Cash\n';

export function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-/().₹]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function normalizeProductKey(name: string): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function parseInrNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw ?? '')
    .trim()
    .replace(/₹/g, '')
    .replace(/\binr\b/gi, '')
    .replace(/\brs\.?/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  if (!str) return null;
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

export function normalizeDateString(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  // YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY (Indian default) — fallback to MM/DD if middle > 12
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[T\s].*)?$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    if (second > 12 && first <= 12 && isValidCalendarDate(year, first, second)) {
      return `${year}-${String(first).padStart(2, '0')}-${String(second).padStart(2, '0')}`;
    }
    if (isValidCalendarDate(year, second, first)) {
      return `${year}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
    }
    return null;
  }

  // DD-Mon-YYYY / DD Mon YY (e.g. "01 Dec 2026" or "5-Jan-26")
  const monthNames: Record<string, number> = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };
  const dMonY = s.match(/^(\d{1,2})[\s\-/.]([A-Za-z]+)[\s\-/.,](\d{2}|\d{4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const month = monthNames[dMonY[2].toLowerCase()];
    let year = Number(dMonY[3]);
    if (year < 100) year += 2000;
    if (month && isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const monDY = s.match(/^([A-Za-z]+)[\s\-/.](\d{1,2}),?[\s\-/.](\d{2}|\d{4})$/);
  if (monDY) {
    const month = monthNames[monDY[1].toLowerCase()];
    const day = Number(monDY[2]);
    let year = Number(monDY[3]);
    if (year < 100) year += 2000;
    if (month && isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Fallback for textual dates using local components (avoid UTC day shift)
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = parsed.getMonth() + 1;
    const d = parsed.getDate();
    if (y >= 2000 && y <= 2100 && isValidCalendarDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function isCogsExpenseCategory(raw: string): boolean {
  const low = String(raw ?? '').trim().toLowerCase();
  return /\b(cogs|cost of goods|cost of sales|product cost|production cost|direct cost|goods sold|merchandise cost)\b/.test(low);
}

export function normalizeExpenseCategory(raw: string): string {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return '';
  const low = cleaned.toLowerCase();
  if (isCogsExpenseCategory(low)) {
    return 'Cost of Goods Sold (COGS)';
  }
  if (/(raw\s*mat|ingredient|flour|sugar|dairy|stock\s*purchase|inventory\s*buy|material)/.test(low)) {
    return 'Raw Materials';
  }
  if (/(salar|wage|payroll|staff|employee|labour|labor)/.test(low)) {
    return 'Employee Salaries';
  }
  if (/(rent|lease)/.test(low)) {
    return 'Rent';
  }
  if (/(electr|power|eb\s*bill|utility|utilities|gas|water\s*bill)/.test(low)) {
    return 'Electricity';
  }
  if (/(packag|box|bag|wrap|label|container)/.test(low)) {
    return 'Packaging';
  }
  if (/(transport|deliver|fuel|petrol|diesel|freight|logistics|shipping)/.test(low)) {
    return 'Transportation';
  }
  if (/(market|advert|ads\b|promo|social\s*media|banner|flyer)/.test(low)) {
    return 'Marketing';
  }
  if (/(mainten|repair|service|equip|clean)/.test(low)) {
    return 'Maintenance';
  }
  const exact = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === low);
  return exact ?? cleaned.slice(0, 100);
}

export function buildSalesDedupeKey(params: {
  businessId: string;
  date: string;
  productName: string;
  quantitySold: number;
  sellingPrice: number;
  totalRevenue: number;
  customerName?: string;
}): string {
  return [
    params.businessId.trim(),
    params.date.trim(),
    normalizeProductKey(params.productName),
    Number(params.quantitySold).toFixed(2),
    Number(params.sellingPrice).toFixed(2),
    Number(params.totalRevenue).toFixed(2),
    normalizeProductKey(params.customerName || ''),
  ].join('|');
}

export function buildExpenseDedupeKey(params: {
  businessId: string;
  date: string;
  expenseCategory: string;
  amount: number;
  description?: string;
}): string {
  return [
    params.businessId.trim(),
    params.date.trim(),
    normalizeProductKey(params.expenseCategory),
    Number(params.amount).toFixed(2),
    normalizeProductKey(params.description || ''),
  ].join('|');
}

function resolveColumn(headers: string[], aliases: string[]): string | null {
  const normalizedMap = new Map<string, string>();
  for (const h of headers) {
    normalizedMap.set(normalizeHeader(h), h);
  }
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (normalizedMap.has(key)) {
      return normalizedMap.get(key)!;
    }
  }
  // Soft partial match fallback for headings like "Selling Price (₹)"
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (key.length < 4) continue;
    for (const [norm, orig] of normalizedMap.entries()) {
      if (norm === key || norm.startsWith(`${key}_`) || norm.endsWith(`_${key}`) || norm.includes(key)) {
        return orig;
      }
    }
  }
  return null;
}

function extractCsvRows(csvText: string): {
  headers: string[];
  rows: Record<string, string>[];
  parseErrors: string[];
} {
  const cleaned = String(csvText ?? '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { headers: [], rows: [], parseErrors: ['The uploaded CSV file is empty.'] };
  }

  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^\uFEFF/, '').trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter((h) => h.trim().length > 0);
  const parseErrors = (parsed.errors ?? [])
    .filter((e) => e.code !== 'TooFewFields' || (e.row !== undefined && e.row >= 0))
    .slice(0, 10)
    .map((e) => `CSV syntax issue${e.row !== undefined ? ` on row ${e.row + 2}` : ''}: ${e.message}`);

  const rows = (parsed.data ?? []).filter((r) =>
    Object.values(r).some((val) => String(val ?? '').trim().length > 0),
  );

  return { headers, rows, parseErrors };
}

export function computeProductCostAnalysis(
  rows: {
    rowNumber?: number;
    storeName: string;
    productName: string;
    sellingPriceINR: number;
    estimatedExpenseINR: number;
    existsInCatalog?: boolean;
  }[],
): ProductCostAnalysisSummary {
  const enriched: ParsedProductCostRow[] = rows.map((r, idx) => {
    const sp = Number(r.sellingPriceINR) || 0;
    const exp = Number(r.estimatedExpenseINR) || 0;
    const profit = Number((sp - exp).toFixed(2));
    const margin = sp > 0 ? Number(((profit / sp) * 100).toFixed(2)) : 0;
    return {
      rowNumber: r.rowNumber ?? idx + 1,
      storeName: r.storeName,
      productName: r.productName,
      sellingPriceINR: Number(sp.toFixed(2)),
      estimatedExpenseINR: Number(exp.toFixed(2)),
      profitINR: profit,
      profitMarginPct: margin,
      existsInCatalog: Boolean(r.existsInCatalog),
    };
  });

  const totalProducts = enriched.length;
  const totalSellingValueINR = Number(enriched.reduce((acc, r) => acc + r.sellingPriceINR, 0).toFixed(2));
  const totalEstimatedExpensesINR = Number(enriched.reduce((acc, r) => acc + r.estimatedExpenseINR, 0).toFixed(2));
  const totalUnitProfitINR = Number((totalSellingValueINR - totalEstimatedExpensesINR).toFixed(2));
  const averageProfitMarginPct =
    totalSellingValueINR > 0 ? Number(((totalUnitProfitINR / totalSellingValueINR) * 100).toFixed(2)) : 0;

  const sortedByProfit = [...enriched].sort((a, b) => b.profitINR - a.profitINR);
  const highestProfitProduct = sortedByProfit[0] ?? null;
  const lowestProfitProduct = sortedByProfit.length > 0 ? sortedByProfit[sortedByProfit.length - 1] : null;
  const negativeMarginProducts = enriched.filter((r) => r.profitINR < 0);

  return {
    totalProducts,
    totalSellingValueINR,
    totalEstimatedExpensesINR,
    totalUnitProfitINR,
    averageProfitMarginPct,
    highestProfitProduct,
    lowestProfitProduct,
    negativeMarginProducts,
    rows: enriched,
  };
}

export function parseProductCostCsv(params: {
  csvText: string;
  fileName: string;
  defaultStoreName?: string;
  existingProductKeys?: string[];
}): CsvParseResult<ParsedProductCostRow> {
  const { csvText, fileName, defaultStoreName = 'Store', existingProductKeys = [] } = params;
  const { headers, rows, parseErrors } = extractCsvRows(csvText);

  const detectedColumns: Record<string, string> = {};
  const missingColumns: string[] = [];

  const storeCol = resolveColumn(headers, [
    'store_name',
    'store',
    'shop_name',
    'shop',
    'business_name',
    'business',
    'branch',
  ]);
  const productCol = resolveColumn(headers, [
    'product_name',
    'product',
    'item_name',
    'item',
    'name',
    'sku_name',
    'title',
  ]);
  const sellingCol = resolveColumn(headers, [
    'selling_price_inr',
    'selling_price',
    'price_inr',
    'price',
    'unit_price',
    'mrp',
    'sale_price',
    'rate',
    'sp',
  ]);
  const expenseCol = resolveColumn(headers, [
    'estimated_expense_inr',
    'estimated_expense',
    'expense_inr',
    'expense',
    'estimated_cost',
    'cost_price_inr',
    'cost_price',
    'production_cost',
    'making_cost',
    'unit_cost',
    'cost',
    'cp',
  ]);

  if (storeCol) detectedColumns.store_name = storeCol;
  if (productCol) detectedColumns.product_name = productCol;
  else missingColumns.push('product_name (or Product Name)');
  if (sellingCol) detectedColumns.selling_price_inr = sellingCol;
  else missingColumns.push('selling_price_inr (or Selling Price / Price)');
  if (expenseCol) detectedColumns.estimated_expense_inr = expenseCol;
  else missingColumns.push('estimated_expense_inr (or Expense / Cost)');

  const errors: string[] = [...parseErrors];
  if (headers.length === 0) {
    return {
      csvType: 'product_costs',
      fileName,
      totalRows: 0,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors: errors.length > 0 ? errors : ['No header columns detected in the CSV file.'],
    };
  }

  if (missingColumns.length > 0) {
    errors.push(
      `Missing required column(s): ${missingColumns.join(', ')}. Detected columns: ${headers.join(', ')}.`,
    );
    return {
      csvType: 'product_costs',
      fileName,
      totalRows: rows.length,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors,
    };
  }

  const catalogSet = new Set(existingProductKeys.map(normalizeProductKey));
  const seenInFile = new Set<string>();
  const validRows: ParsedProductCostRow[] = [];
  const invalidRows: CsvRowError[] = [];
  const duplicateRows: CsvRowError[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const rawStore = storeCol ? String(raw[storeCol] ?? '').trim() : '';
    const storeName = rawStore || defaultStoreName;
    const productName = String(raw[productCol!] ?? '').trim();
    const rawSell = String(raw[sellingCol!] ?? '').trim();
    const rawExp = String(raw[expenseCol!] ?? '').trim();

    if (!productName) {
      invalidRows.push({ rowNumber, message: 'Product name is empty.', raw });
      return;
    }
    if (!rawSell) {
      invalidRows.push({ rowNumber, message: `Missing selling price for "${productName}".`, raw });
      return;
    }
    if (!rawExp) {
      invalidRows.push({ rowNumber, message: `Missing estimated expense/cost for "${productName}".`, raw });
      return;
    }

    const sellingPriceINR = parseInrNumber(rawSell);
    const estimatedExpenseINR = parseInrNumber(rawExp);

    if (sellingPriceINR === null || sellingPriceINR <= 0) {
      invalidRows.push({
        rowNumber,
        message: `Invalid selling price "${rawSell}" for "${productName}". Must be greater than ₹0.`,
        raw,
      });
      return;
    }
    if (estimatedExpenseINR === null || estimatedExpenseINR < 0) {
      invalidRows.push({
        rowNumber,
        message: `Invalid estimated expense "${rawExp}" for "${productName}". Must be ₹0 or higher.`,
        raw,
      });
      return;
    }

    const pKey = normalizeProductKey(productName);
    if (seenInFile.has(pKey)) {
      duplicateRows.push({
        rowNumber,
        message: `Duplicate product "${productName}" inside this CSV file (skipped).`,
        raw,
      });
      return;
    }
    seenInFile.add(pKey);

    const profitINR = Number((sellingPriceINR - estimatedExpenseINR).toFixed(2));
    const profitMarginPct = Number(((profitINR / sellingPriceINR) * 100).toFixed(2));

    validRows.push({
      rowNumber,
      storeName: storeName.slice(0, 140),
      productName: productName.slice(0, 140),
      sellingPriceINR: Number(sellingPriceINR.toFixed(2)),
      estimatedExpenseINR: Number(estimatedExpenseINR.toFixed(2)),
      profitINR,
      profitMarginPct,
      existsInCatalog: catalogSet.has(pKey),
    });
  });

  const productAnalysis = computeProductCostAnalysis(validRows);

  return {
    csvType: 'product_costs',
    fileName,
    totalRows: rows.length,
    detectedColumns,
    missingColumns,
    validRows,
    invalidRows,
    duplicateRows,
    errors,
    productAnalysis,
  };
}

export function parseSalesCsv(params: {
  csvText: string;
  fileName: string;
  businessId: string;
  existingDedupeKeys?: string[];
}): CsvParseResult<ParsedSalesRow> {
  const { csvText, fileName, businessId, existingDedupeKeys = [] } = params;
  const { headers, rows, parseErrors } = extractCsvRows(csvText);

  const detectedColumns: Record<string, string> = {};
  const missingColumns: string[] = [];

  const dateCol = resolveColumn(headers, ['date', 'sale_date', 'transaction_date', 'order_date', 'bill_date']);
  const productCol = resolveColumn(headers, ['product_name', 'product', 'item_name', 'item', 'name']);
  const qtyCol = resolveColumn(headers, ['quantity_sold', 'quantity', 'qty', 'units_sold', 'units', 'count']);
  const priceCol = resolveColumn(headers, [
    'selling_price_inr',
    'selling_price',
    'unit_price',
    'price_inr',
    'price',
    'rate',
    'sp',
  ]);
  const totalCol = resolveColumn(headers, [
    'total_sales_amount',
    'total_amount',
    'total_revenue',
    'sales_amount',
    'revenue',
    'total',
    'amount',
  ]);
  const customerCol = resolveColumn(headers, ['customer_name', 'customer', 'buyer_name', 'buyer', 'client']);

  if (dateCol) detectedColumns.date = dateCol;
  else missingColumns.push('Date');
  if (productCol) detectedColumns.product_name = productCol;
  else missingColumns.push('Product Name');
  if (qtyCol) detectedColumns.quantity_sold = qtyCol;
  else missingColumns.push('Quantity Sold');
  if (priceCol) detectedColumns.selling_price = priceCol;
  if (totalCol) detectedColumns.total_sales_amount = totalCol;
  if (!priceCol && !totalCol) {
    missingColumns.push('Selling Price (or Total Sales Amount)');
  }
  if (customerCol) detectedColumns.customer_name = customerCol;

  const errors: string[] = [...parseErrors];
  if (headers.length === 0) {
    return {
      csvType: 'sales',
      fileName,
      totalRows: 0,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors: errors.length > 0 ? errors : ['No header columns detected in the Sales CSV file.'],
    };
  }

  if (missingColumns.length > 0) {
    errors.push(
      `Missing required column(s): ${missingColumns.join(', ')}. Detected columns: ${headers.join(', ')}.`,
    );
    return {
      csvType: 'sales',
      fileName,
      totalRows: rows.length,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors,
    };
  }

  const existingSet = new Set(existingDedupeKeys);
  const seenInFile = new Set<string>();
  const validRows: ParsedSalesRow[] = [];
  const invalidRows: CsvRowError[] = [];
  const duplicateRows: CsvRowError[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const rawDate = String(raw[dateCol!] ?? '').trim();
    const date = normalizeDateString(rawDate);
    const productName = String(raw[productCol!] ?? '').trim();
    const rawQty = String(raw[qtyCol!] ?? '').trim();
    const rawPrice = priceCol ? String(raw[priceCol] ?? '').trim() : '';
    const rawTotal = totalCol ? String(raw[totalCol] ?? '').trim() : '';
    const customerName = customerCol ? String(raw[customerCol] ?? '').trim().slice(0, 120) : '';

    if (!date) {
      invalidRows.push({
        rowNumber,
        message: rawDate ? `Invalid date "${rawDate}". Use YYYY-MM-DD or DD-MM-YYYY.` : 'Date is empty.',
        raw,
      });
      return;
    }
    if (!productName) {
      invalidRows.push({ rowNumber, message: 'Product Name is empty.', raw });
      return;
    }

    const quantitySold = parseInrNumber(rawQty);
    if (quantitySold === null || quantitySold <= 0) {
      invalidRows.push({
        rowNumber,
        message: `Invalid quantity "${rawQty}" for "${productName}". Must be greater than 0.`,
        raw,
      });
      return;
    }

    let sellingPrice = rawPrice ? parseInrNumber(rawPrice) : null;
    let totalRevenue = rawTotal ? parseInrNumber(rawTotal) : null;
    let warning: string | undefined;

    if (sellingPrice === null && totalRevenue !== null && totalRevenue >= 0) {
      sellingPrice = Number((totalRevenue / quantitySold).toFixed(2));
    } else if (sellingPrice !== null && sellingPrice >= 0 && totalRevenue === null) {
      totalRevenue = Number((quantitySold * sellingPrice).toFixed(2));
    } else if (sellingPrice !== null && totalRevenue !== null) {
      const computed = Number((quantitySold * sellingPrice).toFixed(2));
      if (Math.abs(computed - totalRevenue) > 1) {
        warning = `Provided total ₹${totalRevenue} differs from Qty × Price (₹${computed}); kept provided total.`;
      }
    }

    if (sellingPrice === null || sellingPrice < 0 || totalRevenue === null || totalRevenue < 0) {
      invalidRows.push({
        rowNumber,
        message: `Invalid selling price or total amount for "${productName}".`,
        raw,
      });
      return;
    }

    const dedupeKey = buildSalesDedupeKey({
      businessId,
      date,
      productName,
      quantitySold,
      sellingPrice,
      totalRevenue,
      customerName: customerName || undefined,
    });

    if (seenInFile.has(dedupeKey)) {
      duplicateRows.push({
        rowNumber,
        message: `Duplicate transaction inside CSV: ${date} · ${productName} (${quantitySold} × ₹${sellingPrice}).`,
        raw,
      });
      return;
    }
    if (existingSet.has(dedupeKey)) {
      duplicateRows.push({
        rowNumber,
        message: `Already imported transaction: ${date} · ${productName} (₹${totalRevenue}).`,
        raw,
      });
      return;
    }
    seenInFile.add(dedupeKey);

    validRows.push({
      rowNumber,
      date,
      productName: productName.slice(0, 140),
      quantitySold: Number(quantitySold.toFixed(2)),
      sellingPrice: Number(sellingPrice.toFixed(2)),
      totalRevenue: Number(totalRevenue.toFixed(2)),
      ...(customerName ? { customerName } : {}),
      dedupeKey,
      ...(warning ? { warning } : {}),
    });
  });

  return {
    csvType: 'sales',
    fileName,
    totalRows: rows.length,
    detectedColumns,
    missingColumns,
    validRows,
    invalidRows,
    duplicateRows,
    errors,
  };
}

export function parseExpenseCsv(params: {
  csvText: string;
  fileName: string;
  businessId: string;
  existingDedupeKeys?: string[];
}): CsvParseResult<ParsedExpenseRow> {
  const { csvText, fileName, businessId, existingDedupeKeys = [] } = params;
  const { headers, rows, parseErrors } = extractCsvRows(csvText);

  const detectedColumns: Record<string, string> = {};
  const missingColumns: string[] = [];

  const dateCol = resolveColumn(headers, ['date', 'expense_date', 'payment_date', 'bill_date']);
  const catCol = resolveColumn(headers, ['expense_category', 'category', 'expense_type', 'type', 'head']);
  const descCol = resolveColumn(headers, [
    'expense_description',
    'description',
    'particulars',
    'details',
    'notes',
    'note',
    'reason',
  ]);
  const amountCol = resolveColumn(headers, [
    'amount_inr',
    'amount',
    'expense_amount',
    'total_amount',
    'cost',
    'expense',
    'total',
  ]);
  const payCol = resolveColumn(headers, ['payment_method', 'payment_mode', 'payment', 'mode', 'paid_via']);

  if (dateCol) detectedColumns.date = dateCol;
  else missingColumns.push('Date');
  if (catCol) detectedColumns.expense_category = catCol;
  else missingColumns.push('Expense Category');
  if (descCol) detectedColumns.expense_description = descCol;
  if (amountCol) detectedColumns.amount = amountCol;
  else missingColumns.push('Amount');
  if (payCol) detectedColumns.payment_method = payCol;

  const errors: string[] = [...parseErrors];
  if (headers.length === 0) {
    return {
      csvType: 'expenses',
      fileName,
      totalRows: 0,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors: errors.length > 0 ? errors : ['No header columns detected in the Expense CSV file.'],
    };
  }

  if (missingColumns.length > 0) {
    errors.push(
      `Missing required column(s): ${missingColumns.join(', ')}. Detected columns: ${headers.join(', ')}.`,
    );
    return {
      csvType: 'expenses',
      fileName,
      totalRows: rows.length,
      detectedColumns,
      missingColumns,
      validRows: [],
      invalidRows: [],
      duplicateRows: [],
      errors,
    };
  }

  const existingSet = new Set(existingDedupeKeys);
  const seenInFile = new Set<string>();
  const validRows: ParsedExpenseRow[] = [];
  const invalidRows: CsvRowError[] = [];
  const duplicateRows: CsvRowError[] = [];

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const rawDate = String(raw[dateCol!] ?? '').trim();
    const date = normalizeDateString(rawDate);
    const rawCategory = String(raw[catCol!] ?? '').trim();
    const expenseCategory = normalizeExpenseCategory(rawCategory);
    const description = descCol ? String(raw[descCol] ?? '').trim().slice(0, 500) : '';
    const rawAmount = String(raw[amountCol!] ?? '').trim();
    const paymentMethod = payCol ? String(raw[payCol] ?? '').trim().slice(0, 60) : '';

    if (!date) {
      invalidRows.push({
        rowNumber,
        message: rawDate ? `Invalid date "${rawDate}". Use YYYY-MM-DD or DD-MM-YYYY.` : 'Date is empty.',
        raw,
      });
      return;
    }
    if (!expenseCategory) {
      invalidRows.push({ rowNumber, message: 'Expense Category is empty.', raw });
      return;
    }
    const amount = parseInrNumber(rawAmount);
    if (amount === null || amount <= 0) {
      invalidRows.push({
        rowNumber,
        message: `Invalid amount "${rawAmount}" for "${expenseCategory}". Must be greater than ₹0.`,
        raw,
      });
      return;
    }

    const dedupeKey = buildExpenseDedupeKey({
      businessId,
      date,
      expenseCategory,
      amount,
      description,
    });

    if (seenInFile.has(dedupeKey)) {
      duplicateRows.push({
        rowNumber,
        message: `Duplicate expense inside CSV: ${date} · ${expenseCategory} (₹${amount}).`,
        raw,
      });
      return;
    }
    if (existingSet.has(dedupeKey)) {
      duplicateRows.push({
        rowNumber,
        message: `Already imported expense: ${date} · ${expenseCategory} (₹${amount}).`,
        raw,
      });
      return;
    }
    seenInFile.add(dedupeKey);

    validRows.push({
      rowNumber,
      date,
      expenseCategory,
      description,
      amount: Number(amount.toFixed(2)),
      ...(paymentMethod ? { paymentMethod } : {}),
      dedupeKey,
    });
  });

  return {
    csvType: 'expenses',
    fileName,
    totalRows: rows.length,
    detectedColumns,
    missingColumns,
    validRows,
    invalidRows,
    duplicateRows,
    errors,
  };
}
