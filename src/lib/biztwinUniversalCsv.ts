import Papa from 'papaparse';
import {
  buildExpenseDedupeKey,
  buildSalesDedupeKey,
  normalizeDateString,
  normalizeExpenseCategory,
  normalizeHeader,
  normalizeProductKey,
  parseInrNumber,
  type CsvRowError,
  type ParsedExpenseRow,
  type ParsedProductCostRow,
  type ParsedSalesRow,
} from './biztwinCsv.ts';

export type UniversalDatasetType =
  | 'sales'
  | 'expenses'
  | 'product_costs'
  | 'inventory'
  | 'mixed'
  | 'unknown';

export type CanonicalField =
  | 'date'
  | 'storeName'
  | 'productName'
  | 'quantity'
  | 'unitPrice'
  | 'totalAmount'
  | 'costPrice'
  | 'expenseAmount'
  | 'expenseCategory'
  | 'expenseDescription'
  | 'paymentMethod'
  | 'customerName'
  | 'availableStock'
  | 'minimumStockLevel'
  | 'reorderQuantity'
  | 'category'
  | 'rowType'
  | 'paymentStatus';

export const CANONICAL_FIELD_META: {
  key: CanonicalField;
  label: string;
  group: 'Common' | 'Sales' | 'Expenses' | 'Product / Cost' | 'Inventory';
}[] = [
  { key: 'date', label: 'Date / Bill Date', group: 'Common' },
  { key: 'rowType', label: 'Transaction Type (Sale / Expense)', group: 'Common' },
  { key: 'paymentStatus', label: 'Payment / Invoice Status', group: 'Common' },
  { key: 'storeName', label: 'Store / Shop Name', group: 'Common' },
  { key: 'productName', label: 'Product / Item / Particulars', group: 'Sales' },
  { key: 'quantity', label: 'Quantity / Units / Qty', group: 'Sales' },
  { key: 'unitPrice', label: 'Selling Price / Rate', group: 'Sales' },
  { key: 'totalAmount', label: 'Total / Sales Value / Amount', group: 'Sales' },
  { key: 'customerName', label: 'Customer / Buyer Name', group: 'Sales' },
  { key: 'costPrice', label: 'Unit Cost / Cost Price / Production Cost', group: 'Product / Cost' },
  { key: 'category', label: 'Product Category', group: 'Product / Cost' },
  { key: 'expenseAmount', label: 'Expense / Amount Paid / Expenditure', group: 'Expenses' },
  { key: 'expenseCategory', label: 'Expense Category / Head', group: 'Expenses' },
  { key: 'expenseDescription', label: 'Expense Description / Narration', group: 'Expenses' },
  { key: 'paymentMethod', label: 'Payment Method / Mode', group: 'Expenses' },
  { key: 'availableStock', label: 'Available Stock / On Hand', group: 'Inventory' },
  { key: 'minimumStockLevel', label: 'Minimum Stock Level', group: 'Inventory' },
  { key: 'reorderQuantity', label: 'Reorder Quantity', group: 'Inventory' },
];

export type ColumnMapping = Partial<Record<CanonicalField, string | null>>;

export interface ColumnProfile {
  header: string;
  normalized: string;
  sampleValues: string[];
  nonEmptyCount: number;
  numericRatio: number;
  dateRatio: number;
  currencyLikeRatio: number;
  uniqueCount: number;
}

export interface ParsedInventoryRow {
  rowNumber: number;
  productName: string;
  availableStock: number;
  minimumStockLevel: number;
  reorderQuantity: number;
  productCategory: string;
}

export interface UniversalCsvAnalysisResult {
  fileName: string;
  headers: string[];
  totalRows: number;
  sampleRows: Record<string, string>[];
  columnProfiles: ColumnProfile[];
  datasetType: UniversalDatasetType;
  confidence: 'high' | 'medium' | 'low';
  mappingSource: 'ai' | 'heuristic' | 'manual_override';
  aiNote?: string;
  summaryNote: string;
  columnMapping: ColumnMapping;
  uncertainFields: CanonicalField[];
  missingInfo: string[];
  needsMappingConfirmation: boolean;
  extracted: {
    salesRows: ParsedSalesRow[];
    expenseRows: ParsedExpenseRow[];
    productCostRows: ParsedProductCostRow[];
    inventoryRows: ParsedInventoryRow[];
  };
  invalidRows: CsvRowError[];
  duplicateRows: CsvRowError[];
  skippedUnpaidCount?: number;
  unmappedHeaders?: string[];
  warnings: string[];
}

export function extractUniversalCsvTable(csvText: string): {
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

  const headers = (parsed.meta.fields ?? [])
    .map((h) => h.trim())
    .filter((h) => h.length > 0);

  const parseErrors = (parsed.errors ?? [])
    .filter((e) => e.code !== 'TooFewFields' || (e.row !== undefined && e.row >= 0))
    .slice(0, 8)
    .map((e) => `CSV format note${e.row !== undefined ? ` (row ${e.row + 2})` : ''}: ${e.message}`);

  const rows = (parsed.data ?? []).filter((r) =>
    Object.values(r).some((val) => String(val ?? '').trim().length > 0),
  );

  return { headers, rows, parseErrors };
}

export function profileCsvColumns(headers: string[], rows: Record<string, string>[]): ColumnProfile[] {
  const sampleSlice = rows.slice(0, 40);
  return headers.map((header) => {
    const values = sampleSlice.map((r) => String(r[header] ?? '').trim()).filter((v) => v.length > 0);
    const uniqueValues = Array.from(new Set(values));
    let numCount = 0;
    let dateCount = 0;
    let currencyCount = 0;

    for (const v of values) {
      if (normalizeDateString(v) !== null) dateCount += 1;
      if (/[₹$]|\binr\b|\brs\.?\b/i.test(v)) currencyCount += 1;
      if (parseInrNumber(v) !== null) numCount += 1;
    }

    const denom = Math.max(1, values.length);
    return {
      header,
      normalized: normalizeHeader(header),
      sampleValues: uniqueValues.slice(0, 5),
      nonEmptyCount: values.length,
      numericRatio: Number((numCount / denom).toFixed(2)),
      dateRatio: Number((dateCount / denom).toFixed(2)),
      currencyLikeRatio: Number((currencyCount / denom).toFixed(2)),
      uniqueCount: uniqueValues.length,
    };
  });
}

const FIELD_ALIASES: Record<CanonicalField, string[]> = {
  date: [
    'date',
    'bill_date',
    'transaction_date',
    'txn_date',
    'invoice_date',
    'sale_date',
    'order_date',
    'expense_date',
    'payment_date',
    'entry_date',
    'billing_date',
    'dt',
    'dated',
    'day',
  ],
  rowType: [
    'transaction_type',
    'record_type',
    'entry_type',
    'voucher_type',
    'txn_type',
    'dr_cr',
    'flow',
    'direction',
    'kind',
    'type',
  ],
  paymentStatus: [
    'payment_status',
    'invoice_status',
    'order_status',
    'paid_status',
    'bill_status',
    'status',
  ],
  storeName: [
    'store_name',
    'store',
    'shop_name',
    'shop',
    'business_name',
    'business',
    'branch',
    'outlet',
  ],
  productName: [
    'product_name',
    'product',
    'item_name',
    'item',
    'particulars',
    'sku_name',
    'goods',
    'service_name',
    'service',
    'menu_item',
    'merchandise',
    'product_title',
    'title',
  ],
  quantity: [
    'quantity_sold',
    'quantity',
    'qty_sold',
    'qty',
    'units_sold',
    'units',
    'unit_sold',
    'count',
    'pcs',
    'nos',
    'sold_qty',
    'volume',
    'pieces',
  ],
  unitPrice: [
    'selling_price_inr',
    'selling_price',
    'unit_price_inr',
    'unit_price',
    'sale_price',
    'price_inr',
    'price',
    'rate_inr',
    'rate',
    'mrp',
    'sp',
    'unit_rate',
    'selling_rate',
  ],
  totalAmount: [
    'total_sales_amount',
    'sales_value',
    'sales_amount',
    'sale_amount',
    'total_revenue',
    'revenue',
    'total_amount',
    'grand_total',
    'net_amount',
    'bill_amount',
    'invoice_amount',
    'line_total',
    'total_sales',
    'turnover',
    'gross_sales',
    'total',
    'amount',
    'value',
  ],
  customerName: [
    'customer_name',
    'customer',
    'buyer_name',
    'buyer',
    'client_name',
    'client',
    'party_name',
    'party',
    'billed_to',
  ],
  costPrice: [
    'estimated_expense_inr',
    'estimated_expense',
    'cost_price_inr',
    'cost_price',
    'unit_cost',
    'production_cost',
    'making_cost',
    'manufacturing_cost',
    'purchase_price',
    'purchase_rate',
    'buying_price',
    'estimated_cost',
    'cogs_per_unit',
    'unit_expense',
    'cp',
    'product_cost',
    'cost_per_unit',
    'cost',
  ],
  expenseAmount: [
    'expense_amount',
    'amount_paid',
    'expenditure',
    'operating_expense',
    'opex',
    'spend',
    'spent',
    'outflow',
    'debit',
    'expense_inr',
    'expense',
    'paid_amount',
    'bill_paid',
  ],
  expenseCategory: [
    'expense_category',
    'expense_type',
    'expense_head',
    'account_head',
    'cost_category',
    'ledger',
    'head',
    'spend_category',
    'budget_head',
    'category',
  ],
  expenseDescription: [
    'expense_description',
    'description',
    'narration',
    'remarks',
    'details',
    'notes',
    'note',
    'reason',
    'memo',
    'particular',
  ],
  paymentMethod: [
    'payment_method',
    'payment_mode',
    'paid_via',
    'payment',
    'mode',
    'pay_mode',
    'tender',
    'channel',
  ],
  availableStock: [
    'available_stock',
    'current_stock',
    'closing_stock',
    'stock_quantity',
    'stock_on_hand',
    'on_hand',
    'stock_qty',
    'stock',
    'inventory_qty',
    'inventory',
  ],
  minimumStockLevel: [
    'minimum_stock_level',
    'min_stock_level',
    'minimum_stock',
    'min_stock',
    'reorder_level',
    'safety_stock',
    'threshold',
  ],
  reorderQuantity: [
    'reorder_quantity',
    'reorder_qty',
    'order_quantity',
    'order_qty',
    'restock_qty',
  ],
  category: [
    'product_category',
    'item_category',
    'department',
    'dept',
    'product_group',
    'segment',
    'class',
  ],
};

function findBestHeader(
  headers: string[],
  profiles: ColumnProfile[],
  field: CanonicalField,
  used: Set<string>,
): { header: string | null; score: number } {
  const aliases = FIELD_ALIASES[field];
  let best: { header: string | null; score: number } = { header: null, score: 0 };

  for (const h of headers) {
    if (used.has(h)) continue;
    const prof = profiles.find((p) => p.header === h);
    const norm = normalizeHeader(h);
    let score = 0;

    for (let i = 0; i < aliases.length; i += 1) {
      const a = normalizeHeader(aliases[i]);
      if (norm === a) {
        score = Math.max(score, 100 - Math.min(i, 25));
      } else if (a.length >= 4 && (norm.startsWith(`${a}_`) || norm.endsWith(`_${a}`))) {
        score = Math.max(score, 74 - Math.min(i, 20));
      } else if (a.length >= 4 && norm.includes(a)) {
        score = Math.max(score, 62 - Math.min(i, 20));
      }
    }

    // Sample-value boosts & penalties
    if (prof) {
      if (field === 'date' && prof.dateRatio >= 0.7) score += 25;
      if (field === 'date' && prof.dateRatio < 0.25 && prof.nonEmptyCount > 0) score -= 50;

      const numericFields: CanonicalField[] = [
        'quantity',
        'unitPrice',
        'totalAmount',
        'costPrice',
        'expenseAmount',
        'availableStock',
        'minimumStockLevel',
        'reorderQuantity',
      ];
      if (numericFields.includes(field) && prof.numericRatio < 0.4 && prof.nonEmptyCount > 0) {
        score -= 45;
      }
      if (
        ['productName', 'customerName', 'expenseCategory', 'expenseDescription', 'paymentMethod', 'storeName'].includes(
          field,
        ) &&
        prof.numericRatio > 0.85 &&
        prof.nonEmptyCount > 0
      ) {
        score -= 45;
      }

      if (field === 'paymentMethod') {
        const paySample = prof.sampleValues.join(' ').toLowerCase();
        if (/(upi|cash|card|bank|neft|rtgs|imps|cheque|gpay|phonepe|paytm)/.test(paySample)) {
          score += 25;
        }
      }

      if (field === 'rowType') {
        const typeSample = prof.sampleValues.join(' ').toLowerCase();
        if (/(sale|sales|income|expense|cost|credit|debit|\bcr\b|\bdr\b)/.test(typeSample)) {
          score += 30;
        } else if (prof.nonEmptyCount > 0) {
          score -= 60;
        }
      }
    }

    if (score > best.score) {
      best = { header: h, score };
    }
  }

  return best;
}

export function buildHeuristicColumnAnalysis(headers: string[], rows: Record<string, string>[]): {
  columnProfiles: ColumnProfile[];
  columnMapping: ColumnMapping;
  datasetType: UniversalDatasetType;
  confidence: 'high' | 'medium' | 'low';
  uncertainFields: CanonicalField[];
  summaryNote: string;
} {
  const profiles = profileCsvColumns(headers, rows);
  const used = new Set<string>();
  const mapping: ColumnMapping = {};
  const uncertain: CanonicalField[] = [];

  // Detect whether this looks strongly like an expense sheet BEFORE grabbing generic "amount"/"particulars"
  // IMPORTANT: Never treat "payment_mode" / "payment_method" as expense-only — Sales CSVs commonly include payment mode!
  const normHeadersJoined = headers.map(normalizeHeader).join(' ');
  const looksSalesHeavy =
    /\b(selling_price|sales_value|sales_amount|sale_amount|total_sales|qty|quantity|units_sold|units|unit|revenue|customer|buyer|rate|invoice|invoice_no|bill_no|order_id|order|product|product_name|item_name|item|items|sku|sale_date|order_date|sales|sale)\b/.test(
      normHeadersJoined,
    );
  const looksExpenseHeavy =
    /\b(expense|expenses|expense_cat|expense_type|expense_head|expenditure|amount_paid|opex|spend|spent|outflow|debit|narration|bill_paid|voucher)\b/.test(
      normHeadersJoined,
    ) ||
    (!looksSalesHeavy &&
      profiles.some((p) => {
        const sample = p.sampleValues.join(' ').toLowerCase();
        return /\b(rent|electricity|salary|salaries|payroll|maintenance|utility|utilities|internet bill|eb bill)\b/.test(sample);
      }));
  const looksInventoryHeavy = /\b(available_stock|minimum_stock|min_stock|reorder_level|reorder_qty|closing_stock|on_hand)\b/.test(
    normHeadersJoined,
  );
  const looksCostSheet = /\b(cost_price|estimated_expense|production_cost|making_cost|purchase_price|unit_cost|cogs)\b/.test(
    normHeadersJoined,
  );

  // Order matters so specialized columns claim headers before generic ones
  const detectionOrder: CanonicalField[] = looksExpenseHeavy && !looksSalesHeavy
    ? [
        'date',
        'rowType',
        'paymentStatus',
        'storeName',
        'expenseCategory',
        'paymentMethod',
        'expenseAmount',
        'totalAmount',
        'expenseDescription',
        'productName',
        'costPrice',
        'quantity',
        'unitPrice',
        'customerName',
        'availableStock',
        'minimumStockLevel',
        'reorderQuantity',
        'category',
      ]
    : [
        'date',
        'rowType',
        'paymentStatus',
        'storeName',
        'paymentMethod',
        'customerName',
        'availableStock',
        'minimumStockLevel',
        'reorderQuantity',
        'expenseCategory',
        'expenseAmount',
        'expenseDescription',
        'quantity',
        'costPrice',
        'unitPrice',
        'totalAmount',
        'productName',
        'category',
      ];

  for (const field of detectionOrder) {
    const match = findBestHeader(headers, profiles, field, used);
    if (match.header && match.score >= 52) {
      mapping[field] = match.header;
      used.add(match.header);
      if (match.score < 70) {
        uncertain.push(field);
      }
    }
  }

  // Fallback: detect date column purely by sample values if header is unfamiliar
  if (!mapping.date) {
    const dateCandidate = profiles.find((p) => !used.has(p.header) && p.dateRatio >= 0.75);
    if (dateCandidate) {
      mapping.date = dateCandidate.header;
      used.add(dateCandidate.header);
      uncertain.push('date');
    }
  }

  // Re-interpret generic headers cleanly for pure expense vs pure sales vs pure cost sheets
  if (looksExpenseHeavy && !looksSalesHeavy) {
    if (!mapping.expenseAmount && mapping.totalAmount) {
      mapping.expenseAmount = mapping.totalAmount;
      delete mapping.totalAmount;
    }
    if (!mapping.expenseDescription && mapping.productName) {
      mapping.expenseDescription = mapping.productName;
      delete mapping.productName;
    }
    if (!mapping.expenseCategory && mapping.category) {
      mapping.expenseCategory = mapping.category;
      delete mapping.category;
    }
    if (!mapping.expenseAmount && mapping.costPrice && !mapping.unitPrice) {
      mapping.expenseAmount = mapping.costPrice;
      delete mapping.costPrice;
    }
  }

  // Handle "category" appearing as expense category when expense amount is present
  if (!mapping.expenseCategory && mapping.category && (mapping.expenseAmount || looksExpenseHeavy)) {
    mapping.expenseCategory = mapping.category;
    delete mapping.category;
  }

  // If "productName" wasn't found yet but there's an unused text column like "Particulars" / "Description"
  if (!mapping.productName && mapping.expenseDescription && (mapping.quantity || mapping.unitPrice)) {
    mapping.productName = mapping.expenseDescription;
    delete mapping.expenseDescription;
    uncertain.push('productName');
  }

  // Release generic "expenseDescription" (e.g. "Notes"/"Remarks") on pure sales sheets so it surfaces as unmapped
  if (looksSalesHeavy && !mapping.expenseAmount && !mapping.expenseCategory && !mapping.rowType && mapping.expenseDescription) {
    delete mapping.expenseDescription;
  }

  const hasSalesSignals = Boolean(
    (mapping.productName && (mapping.quantity || mapping.unitPrice || mapping.totalAmount) && mapping.date) ||
      (!looksExpenseHeavy && mapping.date && mapping.totalAmount && !mapping.expenseAmount),
  );
  const hasProductCostSignals = Boolean(
    mapping.productName && mapping.unitPrice && mapping.costPrice,
  );
  const hasRowTypeExpenses = Boolean(
    mapping.rowType &&
      rows.some((r) => /(expense|exp\b|cost|outflow|debit|\bdr\b|paid|spend|bill|purchase)/i.test(r[mapping.rowType!] ?? '')),
  );
  const hasExpenseSignals = Boolean(
    (mapping.expenseAmount && mapping.date) ||
      hasRowTypeExpenses ||
      (!looksSalesHeavy && looksExpenseHeavy && (mapping.expenseCategory || mapping.expenseDescription) && (mapping.expenseAmount || mapping.totalAmount)),
  );
  const hasInventorySignals = Boolean(mapping.productName && mapping.availableStock);

  let datasetType: UniversalDatasetType = 'unknown';
  let confidence: 'high' | 'medium' | 'low' = 'medium';

  const signalCount =
    Number(hasSalesSignals) +
    Number(hasExpenseSignals) +
    Number(hasInventorySignals);

  if (hasSalesSignals && hasExpenseSignals) {
    datasetType = 'mixed';
  } else if (hasSalesSignals && hasProductCostSignals) {
    datasetType = 'mixed';
  } else if (hasSalesSignals && hasInventorySignals) {
    datasetType = 'mixed';
  } else if (hasExpenseSignals && !looksSalesHeavy) {
    datasetType = 'expenses';
  } else if (hasInventorySignals && !hasSalesSignals) {
    datasetType = 'inventory';
  } else if (hasProductCostSignals && !mapping.date && !mapping.quantity) {
    datasetType = 'product_costs';
  } else if (hasSalesSignals) {
    datasetType = 'sales';
  } else if (hasProductCostSignals || looksCostSheet) {
    datasetType = 'product_costs';
  } else if (hasExpenseSignals) {
    datasetType = 'expenses';
  } else if (signalCount === 0) {
    datasetType = 'unknown';
  }

  if (datasetType === 'unknown' || uncertain.length >= 2) {
    confidence = datasetType === 'unknown' ? 'low' : 'medium';
  } else if (uncertain.length === 1) {
    confidence = 'medium';
  } else {
    confidence = 'high';
  }

  const labelMap: Record<UniversalDatasetType, string> = {
    sales: 'Sales Transactions CSV',
    expenses: 'Business Expenses CSV',
    product_costs: 'Product Price & Cost CSV',
    inventory: 'Inventory Stock CSV',
    mixed: 'Mixed Business Data CSV',
    unknown: 'Unfamiliar CSV Format (confirm column mapping)',
  };

  return {
    columnProfiles: profiles,
    columnMapping: mapping,
    datasetType,
    confidence,
    uncertainFields: Array.from(new Set(uncertain)),
    summaryNote: `Detected as ${labelMap[datasetType]} across ${headers.length} column(s) and ${rows.length} row(s).`,
  };
}

export function extractDataWithMapping(params: {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  columnProfiles: ColumnProfile[];
  datasetType: UniversalDatasetType;
  columnMapping: ColumnMapping;
  confidence: 'high' | 'medium' | 'low';
  mappingSource: 'ai' | 'heuristic' | 'manual_override';
  aiNote?: string;
  summaryNote: string;
  uncertainFields: CanonicalField[];
  businessId: string;
  defaultStoreName: string;
  existingSalesDedupeKeys?: string[];
  existingExpenseDedupeKeys?: string[];
  existingProductKeys?: string[];
  parseWarnings?: string[];
}): UniversalCsvAnalysisResult {
  const {
    fileName,
    headers,
    rows,
    columnProfiles,
    datasetType,
    columnMapping,
    confidence,
    mappingSource,
    aiNote,
    summaryNote,
    uncertainFields,
    businessId,
    defaultStoreName,
    existingSalesDedupeKeys = [],
    existingExpenseDedupeKeys = [],
    existingProductKeys = [],
    parseWarnings = [],
  } = params;

  const pick = (row: Record<string, string>, field: CanonicalField): string => {
    const col = columnMapping[field];
    if (!col) return '';
    return String(row[col] ?? '').trim();
  };

  const salesRows: ParsedSalesRow[] = [];
  const expenseRows: ParsedExpenseRow[] = [];
  const productCostRows: ParsedProductCostRow[] = [];
  const inventoryRows: ParsedInventoryRow[] = [];
  const invalidRows: CsvRowError[] = [];
  const duplicateRows: CsvRowError[] = [];
  const warnings: string[] = [...parseWarnings];
  const missingInfo: string[] = [];
  let skippedUnpaidCount = 0;

  const existingSalesSet = new Set(existingSalesDedupeKeys);
  const seenSalesInFile = new Set<string>();
  const existingExpSet = new Set(existingExpenseDedupeKeys);
  const seenExpInFile = new Set<string>();
  const catalogSet = new Set(existingProductKeys.map(normalizeProductKey));
  const seenProductCosts = new Map<string, ParsedProductCostRow>();
  const seenInventory = new Set<string>();

  const hasDateCol = Boolean(columnMapping.date);
  const hasProductCol = Boolean(columnMapping.productName);
  const hasQtyCol = Boolean(columnMapping.quantity);
  const hasPriceCol = Boolean(columnMapping.unitPrice);
  const hasTotalCol = Boolean(columnMapping.totalAmount);
  const hasCostCol = Boolean(columnMapping.costPrice);
  const hasExpAmountCol = Boolean(columnMapping.expenseAmount);
  const hasExpCatCol = Boolean(columnMapping.expenseCategory);
  const hasExpDescCol = Boolean(columnMapping.expenseDescription);
  const hasStockCol = Boolean(columnMapping.availableStock);
  const hasRowTypeCol = Boolean(columnMapping.rowType);
  const hasPaymentStatusCol = Boolean(columnMapping.paymentStatus);

  const treatAsPureExpense = datasetType === 'expenses' && !hasRowTypeCol;
  const treatAsPureCost = datasetType === 'product_costs';
  const treatAsPureInventory = datasetType === 'inventory';
  const todayIso = new Date().toISOString().slice(0, 10);

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const rawRowType = hasRowTypeCol ? pick(raw, 'rowType').toLowerCase() : '';
    const isRowMarkedExpense =
      hasRowTypeCol && /(expense|exp\b|cost|outflow|debit|\bdr\b|paid|spend|bill|purchase)/.test(rawRowType);
    const isRowMarkedSale =
      hasRowTypeCol && /(sale|sales|income|revenue|inflow|credit|\bcr\b|receipt)/.test(rawRowType);
    const rawPayStatus = hasPaymentStatusCol ? pick(raw, 'paymentStatus').toLowerCase() : '';
    const isUnpaidOrCancelled =
      hasPaymentStatusCol &&
      /\b(unpaid|pending|cancelled|canceled|void|draft|failed|overdue|rejected|due|not paid)\b/.test(rawPayStatus);

    const rawDate = hasDateCol ? pick(raw, 'date') : '';
    const parsedDate = rawDate ? normalizeDateString(rawDate) : null;
    const storeName = pick(raw, 'storeName') || defaultStoreName;
    const productName = hasProductCol ? pick(raw, 'productName') : '';
    const rawQty = hasQtyCol ? pick(raw, 'quantity') : '';
    const rawPrice = hasPriceCol ? pick(raw, 'unitPrice') : '';
    const rawTotal = hasTotalCol ? pick(raw, 'totalAmount') : '';
    const rawCost = hasCostCol ? pick(raw, 'costPrice') : '';
    const rawExpAmt = hasExpAmountCol ? pick(raw, 'expenseAmount') : '';
    const rawExpCat = hasExpCatCol ? pick(raw, 'expenseCategory') : '';
    const rawExpDesc = hasExpDescCol ? pick(raw, 'expenseDescription') : '';
    const paymentMethod = pick(raw, 'paymentMethod').slice(0, 60);
    const customerName = pick(raw, 'customerName').slice(0, 120);
    const rawStock = hasStockCol ? pick(raw, 'availableStock') : '';
    const rawMinStock = pick(raw, 'minimumStockLevel');
    const rawReorder = pick(raw, 'reorderQuantity');
    const prodCategory = pick(raw, 'category').slice(0, 80) || 'General';

    let extractedAnything = false;

    // 1. EXPENSE EXTRACTION (pure expense sheet, mixed row with expenseAmount, or rowType=expense)
    const shouldExtractExpense =
      treatAsPureExpense ||
      isRowMarkedExpense ||
      (hasExpAmountCol && parseInrNumber(rawExpAmt) !== null && (parseInrNumber(rawExpAmt) ?? 0) > 0);

    if (shouldExtractExpense) {
      const amtStr = rawExpAmt || (treatAsPureExpense || isRowMarkedExpense ? rawTotal : '');
      const amount = parseInrNumber(amtStr);
      const expenseDate = parsedDate || (rawDate ? null : todayIso);
      const catSource = rawExpCat || (isRowMarkedExpense ? productName : '') || 'Other Expenses';
      const expenseCategory = normalizeExpenseCategory(catSource) || 'Other Expenses';
      const description = (rawExpDesc || (rawExpCat && productName ? productName : '') || '').slice(0, 500);

      if (!expenseDate) {
        invalidRows.push({
          rowNumber,
          message: `Invalid expense date "${rawDate}".`,
          raw,
        });
      } else if (amount === null || amount <= 0) {
        if (treatAsPureExpense || isRowMarkedExpense) {
          invalidRows.push({
            rowNumber,
            message: amtStr ? `Invalid expense amount "${amtStr}".` : 'Expense amount is empty.',
            raw,
          });
        }
      } else {
        const dedupeKey = buildExpenseDedupeKey({
          businessId,
          date: expenseDate,
          expenseCategory,
          amount,
          description,
        });
        if (seenExpInFile.has(dedupeKey)) {
          duplicateRows.push({
            rowNumber,
            message: `Duplicate expense in CSV: ${expenseDate} · ${expenseCategory} (₹${amount}).`,
            raw,
          });
        } else if (existingExpSet.has(dedupeKey)) {
          duplicateRows.push({
            rowNumber,
            message: `Already saved expense: ${expenseDate} · ${expenseCategory} (₹${amount}).`,
            raw,
          });
        } else {
          seenExpInFile.add(dedupeKey);
          expenseRows.push({
            rowNumber,
            date: expenseDate,
            expenseCategory,
            description,
            amount: Number(amount.toFixed(2)),
            ...(paymentMethod ? { paymentMethod } : {}),
            dedupeKey,
          });
          extractedAnything = true;
        }
      }

      if (treatAsPureExpense || (isRowMarkedExpense && !isRowMarkedSale)) {
        return;
      }
    }

    // 2. PRODUCT COST EXTRACTION (if productName + costPrice present)
    if (productName && hasCostCol && rawCost) {
      const costNum = parseInrNumber(rawCost);
      const priceNum =
        parseInrNumber(rawPrice) ??
        (parseInrNumber(rawTotal) !== null && (parseInrNumber(rawQty) ?? 0) > 0
          ? Number(((parseInrNumber(rawTotal) as number) / (parseInrNumber(rawQty) as number)).toFixed(2))
          : null);

      if (costNum !== null && costNum >= 0 && priceNum !== null && priceNum > 0) {
        const pKey = normalizeProductKey(productName);
        const profitINR = Number((priceNum - costNum).toFixed(2));
        const profitMarginPct = Number(((profitINR / priceNum) * 100).toFixed(2));
        if (!seenProductCosts.has(pKey)) {
          seenProductCosts.set(pKey, {
            rowNumber,
            storeName: storeName.slice(0, 140),
            productName: productName.slice(0, 140),
            sellingPriceINR: Number(priceNum.toFixed(2)),
            estimatedExpenseINR: Number(costNum.toFixed(2)),
            profitINR,
            profitMarginPct,
            existsInCatalog: catalogSet.has(pKey),
          });
          extractedAnything = true;
        } else if (treatAsPureCost) {
          duplicateRows.push({
            rowNumber,
            message: `Duplicate product "${productName}" in CSV (kept first row).`,
            raw,
          });
        }
      } else if (treatAsPureCost) {
        invalidRows.push({
          rowNumber,
          message: `Invalid price or cost for "${productName}".`,
          raw,
        });
      }
    }

    // 3. INVENTORY EXTRACTION
    if (productName && hasStockCol && rawStock) {
      const stockNum = parseInrNumber(rawStock);
      if (stockNum !== null && stockNum >= 0) {
        const pKey = normalizeProductKey(productName);
        if (!seenInventory.has(pKey)) {
          seenInventory.add(pKey);
          const minStock = parseInrNumber(rawMinStock);
          const reorder = parseInrNumber(rawReorder);
          inventoryRows.push({
            rowNumber,
            productName: productName.slice(0, 140),
            availableStock: Number(stockNum.toFixed(2)),
            minimumStockLevel: minStock !== null && minStock >= 0 ? Number(minStock.toFixed(2)) : 5,
            reorderQuantity: reorder !== null && reorder >= 0 ? Number(reorder.toFixed(2)) : 15,
            productCategory: prodCategory,
          });
          extractedAnything = true;
        }
      } else if (treatAsPureInventory) {
        invalidRows.push({
          rowNumber,
          message: `Invalid stock quantity "${rawStock}" for "${productName}".`,
          raw,
        });
      }
    }

    if (treatAsPureCost || treatAsPureInventory) {
      if (!extractedAnything && !productName) {
        invalidRows.push({ rowNumber, message: 'Product name is empty.', raw });
      }
      return;
    }

    // 4. SALES EXTRACTION (never treat pure expense amount column as revenue!)
    const shouldExtractSale =
      datasetType === 'sales' ||
      datasetType === 'mixed' ||
      isRowMarkedSale ||
      (hasProductCol && hasDateCol && (hasQtyCol || hasPriceCol || hasTotalCol));

    const effectiveProductName =
      productName ||
      ((datasetType === 'sales' || isRowMarkedSale) && (rawTotal || rawPrice)
        ? rawExpDesc || 'Daily Sales'
        : '');

    if (shouldExtractSale && effectiveProductName && (rawTotal || rawPrice)) {
      if (isUnpaidOrCancelled) {
        skippedUnpaidCount += 1;
        return;
      }
      if (hasDateCol && !parsedDate) {
        invalidRows.push({
          rowNumber,
          message: rawDate ? `Invalid sales date "${rawDate}".` : 'Sales date is empty.',
          raw,
        });
        return;
      }
      const saleDate = parsedDate || todayIso;
      const qtyNum = rawQty ? parseInrNumber(rawQty) : 1;
      if (qtyNum === null || qtyNum <= 0) {
        invalidRows.push({
          rowNumber,
          message: `Invalid quantity "${rawQty}" for "${productName}".`,
          raw,
        });
        return;
      }

      let sellingPrice = rawPrice ? parseInrNumber(rawPrice) : null;
      let totalRevenue = rawTotal ? parseInrNumber(rawTotal) : null;
      let warning: string | undefined;

      if (sellingPrice === null && totalRevenue !== null && totalRevenue >= 0) {
        sellingPrice = Number((totalRevenue / qtyNum).toFixed(2));
      } else if (sellingPrice !== null && sellingPrice >= 0 && totalRevenue === null) {
        totalRevenue = Number((qtyNum * sellingPrice).toFixed(2));
      } else if (sellingPrice !== null && totalRevenue !== null) {
        const expected = Number((qtyNum * sellingPrice).toFixed(2));
        if (Math.abs(expected - totalRevenue) > 1) {
          warning = `Provided total ₹${totalRevenue} differs from Qty × Rate (₹${expected}); kept provided total.`;
        }
      }

      if (sellingPrice === null || sellingPrice < 0 || totalRevenue === null || totalRevenue <= 0) {
        invalidRows.push({
          rowNumber,
          message: `Invalid selling price or sales amount for "${effectiveProductName}".`,
          raw,
        });
        return;
      }

      const dedupeKey = buildSalesDedupeKey({
        businessId,
        date: saleDate,
        productName: effectiveProductName,
        quantitySold: qtyNum,
        sellingPrice,
        totalRevenue,
        customerName: customerName || undefined,
      });

      if (seenSalesInFile.has(dedupeKey)) {
        duplicateRows.push({
          rowNumber,
          message: `Duplicate sale in CSV: ${saleDate} · ${effectiveProductName} (${qtyNum} × ₹${sellingPrice}).`,
          raw,
        });
      } else if (existingSalesSet.has(dedupeKey)) {
        duplicateRows.push({
          rowNumber,
          message: `Already saved sale: ${saleDate} · ${effectiveProductName} (₹${totalRevenue}).`,
          raw,
        });
      } else {
        seenSalesInFile.add(dedupeKey);
        salesRows.push({
          rowNumber,
          date: saleDate,
          productName: effectiveProductName.slice(0, 140),
          quantitySold: Number(qtyNum.toFixed(2)),
          sellingPrice: Number(sellingPrice.toFixed(2)),
          totalRevenue: Number(totalRevenue.toFixed(2)),
          ...(customerName ? { customerName } : {}),
          dedupeKey,
          ...(warning ? { warning } : {}),
        });
        extractedAnything = true;
      }
    } else if (!extractedAnything && datasetType === 'unknown') {
      invalidRows.push({
        rowNumber,
        message: 'Could not map this row automatically. Confirm column mappings above.',
        raw,
      });
    }
  });

  productCostRows.push(...Array.from(seenProductCosts.values()));

  if (skippedUnpaidCount > 0) {
    warnings.push(
      `Skipped ${skippedUnpaidCount} unpaid/pending/cancelled invoice row(s) so they are not counted as received revenue.`,
    );
  }

  const mappedHeadersSet = new Set(Object.values(columnMapping).filter(Boolean) as string[]);
  const unmappedHeaders = headers.filter((h) => !mappedHeadersSet.has(h));
  const importantUnmapped = columnProfiles.filter(
    (p) => unmappedHeaders.includes(p.header) && (p.numericRatio >= 0.7 || p.dateRatio >= 0.7),
  );
  if (importantUnmapped.length > 0) {
    warnings.push(
      `Unmapped numeric/date column(s) detected: ${importantUnmapped.map((p) => p.header).join(', ')}. Review column mapping if these contain important values.`,
    );
  }

  // Accurate missing information report
  if (salesRows.length > 0 && expenseRows.length === 0) {
    missingInfo.push('Upload your expense data to calculate net profit and compare sales with expenses.');
  }
  if (salesRows.length > 0 && productCostRows.length === 0) {
    missingInfo.push('No product cost column detected — COGS uses saved catalog Cost Prices (you can edit missing costs inline in Products).');
  }
  if ((salesRows.length > 0 || expenseRows.length > 0) && !hasDateCol) {
    warnings.push('Date column not found; assigned today\'s date to imported rows. Verify mapping if your file contains dates.');
  }
  if (salesRows.length > 0 && !hasQtyCol) {
    warnings.push('Quantity column not found; assumed Qty = 1 per sales row.');
  }
  if (salesRows.length > 0 && !hasProductCol) {
    warnings.push('Product Name column not found; grouped rows under "Daily Sales".');
  }
  if (salesRows.length === 0 && productCostRows.length > 0) {
    missingInfo.push('Product price & cost sheet loaded without dated sales transactions. Upload a sales CSV to view revenue trends and net profit.');
  }
  if (expenseRows.length > 0 && salesRows.length === 0) {
    missingInfo.push('Expense records saved! Revenue and profit remain unavailable until you upload sales data.');
  }
  if (salesRows.length === 0 && expenseRows.length === 0 && productCostRows.length === 0 && inventoryRows.length === 0) {
    missingInfo.push('No importable records matched the current column mapping. Please adjust the column mapping below.');
  }

  const totalValid = salesRows.length + expenseRows.length + productCostRows.length + inventoryRows.length;
  const needsMappingConfirmation =
    confidence !== 'high' ||
    uncertainFields.length > 0 ||
    totalValid === 0 ||
    datasetType === 'unknown';

  return {
    fileName,
    headers,
    totalRows: rows.length,
    sampleRows: rows.slice(0, 6),
    columnProfiles,
    datasetType,
    confidence,
    mappingSource,
    aiNote,
    summaryNote,
    columnMapping,
    uncertainFields,
    missingInfo,
    needsMappingConfirmation,
    extracted: {
      salesRows,
      expenseRows,
      productCostRows,
      inventoryRows,
    },
    invalidRows,
    duplicateRows,
    skippedUnpaidCount,
    unmappedHeaders,
    warnings,
  };
}
