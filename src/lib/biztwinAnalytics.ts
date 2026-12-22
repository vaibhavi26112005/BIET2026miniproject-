import {
  computeProductCostAnalysis,
  isCogsExpenseCategory,
  normalizeProductKey,
  type ProductCostAnalysisSummary,
} from './biztwinCsv.ts';

export interface AnalyticsProductInput {
  id: string;
  businessId: string;
  businessName: string;
  name: string;
  category: string;
  price: number;
  costPrice?: number;
  stockQuantity: number;
  availability: string;
}

export interface AnalyticsSalesInput {
  id?: string;
  productName: string;
  quantitySold: number;
  sellingPrice: number;
  date: string;
  totalRevenue: number;
  customerName?: string;
  source?: string;
  isSample?: boolean;
}

export interface AnalyticsExpenseInput {
  id?: string;
  expenseCategory: string;
  amount: number;
  date: string;
  description?: string;
  paymentMethod?: string;
  source?: string;
  isSample?: boolean;
}

export interface AnalyticsInventoryInput {
  id?: string;
  productName: string;
  availableStock: number;
  minimumStockLevel: number;
  reorderQuantity: number;
  productCategory: string;
  isSample?: boolean;
}

export interface ProductProfitabilityRow {
  productName: string;
  unitsSold: number;
  revenue: number;
  transactions: number;
  unitSellingPrice: number;
  unitCostPrice: number | null;
  unitProfit: number | null;
  hasCostPrice: boolean;
  totalProductCost: number;
  grossProfit: number;
  profitMarginPct: number;
  grossProfitNullable: number | null;
  profitMarginPctNullable: number | null;
}

export type MetricStatus = 'actual' | 'estimated' | 'unavailable';
export type CogsSource = 'product_cost' | 'expense_cogs' | 'none';
export type DataScenario = 'empty' | 'sales_only' | 'expenses_only' | 'product_costs_only' | 'combined';
export type ChartGrouping = 'daily' | 'weekly' | 'monthly';

export interface ComparisonSeriesPoint {
  label: string;
  revenue: number;
  expenses: number;
  cogs: number;
  operatingExpenses: number;
  grossProfit: number | null;
  netProfit: number | null;
  hasSales: boolean;
  hasExpenses: boolean;
}

export interface UnifiedProductPerformanceRow {
  productId: string | null;
  productName: string;
  sellingPrice: number;
  costPrice: number | null;
  hasCostPrice: boolean;
  quantitySold: number;
  totalRevenue: number;
  totalProductCost: number | null;
  profitPerUnit: number | null;
  totalProfit: number | null;
  profitMarginPct: number | null;
  status: 'actual' | 'missing_cost' | 'catalog_only' | 'loss' | 'low_margin';
}

export interface ComprehensiveBusinessAnalytics {
  dataScenario: DataScenario;
  recommendedGrouping: ChartGrouping;
  dataReadiness: {
    hasSales: boolean;
    hasExpenses: boolean;
    hasOperatingExpenses: boolean;
    hasCogsExpenses: boolean;
    hasProductCosts: boolean;
    hasCatalog: boolean;
    hasInventory: boolean;
    message: string;
  };
  financialOverview: {
    totalRevenue: number;
    revenueStatus: MetricStatus;
    totalProductCost: number;
    cogsExpenseTotal: number;
    effectiveCOGS: number;
    cogsSource: CogsSource;
    doubleCountPrevented: boolean;
    totalOperatingExpenses: number;
    totalExpensesCombined: number;
    expensesStatus: MetricStatus;
    grossProfit: number;
    grossProfitStatus: MetricStatus;
    netProfit: number;
    netProfitStatus: MetricStatus;
    grossMarginPct: number;
    netProfitMarginPct: number;
    totalTransactions: number;
    totalUnitsSold: number;
    totalProducts: number;
    productsMissingCostCount: number;
    productsMissingCostNames: string[];
    rawMaterialsExpenseTotal: number;
    hasPotentialRawMaterialOverlap: boolean;
  };
  salesAnalytics: {
    dailySeries: { date: string; revenue: number; productCost: number; grossProfit: number | null; unitsSold: number; transactions: number }[];
    weeklySeries: { period: string; revenue: number; productCost: number; grossProfit: number | null; unitsSold: number; transactions: number }[];
    monthlySeries: { month: string; revenue: number; productCost: number; grossProfit: number | null; unitsSold: number; transactions: number }[];
    productSales: ProductProfitabilityRow[];
    bestSellingProduct: ProductProfitabilityRow | null;
    lowestSellingProduct: ProductProfitabilityRow | null;
    salesGrowthPct: number | null;
    currentMonthRevenue: number;
    previousMonthRevenue: number;
    avgDailySales: number;
    avgWeeklySales: number;
    avgMonthlySales: number;
  };
  expenseAnalytics: {
    totalOperatingExpenses: number;
    totalRecordedExpenses: number;
    cogsExpenseTotal: number;
    categoryBreakdown: { category: string; amount: number; count: number; sharePct: number }[];
    dailyExpenseTrends: { date: string; expenses: number }[];
    weeklyExpenseTrends: { period: string; expenses: number }[];
    monthlyExpenseTrends: { month: string; expenses: number }[];
    highestExpenseCategory: { category: string; amount: number; count: number; sharePct: number } | null;
  };
  comparisonSeries: {
    daily: ComparisonSeriesPoint[];
    weekly: ComparisonSeriesPoint[];
    monthly: ComparisonSeriesPoint[];
  };
  profitAnalytics: {
    productProfitRows: ProductProfitabilityRow[];
    unifiedProductRows: UnifiedProductPerformanceRow[];
    monthlyProfitTrends: {
      month: string;
      revenue: number;
      productCost: number;
      grossProfit: number;
      operatingExpenses: number;
      netProfit: number;
      grossProfitNullable: number | null;
      netProfitNullable: number | null;
      totalExpenses: number;
      hasSales: boolean;
      hasExpenses: boolean;
      hasCostData: boolean;
      unitsSold: number;
      transactions: number;
    }[];
    highestProfitSoldProduct: ProductProfitabilityRow | null;
    lowestProfitSoldProduct: ProductProfitabilityRow | null;
  };
  productCostCatalog: ProductCostAnalysisSummary;
  insights: string[];
}

function normalizeDateKey(raw: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return s.slice(0, 10);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isWithinRange(dateStr: string, startDate?: string, endDate?: string): boolean {
  const normalized = normalizeDateKey(dateStr);
  if (!normalized) return false;
  if (startDate && normalized < startDate) return false;
  if (endDate && normalized > endDate) return false;
  return true;
}

function fmtINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function computeComprehensiveBusinessAnalytics(params: {
  products: AnalyticsProductInput[];
  salesRecords: AnalyticsSalesInput[];
  expenseRecords: AnalyticsExpenseInput[];
  inventoryRecords?: AnalyticsInventoryInput[];
  startDate?: string;
  endDate?: string;
}): ComprehensiveBusinessAnalytics {
  const {
    products,
    salesRecords,
    expenseRecords,
    inventoryRecords = [],
    startDate,
    endDate,
  } = params;

  const filteredSales = salesRecords.filter((s) => isWithinRange(s.date, startDate, endDate));
  const filteredExpenses = expenseRecords.filter((e) => isWithinRange(e.date, startDate, endDate));

  // Product cost lookup (single source of truth from Product catalog)
  const productByKey = new Map<string, AnalyticsProductInput>();
  for (const p of products) {
    productByKey.set(normalizeProductKey(p.name), p);
  }

  // Product cost catalog analysis (only products that have costPrice configured)
  const costedProducts = products.filter(
    (p) => typeof p.costPrice === 'number' && Number.isFinite(p.costPrice) && p.costPrice >= 0,
  );
  const productCostCatalog = computeProductCostAnalysis(
    costedProducts.map((p, idx) => ({
      rowNumber: idx + 1,
      storeName: p.businessName || 'Store',
      productName: p.name,
      sellingPriceINR: Number(p.price) || 0,
      estimatedExpenseINR: Number(p.costPrice) || 0,
      existsInCatalog: true,
    })),
  );

  // Sales aggregation (strictly avoid double-counting totalRevenue AND qty * price)
  let totalRevenue = 0;
  let totalProductCost = 0;
  let totalUnitsSold = 0;
  let anySoldProductHasCost = false;
  const missingCostNames = new Set<string>();

  const dailySalesMap = new Map<string, { date: string; revenue: number; productCost: number; unitsSold: number; transactions: number; hasCost: boolean }>();
  const weeklySalesMap = new Map<string, { period: string; revenue: number; productCost: number; unitsSold: number; transactions: number; hasCost: boolean }>();
  const monthlySalesMap = new Map<string, { month: string; revenue: number; productCost: number; unitsSold: number; transactions: number; hasCost: boolean }>();
  const productSaleAgg = new Map<
    string,
    {
      productName: string;
      unitsSold: number;
      revenue: number;
      totalProductCost: number;
      transactions: number;
      hasCostPrice: boolean;
      unitSellingPrice: number;
      unitCostPrice: number | null;
    }
  >();

  for (const s of filteredSales) {
    const qty = Number(s.quantitySold) || 0;
    const unitPrice = Number(s.sellingPrice) || 0;
    const explicitTotal = Number(s.totalRevenue);
    const rev = Number.isFinite(explicitTotal) && explicitTotal > 0 ? explicitTotal : qty * unitPrice;
    if (!Number.isFinite(rev) || rev <= 0) continue;

    const pKey = normalizeProductKey(s.productName);
    const matched = productByKey.get(pKey);
    const hasCost =
      matched !== undefined &&
      typeof matched.costPrice === 'number' &&
      Number.isFinite(matched.costPrice) &&
      matched.costPrice >= 0;
    const unitCost = hasCost ? Number(matched!.costPrice) : 0;
    const lineCost = hasCost ? qty * unitCost : 0;

    if (hasCost) {
      anySoldProductHasCost = true;
    } else {
      missingCostNames.add(s.productName.trim());
    }

    totalRevenue += rev;
    totalProductCost += lineCost;
    totalUnitsSold += qty;

    const dKey = normalizeDateKey(s.date);
    const wKey = getWeekKey(dKey);
    const mKey = dKey.slice(0, 7);

    const d = dailySalesMap.get(dKey) ?? { date: dKey, revenue: 0, productCost: 0, unitsSold: 0, transactions: 0, hasCost: false };
    d.revenue += rev;
    d.productCost += lineCost;
    d.unitsSold += qty;
    d.transactions += 1;
    if (hasCost) d.hasCost = true;
    dailySalesMap.set(dKey, d);

    const w = weeklySalesMap.get(wKey) ?? { period: wKey, revenue: 0, productCost: 0, unitsSold: 0, transactions: 0, hasCost: false };
    w.revenue += rev;
    w.productCost += lineCost;
    w.unitsSold += qty;
    w.transactions += 1;
    if (hasCost) w.hasCost = true;
    weeklySalesMap.set(wKey, w);

    const m = monthlySalesMap.get(mKey) ?? { month: mKey, revenue: 0, productCost: 0, unitsSold: 0, transactions: 0, hasCost: false };
    m.revenue += rev;
    m.productCost += lineCost;
    m.unitsSold += qty;
    m.transactions += 1;
    if (hasCost) m.hasCost = true;
    monthlySalesMap.set(mKey, m);

    const pAgg = productSaleAgg.get(pKey) ?? {
      productName: matched?.name || s.productName,
      unitsSold: 0,
      revenue: 0,
      totalProductCost: 0,
      transactions: 0,
      hasCostPrice: hasCost,
      unitSellingPrice: matched ? Number(matched.price) || unitPrice : unitPrice,
      unitCostPrice: hasCost ? unitCost : null,
    };
    pAgg.unitsSold += qty;
    pAgg.revenue += rev;
    pAgg.totalProductCost += lineCost;
    pAgg.transactions += 1;
    if (hasCost) {
      pAgg.hasCostPrice = true;
      pAgg.unitCostPrice = unitCost;
    }
    productSaleAgg.set(pKey, pAgg);
  }

  // Classify expense_records strictly into COGS expenses vs Other Operating Expenses
  let totalOperatingExpenses = 0;
  let cogsExpenseTotal = 0;
  let rawMaterialsExpenseTotal = 0;
  const expenseCategoryMap = new Map<string, { category: string; amount: number; count: number }>();
  const dailyExpenseMap = new Map<string, { opEx: number; cogsExp: number }>();
  const weeklyExpenseMap = new Map<string, { opEx: number; cogsExp: number }>();
  const monthlyExpenseMap = new Map<string, { opEx: number; cogsExp: number }>();

  for (const e of filteredExpenses) {
    const amt = Number(e.amount) || 0;
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const cat = (e.expenseCategory || 'Other Expenses').trim();
    const isCogsCat = isCogsExpenseCategory(cat);

    if (isCogsCat) {
      cogsExpenseTotal += amt;
    } else {
      totalOperatingExpenses += amt;
    }
    if (cat.toLowerCase().includes('raw material')) {
      rawMaterialsExpenseTotal += amt;
    }

    const c = expenseCategoryMap.get(cat) ?? { category: cat, amount: 0, count: 0 };
    c.amount += amt;
    c.count += 1;
    expenseCategoryMap.set(cat, c);

    const dKey = normalizeDateKey(e.date);
    const wKey = getWeekKey(dKey);
    const mKey = dKey.slice(0, 7);

    if (dKey) {
      const bucket = dailyExpenseMap.get(dKey) ?? { opEx: 0, cogsExp: 0 };
      if (isCogsCat) bucket.cogsExp += amt;
      else bucket.opEx += amt;
      dailyExpenseMap.set(dKey, bucket);
    }
    if (wKey) {
      const bucket = weeklyExpenseMap.get(wKey) ?? { opEx: 0, cogsExp: 0 };
      if (isCogsCat) bucket.cogsExp += amt;
      else bucket.opEx += amt;
      weeklyExpenseMap.set(wKey, bucket);
    }
    if (mKey) {
      const bucket = monthlyExpenseMap.get(mKey) ?? { opEx: 0, cogsExp: 0 };
      if (isCogsCat) bucket.cogsExp += amt;
      else bucket.opEx += amt;
      monthlyExpenseMap.set(mKey, bucket);
    }
  }

  // Prevent double-counting COGS when BOTH unit Cost Price AND explicit COGS expense rows exist
  let effectiveCOGS = 0;
  let cogsSource: CogsSource = 'none';
  let doubleCountPrevented = false;
  if (anySoldProductHasCost) {
    effectiveCOGS = totalProductCost;
    cogsSource = 'product_cost';
    if (cogsExpenseTotal > 0) {
      doubleCountPrevented = true;
    }
  } else if (cogsExpenseTotal > 0) {
    effectiveCOGS = cogsExpenseTotal;
    cogsSource = 'expense_cogs';
  }

  const hasSales = filteredSales.length > 0 && totalRevenue > 0;
  const hasOperatingExpenses = totalOperatingExpenses > 0;
  const hasCogsExpenses = cogsExpenseTotal > 0;
  const hasExpenses = filteredExpenses.length > 0 && (hasOperatingExpenses || hasCogsExpenses);
  const hasProductCosts = productCostCatalog.totalProducts > 0;
  const hasAnyCostData = anySoldProductHasCost || hasCogsExpenses;

  const grossProfit = hasSales && hasAnyCostData ? totalRevenue - effectiveCOGS : 0;
  const netProfit = hasSales && hasExpenses ? totalRevenue - effectiveCOGS - totalOperatingExpenses : 0;
  const grossMarginPct = hasSales && hasAnyCostData && totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(2)) : 0;
  const netProfitMarginPct = hasSales && hasExpenses && totalRevenue > 0 ? Number(((netProfit / totalRevenue) * 100).toFixed(2)) : 0;

  const totalRecordedExpenses = Number((totalOperatingExpenses + cogsExpenseTotal).toFixed(2));
  const totalExpensesCombined = Number((effectiveCOGS + totalOperatingExpenses).toFixed(2));

  // Data scenario classification
  let dataScenario: DataScenario = 'empty';
  if (hasSales && hasExpenses) dataScenario = 'combined';
  else if (hasSales) dataScenario = 'sales_only';
  else if (hasExpenses) dataScenario = 'expenses_only';
  else if (hasProductCosts) dataScenario = 'product_costs_only';

  // Metric statuses — never present fabricated ₹0 or 100% margins as actuals!
  const revenueStatus: MetricStatus = hasSales ? 'actual' : 'unavailable';
  const expensesStatus: MetricStatus = !hasExpenses && effectiveCOGS === 0
    ? 'unavailable'
    : cogsSource === 'product_cost' && missingCostNames.size > 0 && hasSales
      ? 'estimated'
      : 'actual';
  const grossProfitStatus: MetricStatus = !hasSales || !hasAnyCostData
    ? 'unavailable'
    : cogsSource === 'product_cost' && missingCostNames.size > 0
      ? 'estimated'
      : 'actual';
  const netProfitStatus: MetricStatus = !hasSales || !hasExpenses
    ? 'unavailable'
    : cogsSource === 'none' || (cogsSource === 'product_cost' && missingCostNames.size > 0)
      ? 'estimated'
      : 'actual';

  const productSales: ProductProfitabilityRow[] = Array.from(productSaleAgg.values())
    .map((p) => {
      const avgPrice = p.unitsSold > 0 ? p.revenue / p.unitsSold : p.unitSellingPrice;
      const gp = p.hasCostPrice ? p.revenue - p.totalProductCost : 0;
      const marginPct = p.hasCostPrice && p.revenue > 0 ? (gp / p.revenue) * 100 : 0;
      const unitProfit = p.hasCostPrice && p.unitCostPrice !== null ? p.unitSellingPrice - p.unitCostPrice : null;
      return {
        productName: p.productName,
        unitsSold: Number(p.unitsSold.toFixed(2)),
        revenue: Number(p.revenue.toFixed(2)),
        transactions: p.transactions,
        unitSellingPrice: Number(avgPrice.toFixed(2)),
        unitCostPrice: p.unitCostPrice !== null ? Number(p.unitCostPrice.toFixed(2)) : null,
        unitProfit: unitProfit !== null ? Number(unitProfit.toFixed(2)) : null,
        hasCostPrice: p.hasCostPrice,
        totalProductCost: Number(p.totalProductCost.toFixed(2)),
        grossProfit: Number(gp.toFixed(2)),
        profitMarginPct: Number(marginPct.toFixed(2)),
        grossProfitNullable: p.hasCostPrice ? Number(gp.toFixed(2)) : null,
        profitMarginPctNullable: p.hasCostPrice && p.revenue > 0 ? Number(marginPct.toFixed(2)) : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const bestSellingProduct = productSales[0] ?? null;
  const lowestSellingProduct = productSales.length > 0 ? productSales[productSales.length - 1] : null;

  const costedSoldProducts = productSales.filter((p) => p.hasCostPrice).sort((a, b) => b.grossProfit - a.grossProfit);
  const highestProfitSoldProduct = costedSoldProducts[0] ?? null;
  const lowestProfitSoldProduct = costedSoldProducts.length > 0 ? costedSoldProducts[costedSoldProducts.length - 1] : null;

  const categoryBreakdown = Array.from(expenseCategoryMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      category: c.category,
      amount: Number(c.amount.toFixed(2)),
      count: c.count,
      sharePct: totalRecordedExpenses > 0 ? Number(((c.amount / totalRecordedExpenses) * 100).toFixed(1)) : 0,
    }));

  const highestExpenseCategory = categoryBreakdown[0] ?? null;

  // Build aligned comparison series for Daily, Weekly, and Monthly
  // Uses global cogsSource consistently so sum of period COGS/Expenses/Profit reconciles with headline KPIs
  const buildComparison = (
    keys: string[],
    getSales: (k: string) => { revenue: number; productCost: number; hasCost: boolean } | undefined,
    getExp: (k: string) => { opEx: number; cogsExp: number } | undefined,
  ): ComparisonSeriesPoint[] =>
    keys.sort().map((key) => {
      const s = getSales(key);
      const e = getExp(key);
      const rev = s?.revenue ?? 0;
      const opEx = e?.opEx ?? 0;
      const cogsExp = e?.cogsExp ?? 0;
      const unitCogs = s?.productCost ?? 0;
      const periodHasSales = rev > 0;
      const periodHasExp = opEx > 0 || cogsExp > 0;
      const periodCogs =
        cogsSource === 'product_cost'
          ? unitCogs
          : cogsSource === 'expense_cogs'
            ? cogsExp
            : 0;
      const periodTotalExp = Number((periodCogs + opEx).toFixed(2));
      const periodHasCost =
        cogsSource === 'product_cost'
          ? Boolean(s?.hasCost)
          : cogsSource === 'expense_cogs'
            ? cogsExp > 0
            : false;
      const periodGp = periodHasSales && periodHasCost ? Number((rev - periodCogs).toFixed(2)) : null;
      const periodNp = periodHasSales && hasExpenses
        ? Number((rev - periodCogs - opEx).toFixed(2))
        : null;
      return {
        label: key,
        revenue: Number(rev.toFixed(2)),
        expenses: periodTotalExp,
        cogs: Number(periodCogs.toFixed(2)),
        operatingExpenses: Number(opEx.toFixed(2)),
        grossProfit: periodGp,
        netProfit: periodNp,
        hasSales: periodHasSales,
        hasExpenses: periodHasExp,
      };
    });

  const allDates = Array.from(new Set([...dailySalesMap.keys(), ...dailyExpenseMap.keys()])).sort();
  const allWeeks = Array.from(new Set([...weeklySalesMap.keys(), ...weeklyExpenseMap.keys()])).sort();
  const allMonths = Array.from(new Set([...monthlySalesMap.keys(), ...monthlyExpenseMap.keys()])).sort();

  const dailyComparison = buildComparison(allDates, (k) => dailySalesMap.get(k), (k) => dailyExpenseMap.get(k));
  const weeklyComparison = buildComparison(allWeeks, (k) => weeklySalesMap.get(k), (k) => weeklyExpenseMap.get(k));
  const monthlyComparison = buildComparison(allMonths, (k) => monthlySalesMap.get(k), (k) => monthlyExpenseMap.get(k));

  // Automatically pick best chart grouping from span of uploaded dates
  let recommendedGrouping: ChartGrouping = 'monthly';
  if (allDates.length > 0) {
    const firstMs = new Date(`${allDates[0]}T00:00:00Z`).getTime();
    const lastMs = new Date(`${allDates[allDates.length - 1]}T00:00:00Z`).getTime();
    const spanDays = Number.isFinite(firstMs) && Number.isFinite(lastMs) ? Math.round((lastMs - firstMs) / 86400000) : 0;
    if (allMonths.length <= 1 || spanDays <= 35) {
      recommendedGrouping = 'daily';
    } else if (spanDays <= 105 && allMonths.length <= 3) {
      recommendedGrouping = 'weekly';
    } else {
      recommendedGrouping = 'monthly';
    }
  }

  const monthlyProfitTrends = allMonths.map((month) => {
    const s = monthlySalesMap.get(month) ?? { revenue: 0, productCost: 0, unitsSold: 0, transactions: 0, hasCost: false };
    const exp = monthlyExpenseMap.get(month) ?? { opEx: 0, cogsExp: 0 };
    const periodHasSales = s.revenue > 0;
    const periodHasExpenses = exp.opEx > 0 || exp.cogsExp > 0;
    const periodCogs =
      cogsSource === 'product_cost'
        ? s.productCost
        : cogsSource === 'expense_cogs'
          ? exp.cogsExp
          : 0;
    const periodHasCostData =
      cogsSource === 'product_cost'
        ? s.hasCost
        : cogsSource === 'expense_cogs'
          ? exp.cogsExp > 0
          : false;
    const gp = periodHasSales && periodHasCostData ? s.revenue - periodCogs : 0;
    const np = periodHasSales && hasExpenses ? s.revenue - periodCogs - exp.opEx : 0;
    return {
      month,
      revenue: Number(s.revenue.toFixed(2)),
      productCost: Number(periodCogs.toFixed(2)),
      grossProfit: Number(gp.toFixed(2)),
      operatingExpenses: Number(exp.opEx.toFixed(2)),
      netProfit: Number(np.toFixed(2)),
      grossProfitNullable: periodHasSales && periodHasCostData ? Number(gp.toFixed(2)) : null,
      netProfitNullable: periodHasSales && hasExpenses ? Number(np.toFixed(2)) : null,
      totalExpenses: Number((periodCogs + exp.opEx).toFixed(2)),
      hasSales: periodHasSales,
      hasExpenses: periodHasExpenses,
      hasCostData: periodHasCostData,
      unitsSold: Number(s.unitsSold.toFixed(2)),
      transactions: s.transactions,
    };
  });

  const dailyExpenseTrends = allDates
    .filter((d) => dailyExpenseMap.has(d))
    .map((date) => {
      const b = dailyExpenseMap.get(date)!;
      return { date, expenses: Number((b.opEx + b.cogsExp).toFixed(2)) };
    });

  const weeklyExpenseTrends = allWeeks
    .filter((w) => weeklyExpenseMap.has(w))
    .map((period) => {
      const b = weeklyExpenseMap.get(period)!;
      return { period, expenses: Number((b.opEx + b.cogsExp).toFixed(2)) };
    });

  const monthlyExpenseTrends = allMonths
    .filter((m) => monthlyExpenseMap.has(m))
    .map((month) => {
      const b = monthlyExpenseMap.get(month)!;
      return { month, expenses: Number((b.opEx + b.cogsExp).toFixed(2)) };
    });

  const dailySeries = Array.from(dailySalesMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      revenue: Number(d.revenue.toFixed(2)),
      productCost: Number(d.productCost.toFixed(2)),
      grossProfit: d.hasCost ? Number((d.revenue - d.productCost).toFixed(2)) : null,
      unitsSold: Number(d.unitsSold.toFixed(2)),
      transactions: d.transactions,
    }));

  const weeklySeries = Array.from(weeklySalesMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((w) => ({
      period: w.period,
      revenue: Number(w.revenue.toFixed(2)),
      productCost: Number(w.productCost.toFixed(2)),
      grossProfit: w.hasCost ? Number((w.revenue - w.productCost).toFixed(2)) : null,
      unitsSold: Number(w.unitsSold.toFixed(2)),
      transactions: w.transactions,
    }));

  const monthlySeries = Array.from(monthlySalesMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      month: m.month,
      revenue: Number(m.revenue.toFixed(2)),
      productCost: Number(m.productCost.toFixed(2)),
      grossProfit: m.hasCost ? Number((m.revenue - m.productCost).toFixed(2)) : null,
      unitsSold: Number(m.unitsSold.toFixed(2)),
      transactions: m.transactions,
    }));

  let salesGrowthPct: number | null = null;
  let currentMonthRevenue = 0;
  let previousMonthRevenue = 0;
  if (monthlySeries.length >= 2) {
    const curr = monthlySeries[monthlySeries.length - 1];
    const prev = monthlySeries[monthlySeries.length - 2];
    currentMonthRevenue = curr.revenue;
    previousMonthRevenue = prev.revenue;
    if (prev.revenue > 0) {
      salesGrowthPct = Number((((curr.revenue - prev.revenue) / prev.revenue) * 100).toFixed(1));
    }
  } else if (monthlySeries.length === 1) {
    currentMonthRevenue = monthlySeries[0].revenue;
  }

  const hasPotentialRawMaterialOverlap = cogsSource === 'product_cost' && rawMaterialsExpenseTotal > 0;

  // Accurate, non-fabricated insights matched strictly to uploaded datasets
  const insights: string[] = [];
  if (dataScenario === 'empty') {
    // Keep empty — UI shows clear upload guidance
  } else if (dataScenario === 'product_costs_only') {
    insights.push(
      `Product cost sheet loaded for ${productCostCatalog.totalProducts} product(s) with total catalog selling value ${fmtINR(productCostCatalog.totalSellingValueINR)} and unit costs ${fmtINR(productCostCatalog.totalEstimatedExpensesINR)} (avg margin ${productCostCatalog.averageProfitMarginPct}%).`,
    );
    if (productCostCatalog.highestProfitProduct) {
      insights.push(
        `Highest unit-profit product: "${productCostCatalog.highestProfitProduct.productName}" (${fmtINR(productCostCatalog.highestProfitProduct.profitINR)}/unit, ${productCostCatalog.highestProfitProduct.profitMarginPct}% margin).`,
      );
    }
    insights.push('Upload a Sales CSV to unlock revenue, trends, gross profit, and net profit.');
  } else if (dataScenario === 'expenses_only') {
    insights.push(
      `Recorded expenses total ${fmtINR(totalRecordedExpenses)} across ${filteredExpenses.length} transaction(s)${hasCogsExpenses ? ` (including ${fmtINR(cogsExpenseTotal)} classified as COGS)` : ''}.`,
    );
    if (highestExpenseCategory) {
      insights.push(
        `Highest expense category: "${highestExpenseCategory.category}" at ${fmtINR(highestExpenseCategory.amount)} (${highestExpenseCategory.sharePct}% of total recorded expenses).`,
      );
    }
    insights.push('Revenue and profit are unavailable until you upload sales data.');
  } else {
    // sales_only or combined
    insights.push(
      `Recorded revenue is ${fmtINR(totalRevenue)} across ${filteredSales.length} transaction(s) (${totalUnitsSold} unit(s) sold).`,
    );
    if (grossProfitStatus !== 'unavailable') {
      insights.push(
        `Gross Profit is ${fmtINR(grossProfit)} (${grossMarginPct}% gross margin) after deducting ${fmtINR(effectiveCOGS)} in COGS (${cogsSource === 'product_cost' ? 'from product cost prices' : 'from expense COGS rows'}).`,
      );
    } else {
      insights.push(
        'Gross Profit cannot yet be calculated accurately because product cost prices (COGS) have not been provided.',
      );
    }

    if (dataScenario === 'sales_only') {
      insights.push('Upload your expense data to calculate net profit and compare sales with expenses.');
    } else {
      if (netProfit >= 0) {
        insights.push(
          `Net Profit is ${fmtINR(netProfit)} (${netProfitMarginPct}% margin)${netProfitStatus === 'estimated' ? ' (estimated — add missing product cost prices for exact figures)' : ''} after deducting ${fmtINR(totalOperatingExpenses)} in operating expenses.`,
        );
      } else {
        insights.push(
          `Net loss of ${fmtINR(Math.abs(netProfit))} (${netProfitMarginPct}% margin): total costs (${fmtINR(totalExpensesCombined)}) exceed revenue (${fmtINR(totalRevenue)}).`,
        );
      }
    }

    if (bestSellingProduct) {
      insights.push(
        `Top-selling product: "${bestSellingProduct.productName}" generating ${fmtINR(bestSellingProduct.revenue)} from ${bestSellingProduct.unitsSold} unit(s).`,
      );
    }
    if (highestProfitSoldProduct) {
      insights.push(
        `Most profitable sold product: "${highestProfitSoldProduct.productName}" contributing ${fmtINR(highestProfitSoldProduct.grossProfit)} gross profit (${highestProfitSoldProduct.profitMarginPct}% margin).`,
      );
    }
    if (highestExpenseCategory) {
      insights.push(
        `Highest expense category: "${highestExpenseCategory.category}" at ${fmtINR(highestExpenseCategory.amount)} (${highestExpenseCategory.sharePct}% of expenses).`,
      );
    }
    if (salesGrowthPct !== null) {
      insights.push(
        `Month-over-month sales ${salesGrowthPct >= 0 ? 'increased' : 'decreased'} by ${Math.abs(salesGrowthPct)}% (${fmtINR(previousMonthRevenue)} → ${fmtINR(currentMonthRevenue)}).`,
      );
    }
    if (doubleCountPrevented) {
      insights.push(
        `Double-counting prevented: excluded ${fmtINR(cogsExpenseTotal)} in COGS-tagged expense rows because catalog unit Cost Prices (${fmtINR(totalProductCost)}) are already used for COGS.`,
      );
    }
    if (hasPotentialRawMaterialOverlap) {
      insights.push(
        `Caution: Both unit Cost Prices (${fmtINR(totalProductCost)}) and "Raw Materials" expenses (${fmtINR(rawMaterialsExpenseTotal)}) exist. Confirm identical ingredient costs are not entered twice.`,
      );
    }
    if (missingCostNames.size > 0) {
      const sampleNames = Array.from(missingCostNames).slice(0, 3).join(', ');
      insights.push(
        `${missingCostNames.size} sold product(s) (${sampleNames}${missingCostNames.size > 3 ? '…' : ''}) lack a unit Cost Price. Edit them in Products for exact COGS and profit.`,
      );
    }
  }

  const lowMarginProducts = productCostCatalog.rows.filter((r) => r.profitMarginPct < 15);
  if (lowMarginProducts.length > 0 && hasProductCosts) {
    insights.push(
      `Low-margin products (<15%): ${lowMarginProducts.slice(0, 4).map((p) => `${p.productName} (${p.profitMarginPct}%)`).join(', ')}.`,
    );
  }

  // Build unified product performance rows (all sold products + un-sold catalog products)
  const unifiedMap = new Map<string, UnifiedProductPerformanceRow>();
  for (const ps of productSales) {
    const pKey = normalizeProductKey(ps.productName);
    const matched = productByKey.get(pKey);
    const hasCost = ps.hasCostPrice && ps.unitCostPrice !== null;
    const totalCost = hasCost ? Number(ps.totalProductCost.toFixed(2)) : null;
    const totalProfit = hasCost ? Number((ps.revenue - ps.totalProductCost).toFixed(2)) : null;
    const marginPct = hasCost && ps.revenue > 0 ? Number((((ps.revenue - ps.totalProductCost) / ps.revenue) * 100).toFixed(2)) : null;
    let status: UnifiedProductPerformanceRow['status'] = 'actual';
    if (!hasCost) status = 'missing_cost';
    else if (totalProfit !== null && totalProfit < 0) status = 'loss';
    else if (marginPct !== null && marginPct < 15) status = 'low_margin';

    unifiedMap.set(pKey, {
      productId: matched?.id ?? null,
      productName: ps.productName,
      sellingPrice: ps.unitSellingPrice,
      costPrice: hasCost ? ps.unitCostPrice : null,
      hasCostPrice: hasCost,
      quantitySold: ps.unitsSold,
      totalRevenue: ps.revenue,
      totalProductCost: totalCost,
      profitPerUnit: ps.unitProfit,
      totalProfit,
      profitMarginPct: marginPct,
      status,
    });
  }

  for (const p of products) {
    const pKey = normalizeProductKey(p.name);
    if (unifiedMap.has(pKey)) continue;
    const hasCost = typeof p.costPrice === 'number' && Number.isFinite(p.costPrice) && p.costPrice >= 0;
    const sp = Number(p.price) || 0;
    const cp = hasCost ? Number(p.costPrice) : null;
    const profitUnit = hasCost && cp !== null ? Number((sp - cp).toFixed(2)) : null;
    const marginPct = hasCost && cp !== null && sp > 0 ? Number((((sp - cp) / sp) * 100).toFixed(2)) : null;
    let status: UnifiedProductPerformanceRow['status'] = 'catalog_only';
    if (!hasCost) status = 'missing_cost';
    else if (profitUnit !== null && profitUnit < 0) status = 'loss';
    else if (marginPct !== null && marginPct < 15) status = 'low_margin';

    unifiedMap.set(pKey, {
      productId: p.id,
      productName: p.name,
      sellingPrice: Number(sp.toFixed(2)),
      costPrice: cp !== null ? Number(cp.toFixed(2)) : null,
      hasCostPrice: hasCost,
      quantitySold: 0,
      totalRevenue: 0,
      totalProductCost: hasCost ? 0 : null,
      profitPerUnit: profitUnit,
      totalProfit: hasCost ? 0 : null,
      profitMarginPct: marginPct,
      status,
    });
  }

  const unifiedProductRows = Array.from(unifiedMap.values()).sort((a, b) => {
    if (b.totalRevenue !== a.totalRevenue) return b.totalRevenue - a.totalRevenue;
    return (b.profitPerUnit ?? -999999) - (a.profitPerUnit ?? -999999);
  });

  const totalProducts = unifiedProductRows.length;
  const avgDailySales = dailySeries.length > 0 ? Number((totalRevenue / dailySeries.length).toFixed(2)) : 0;
  const avgWeeklySales = weeklySeries.length > 0 ? Number((totalRevenue / weeklySeries.length).toFixed(2)) : 0;
  const avgMonthlySales = monthlySeries.length > 0 ? Number((totalRevenue / monthlySeries.length).toFixed(2)) : 0;

  let readinessMessage = 'All figures are calculated directly from your uploaded business records.';
  if (dataScenario === 'empty') {
    readinessMessage = 'Upload a Sales CSV, Expense CSV, or both to generate accurate financial analytics.';
  } else if (dataScenario === 'expenses_only') {
    readinessMessage = 'Expense data is active. Revenue and profit remain unavailable until sales data is uploaded.';
  } else if (dataScenario === 'product_costs_only') {
    readinessMessage = 'Product price and cost analysis is ready. Upload a Sales CSV to unlock revenue trends and profit.';
  } else if (dataScenario === 'sales_only') {
    readinessMessage = 'Upload your expense data to calculate net profit and compare sales with expenses.';
  } else if (missingCostNames.size > 0 && cogsSource === 'product_cost') {
    readinessMessage = `${missingCostNames.size} sold product(s) are missing a Cost Price. Add them in Products for exact gross and net profit.`;
  } else if (cogsSource === 'none') {
    readinessMessage = 'Sales and expenses are active. Add product Cost Prices in Products to calculate Gross Profit (COGS).';
  }

  return {
    dataScenario,
    recommendedGrouping,
    dataReadiness: {
      hasSales,
      hasExpenses,
      hasOperatingExpenses,
      hasCogsExpenses,
      hasProductCosts,
      hasCatalog: products.length > 0,
      hasInventory: inventoryRecords.length > 0,
      message: readinessMessage,
    },
    financialOverview: {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      revenueStatus,
      totalProductCost: Number(totalProductCost.toFixed(2)),
      cogsExpenseTotal: Number(cogsExpenseTotal.toFixed(2)),
      effectiveCOGS: Number(effectiveCOGS.toFixed(2)),
      cogsSource,
      doubleCountPrevented,
      totalOperatingExpenses: Number(totalOperatingExpenses.toFixed(2)),
      totalExpensesCombined,
      expensesStatus,
      grossProfit: Number(grossProfit.toFixed(2)),
      grossProfitStatus,
      netProfit: Number(netProfit.toFixed(2)),
      netProfitStatus,
      grossMarginPct,
      netProfitMarginPct,
      totalTransactions: filteredSales.length,
      totalUnitsSold: Number(totalUnitsSold.toFixed(2)),
      totalProducts,
      productsMissingCostCount: missingCostNames.size,
      productsMissingCostNames: Array.from(missingCostNames),
      rawMaterialsExpenseTotal: Number(rawMaterialsExpenseTotal.toFixed(2)),
      hasPotentialRawMaterialOverlap,
    },
    salesAnalytics: {
      dailySeries,
      weeklySeries,
      monthlySeries,
      productSales,
      bestSellingProduct,
      lowestSellingProduct,
      salesGrowthPct,
      currentMonthRevenue: Number(currentMonthRevenue.toFixed(2)),
      previousMonthRevenue: Number(previousMonthRevenue.toFixed(2)),
      avgDailySales,
      avgWeeklySales,
      avgMonthlySales,
    },
    expenseAnalytics: {
      totalOperatingExpenses: Number(totalOperatingExpenses.toFixed(2)),
      totalRecordedExpenses,
      cogsExpenseTotal: Number(cogsExpenseTotal.toFixed(2)),
      categoryBreakdown,
      dailyExpenseTrends,
      weeklyExpenseTrends,
      monthlyExpenseTrends,
      highestExpenseCategory,
    },
    comparisonSeries: {
      daily: dailyComparison,
      weekly: weeklyComparison,
      monthly: monthlyComparison,
    },
    profitAnalytics: {
      productProfitRows: productSales,
      unifiedProductRows,
      monthlyProfitTrends,
      highestProfitSoldProduct,
      lowestProfitSoldProduct,
    },
    productCostCatalog,
    insights,
  };
}
