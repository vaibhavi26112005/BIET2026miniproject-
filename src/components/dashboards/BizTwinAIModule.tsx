import React, { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Package,
  PhoneCall,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type {
  BusinessProfile,
  ExpenseRecord,
  InventoryRecord,
  Product,
  ProductContactEvent,
  ProductSearchEvent,
  ProductViewEvent,
  SalesRecord,
} from '../../types/index.ts';
import {
  addExpenseRecordsBatch,
  addInventoryRecordsBatch,
  addSalesRecordsBatch,
  deleteExpenseRecord,
  deleteSalesRecord,
  saveAiPrediction,
  updateExpenseRecord,
  updateSalesRecord,
  upsertProductCostRows,
} from '../../services/firestoreService.ts';
import { auth } from '../../lib/firebase.ts';
import { formatINR, formatINRCompact } from '../../lib/currency.ts';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CSV_TEMPLATE,
  PAYMENT_METHODS,
  SALES_CSV_TEMPLATE,
  buildExpenseDedupeKey,
  buildSalesDedupeKey,
  normalizeProductKey,
} from '../../lib/biztwinCsv.ts';
import {
  CANONICAL_FIELD_META,
  type ColumnMapping,
  type UniversalCsvAnalysisResult,
  type UniversalDatasetType,
} from '../../lib/biztwinUniversalCsv.ts';
import {
  computeComprehensiveBusinessAnalytics,
  type ChartGrouping,
  type MetricStatus,
  type UnifiedProductPerformanceRow,
} from '../../lib/biztwinAnalytics.ts';

interface BizTwinAIModuleProps {
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  onOpenSettings?: () => void;
  businesses: BusinessProfile[];
  products: Product[];
  salesRecords: SalesRecord[];
  expenseRecords: ExpenseRecord[];
  inventoryRecords: InventoryRecord[];
  searchEvents: ProductSearchEvent[];
  viewEvents: ProductViewEvent[];
  contactEvents: ProductContactEvent[];
  onRefresh: () => Promise<void>;
}

type BizTwinTab = 'overview' | 'sales' | 'expenses' | 'products' | 'analytics' | 'ai';
type DateWindow = '7d' | '30d' | 'this_month' | 'prev_month' | '1y' | 'all' | 'custom';
type TrendGranularity = 'daily' | 'weekly' | 'monthly';
type ProductSortKey = 'revenue' | 'profit' | 'margin' | 'qty' | 'name';

interface NarrativeOutput {
  executiveSummary: string;
  keyFindings: string[];
  recommendations: {
    title: string;
    priority: string;
    action: string;
    rationale: string;
  }[];
}

interface DemandApiResponse {
  summary: {
    totalSearches: number;
    totalViews: number;
    totalContacts: number;
    uniqueCustomerSessions: number;
    insufficientData: boolean;
    message: string;
  };
  mostSearched: { productName: string; searchCount: number; viewCount: number; unitsSold: number }[];
  highSearchLowSales: { productName: string; searchCount: number; viewCount: number; unitsSold: number }[];
  topKeywords: { keyword: string; searchCount: number; unmetDemand: boolean }[];
  demandVsSalesInsights: string[];
}

interface ImportHistoryEntry {
  id: string;
  timestamp: string;
  fileName: string;
  datasetLabel: string;
  recordCount: number;
  source: 'csv' | 'manual';
  status: 'Imported' | 'Saved';
}

const EXPENSE_CHART_COLORS = ['#EA580C', '#F59E0B', '#2563EB', '#0EA5E9', '#64748B', '#16A34A', '#6366F1', '#94A3B8'];

const NAV_TABS: { id: BizTwinTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'sales', label: 'Sales', icon: TrendingUp },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'ai', label: 'AI Insights', icon: Sparkles },
];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning!';
  if (hour < 17) return 'Good afternoon!';
  return 'Good evening!';
}

function getDateBounds(windowKey: DateWindow, customStart: string, customEnd: string): { start: string; end: string } {
  const now = new Date();
  if (windowKey === 'all') return { start: '', end: '' };
  if (windowKey === 'custom') return { start: customStart, end: customEnd };
  if (windowKey === '7d') {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { start: toLocalIsoDate(s), end: toLocalIsoDate(now) };
  }
  if (windowKey === '30d') {
    const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    return { start: toLocalIsoDate(s), end: toLocalIsoDate(now) };
  }
  if (windowKey === 'this_month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    const e = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { start: toLocalIsoDate(s), end: toLocalIsoDate(e) };
  }
  if (windowKey === 'prev_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: toLocalIsoDate(s), end: toLocalIsoDate(e) };
  }
  // 1y (Yearly)
  const s = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  return { start: toLocalIsoDate(s), end: toLocalIsoDate(now) };
}

function getPreviousBounds(windowKey: DateWindow, start: string, end: string): { start: string; end: string } | null {
  if (windowKey === 'all' || !start || !end) return null;
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return null;
  const spanDays = Math.max(1, Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1);
  const prevEnd = new Date(s.getFullYear(), s.getMonth(), s.getDate() - 1);
  const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() - (spanDays - 1));
  return { start: toLocalIsoDate(prevStart), end: toLocalIsoDate(prevEnd) };
}

function getPeriodLabel(windowKey: DateWindow, start: string, end: string): string {
  switch (windowKey) {
    case '7d':
      return 'Last 7 days';
    case '30d':
      return 'Last 30 days';
    case 'this_month':
      return 'This month';
    case 'prev_month':
      return 'Previous month';
    case '1y':
      return 'Past 12 months';
    case 'custom':
      return start && end ? `${start} to ${end}` : 'Custom date range';
    default:
      return 'All recorded data';
  }
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

function shortLabel(text: string, max = 16): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function downloadCsvFile(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

function statusLabelText(status: MetricStatus): string {
  if (status === 'actual') return 'Actual';
  if (status === 'estimated') return 'Estimated';
  return 'Unavailable';
}

function datasetTypeLabel(type: UniversalDatasetType): string {
  const map: Record<UniversalDatasetType, string> = {
    sales: 'Sales CSV',
    expenses: 'Expenses CSV',
    product_costs: 'Product Costs CSV',
    inventory: 'Inventory CSV',
    mixed: 'Mixed Business CSV',
    unknown: 'Unfamiliar CSV',
  };
  return map[type];
}

function formatReadableDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function getInitials(name?: string, email?: string): string {
  const base = (name || email || 'BO').trim();
  const parts = base.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

export function BizTwinAIModule({
  ownerId,
  ownerName,
  ownerEmail,
  onOpenSettings,
  businesses,
  products,
  salesRecords,
  expenseRecords,
  inventoryRecords,
  searchEvents,
  viewEvents,
  contactEvents,
  onRefresh,
}: BizTwinAIModuleProps) {
  const [activeTab, setActiveTab] = useState<BizTwinTab>('overview');
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(businesses[0]?.id ?? '');
  const [dateWindow, setDateWindow] = useState<DateWindow>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [trendGranularity, setTrendGranularity] = useState<TrendGranularity>('monthly');
  const [comparisonGrouping, setComparisonGrouping] = useState<'auto' | ChartGrouping>('auto');

  // Header notification popover
  const [showNotifications, setShowNotifications] = useState(false);

  // Feedback banners
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastImportSummary, setLastImportSummary] = useState<{ fileName: string; count: number; timestamp: string } | null>(null);
  const [sessionImportHistory, setSessionImportHistory] = useState<ImportHistoryEntry[]>([]);
  const [showImportHistory, setShowImportHistory] = useState(false);

  // Universal CSV Upload & Mapping Confirmation
  const universalCsvRef = useRef<HTMLInputElement>(null);
  const modalExpenseCsvRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [analyzingCsv, setAnalyzingCsv] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [rawCsvPayload, setRawCsvPayload] = useState<{ csvText: string; fileName: string } | null>(null);
  const [csvAnalysis, setCsvAnalysis] = useState<UniversalCsvAnalysisResult | null>(null);
  const [draftMapping, setDraftMapping] = useState<ColumnMapping>({});
  const [draftDatasetType, setDraftDatasetType] = useState<UniversalDatasetType>('sales');
  const [showMappingEditor, setShowMappingEditor] = useState(false);

  // Add Business Expenses modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseModalMode, setExpenseModalMode] = useState<'manual' | 'csv'>('manual');
  const [expenseForm, setExpenseForm] = useState({
    date: toLocalIsoDate(new Date()),
    expenseCategory: 'Rent' as string,
    description: '',
    amount: '',
    paymentMethod: 'UPI' as string,
  });
  const [savingExpense, setSavingExpense] = useState(false);

  // Edit / Delete Expense
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [editExpenseForm, setEditExpenseForm] = useState({
    date: '',
    expenseCategory: '',
    description: '',
    amount: '',
    paymentMethod: '',
  });
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  // Edit / Delete Sale
  const [editingSale, setEditingSale] = useState<SalesRecord | null>(null);
  const [editSaleForm, setEditSaleForm] = useState({
    date: '',
    productName: '',
    quantitySold: '',
    sellingPrice: '',
    totalRevenue: '',
    customerName: '',
  });
  const [deletingSaleId, setDeletingSaleId] = useState<string | null>(null);

  // Inline Product Cost Editor
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [savingCostProduct, setSavingCostProduct] = useState<string | null>(null);

  // Table search, sort & pagination
  const [salesSearch, setSalesSearch] = useState('');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [productSort, setProductSort] = useState<ProductSortKey>('revenue');
  const [productSortDir, setProductSortDir] = useState<'asc' | 'desc'>('desc');
  const [showAllProducts, setShowAllProducts] = useState(false);

  // Quick inventory form inside Products tab
  const [inventoryForm, setInventoryForm] = useState({
    productName: '',
    availableStock: '20',
    minimumStockLevel: '8',
    reorderQuantity: '15',
    productCategory: 'General',
  });
  const [savingInventory, setSavingInventory] = useState(false);

  // AI Narrative & Customer Demand
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNarrative, setAiNarrative] = useState<NarrativeOutput | null>(null);
  const [demandData, setDemandData] = useState<DemandApiResponse | null>(null);
  const [demandLoading, setDemandLoading] = useState(false);

  const activeBiz = useMemo(
    () => businesses.find((b) => b.id === selectedBusinessId) ?? businesses[0],
    [businesses, selectedBusinessId],
  );

  const { start: effectiveStartDate, end: effectiveEndDate } = useMemo(
    () => getDateBounds(dateWindow, customStartDate, customEndDate),
    [dateWindow, customStartDate, customEndDate],
  );

  const activeProducts = useMemo(
    () =>
      activeBiz
        ? products.filter((p) => p.businessId === activeBiz.id && !p.isDeleted)
        : products.filter((p) => !p.isDeleted),
    [activeBiz, products],
  );

  const bizSalesRecords = useMemo(
    () => (activeBiz ? salesRecords.filter((s) => s.businessId === activeBiz.id) : salesRecords),
    [salesRecords, activeBiz],
  );

  const bizExpenseRecords = useMemo(
    () => (activeBiz ? expenseRecords.filter((e) => e.businessId === activeBiz.id) : expenseRecords),
    [expenseRecords, activeBiz],
  );

  const bizInventoryRecords = useMemo(
    () => (activeBiz ? inventoryRecords.filter((i) => i.businessId === activeBiz.id) : inventoryRecords),
    [inventoryRecords, activeBiz],
  );

  const analytics = useMemo(
    () =>
      computeComprehensiveBusinessAnalytics({
        products: activeProducts.map((p) => ({
          id: p.id,
          businessId: p.businessId,
          businessName: p.businessName,
          name: p.name,
          category: p.category,
          price: p.price,
          costPrice: p.costPrice,
          stockQuantity: p.stockQuantity,
          availability: p.availability,
        })),
        salesRecords: bizSalesRecords,
        expenseRecords: bizExpenseRecords,
        inventoryRecords: bizInventoryRecords,
        startDate: effectiveStartDate || undefined,
        endDate: effectiveEndDate || undefined,
      }),
    [activeProducts, bizSalesRecords, bizExpenseRecords, bizInventoryRecords, effectiveStartDate, effectiveEndDate],
  );

  // Real previous-period comparison ONLY when historical records exist in the prior window
  const previousComparison = useMemo(() => {
    const prevBounds = getPreviousBounds(dateWindow, effectiveStartDate, effectiveEndDate);
    if (!prevBounds) return null;
    const prevHasSales = bizSalesRecords.some((s) => {
      const d = s.date.slice(0, 10);
      return d >= prevBounds.start && d <= prevBounds.end;
    });
    const prevHasExpenses = bizExpenseRecords.some((e) => {
      const d = e.date.slice(0, 10);
      return d >= prevBounds.start && d <= prevBounds.end;
    });
    if (!prevHasSales && !prevHasExpenses) return null;
    const prev = computeComprehensiveBusinessAnalytics({
      products: activeProducts.map((p) => ({
        id: p.id,
        businessId: p.businessId,
        businessName: p.businessName,
        name: p.name,
        category: p.category,
        price: p.price,
        costPrice: p.costPrice,
        stockQuantity: p.stockQuantity,
        availability: p.availability,
      })),
      salesRecords: bizSalesRecords,
      expenseRecords: bizExpenseRecords,
      inventoryRecords: bizInventoryRecords,
      startDate: prevBounds.start,
      endDate: prevBounds.end,
    });
    return {
      revenuePct: prevHasSales ? computeDeltaPct(analytics.financialOverview.totalRevenue, prev.financialOverview.totalRevenue) : null,
      expensesPct:
        prevHasExpenses || prevHasSales
          ? computeDeltaPct(analytics.financialOverview.totalExpensesCombined, prev.financialOverview.totalExpensesCombined)
          : null,
      grossProfitPct:
        prevHasSales && prev.financialOverview.grossProfitStatus !== 'unavailable'
          ? computeDeltaPct(analytics.financialOverview.grossProfit, prev.financialOverview.grossProfit)
          : null,
      netProfitPct:
        prevHasSales && prev.financialOverview.netProfitStatus !== 'unavailable'
          ? computeDeltaPct(analytics.financialOverview.netProfit, prev.financialOverview.netProfit)
          : null,
    };
  }, [dateWindow, effectiveStartDate, effectiveEndDate, bizSalesRecords, bizExpenseRecords, bizInventoryRecords, activeProducts, analytics.financialOverview]);

  const filteredSalesRows = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return bizSalesRecords
      .filter((s) => {
        if (effectiveStartDate && s.date.slice(0, 10) < effectiveStartDate) return false;
        if (effectiveEndDate && s.date.slice(0, 10) > effectiveEndDate) return false;
        if (q) {
          const hay = `${s.productName} ${s.customerName || ''} ${s.date}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [bizSalesRecords, effectiveStartDate, effectiveEndDate, salesSearch]);

  const filteredExpenseRows = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase();
    return bizExpenseRecords
      .filter((e) => {
        if (effectiveStartDate && e.date.slice(0, 10) < effectiveStartDate) return false;
        if (effectiveEndDate && e.date.slice(0, 10) > effectiveEndDate) return false;
        if (expenseCategoryFilter !== 'all' && e.expenseCategory !== expenseCategoryFilter) return false;
        if (q) {
          const hay = `${e.expenseCategory} ${e.description || ''} ${e.paymentMethod || ''} ${e.date}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [bizExpenseRecords, effectiveStartDate, effectiveEndDate, expenseCategoryFilter, expenseSearch]);

  const sortedProductRows = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const filtered = analytics.profitAnalytics.unifiedProductRows.filter((row) =>
      q ? row.productName.toLowerCase().includes(q) : true,
    );
    const mult = productSortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (productSort) {
        case 'name':
          return a.productName.localeCompare(b.productName) * mult;
        case 'qty':
          return (a.quantitySold - b.quantitySold) * mult;
        case 'profit':
          return ((a.totalProfit ?? a.profitPerUnit ?? -Infinity) - (b.totalProfit ?? b.profitPerUnit ?? -Infinity)) * mult;
        case 'margin':
          return ((a.profitMarginPct ?? -Infinity) - (b.profitMarginPct ?? -Infinity)) * mult;
        default:
          return (a.totalRevenue - b.totalRevenue) * mult;
      }
    });
  }, [analytics.profitAnalytics.unifiedProductRows, productSearch, productSort, productSortDir]);

  const recentTransactions = useMemo(() => {
    const combined: { id: string; kind: 'sale' | 'expense'; date: string; title: string; subtitle: string; amount: number }[] = [];
    for (const s of filteredSalesRows.slice(0, 8)) {
      combined.push({
        id: `s-${s.id}`,
        kind: 'sale',
        date: s.date.slice(0, 10),
        title: s.productName,
        subtitle: s.customerName ? `${s.quantitySold} units · ${s.customerName}` : `${s.quantitySold} units sold`,
        amount: s.totalRevenue,
      });
    }
    for (const e of filteredExpenseRows.slice(0, 8)) {
      combined.push({
        id: `e-${e.id}`,
        kind: 'expense',
        date: e.date.slice(0, 10),
        title: e.expenseCategory,
        subtitle: e.description || e.paymentMethod || 'Operating expense',
        amount: e.amount,
      });
    }
    return combined.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  }, [filteredSalesRows, filteredExpenseRows]);

  const existingSalesDedupeKeys = useMemo(
    () =>
      bizSalesRecords.map(
        (s) =>
          s.dedupeKey ||
          buildSalesDedupeKey({
            businessId: s.businessId,
            date: s.date.slice(0, 10),
            productName: s.productName,
            quantitySold: s.quantitySold,
            sellingPrice: s.sellingPrice,
            totalRevenue: s.totalRevenue,
            customerName: s.customerName,
          }),
      ),
    [bizSalesRecords],
  );

  const existingExpenseDedupeKeys = useMemo(
    () =>
      bizExpenseRecords.map(
        (e) =>
          e.dedupeKey ||
          buildExpenseDedupeKey({
            businessId: e.businessId,
            date: e.date.slice(0, 10),
            expenseCategory: e.expenseCategory,
            amount: e.amount,
            description: e.description,
          }),
      ),
    [bizExpenseRecords],
  );

  const existingProductKeys = useMemo(
    () => activeProducts.map((p) => normalizeProductKey(p.name)),
    [activeProducts],
  );

  const effectiveComparisonGrouping: ChartGrouping =
    comparisonGrouping === 'auto' ? analytics.recommendedGrouping : comparisonGrouping;

  // Aligned Revenue / Expenses / Gross Profit / Net Profit comparison series (never fabricates ₹0 lines)
  const activeComparisonSeries = useMemo(() => {
    const source = analytics.comparisonSeries[effectiveComparisonGrouping];
    return source.map((pt) => ({
      label: effectiveComparisonGrouping === 'daily' && pt.label.length === 10 ? pt.label.slice(5) : pt.label,
      fullLabel: pt.label,
      Revenue: pt.revenue,
      Expenses: pt.expenses,
      COGS: pt.cogs,
      'Operating Expenses': pt.operatingExpenses,
      grossProfit: pt.grossProfit,
      netProfit: pt.netProfit,
      hasSales: pt.hasSales,
      hasExpenses: pt.hasExpenses,
    }));
  }, [analytics.comparisonSeries, effectiveComparisonGrouping]);

  // Unified Expense Trend series matching the active grouping
  const expenseTrendSeries = useMemo(() => {
    if (effectiveComparisonGrouping === 'daily') {
      return analytics.expenseAnalytics.dailyExpenseTrends.map((d) => ({
        label: d.date.length === 10 ? d.date.slice(5) : d.date,
        Expenses: d.expenses,
      }));
    }
    if (effectiveComparisonGrouping === 'weekly') {
      return analytics.expenseAnalytics.weeklyExpenseTrends.map((w) => ({
        label: w.period,
        Expenses: w.expenses,
      }));
    }
    return analytics.expenseAnalytics.monthlyExpenseTrends.map((m) => ({
      label: m.month,
      Expenses: m.expenses,
    }));
  }, [analytics.expenseAnalytics, effectiveComparisonGrouping]);

  const trendSeries = useMemo(() => {
    if (trendGranularity === 'daily') {
      return analytics.salesAnalytics.dailySeries.map((d) => ({ label: d.date.slice(5), revenue: d.revenue, units: d.unitsSold }));
    }
    if (trendGranularity === 'weekly') {
      return analytics.salesAnalytics.weeklySeries.map((w) => ({ label: w.period, revenue: w.revenue, units: w.unitsSold }));
    }
    return analytics.salesAnalytics.monthlySeries.map((m) => ({ label: m.month, revenue: m.revenue, units: m.unitsSold }));
  }, [analytics.salesAnalytics, trendGranularity]);

  const hasAnyProfitTrendPoint = useMemo(
    () => activeComparisonSeries.some((p) => p.grossProfit !== null || p.netProfit !== null),
    [activeComparisonSeries],
  );

  const productProfitChartData = useMemo(() => {
    const soldCosted = analytics.profitAnalytics.unifiedProductRows
      .filter((r) => r.quantitySold > 0 && r.hasCostPrice && r.totalProfit !== null)
      .slice(0, 8)
      .map((r) => ({
        name: shortLabel(r.productName, 16),
        Profit: r.totalProfit ?? 0,
      }));
    if (soldCosted.length > 0) return { mode: 'total' as const, data: soldCosted };
    const catalogCosted = analytics.profitAnalytics.unifiedProductRows
      .filter((r) => r.hasCostPrice && r.profitPerUnit !== null)
      .slice(0, 8)
      .map((r) => ({
        name: shortLabel(r.productName, 16),
        Profit: r.profitPerUnit ?? 0,
      }));
    return { mode: 'unit' as const, data: catalogCosted };
  }, [analytics.profitAnalytics.unifiedProductRows]);

  const productSalesChartData = useMemo(
    () =>
      analytics.salesAnalytics.productSales.slice(0, 8).map((p) => ({
        name: shortLabel(p.productName, 15),
        Revenue: p.revenue,
        Units: p.unitsSold,
      })),
    [analytics.salesAnalytics.productSales],
  );

  const uniqueExpenseCategoriesInData = useMemo(
    () => Array.from(new Set(bizExpenseRecords.map((e) => e.expenseCategory))).sort(),
    [bizExpenseRecords],
  );

  const inventoryHealth = useMemo(() => {
    const outOfStock = bizInventoryRecords.filter((i) => i.availableStock <= 0);
    const lowStock = bizInventoryRecords.filter((i) => i.availableStock > 0 && i.availableStock <= i.minimumStockLevel);
    return { outOfStock, lowStock, healthyCount: bizInventoryRecords.length - outOfStock.length - lowStock.length };
  }, [bizInventoryRecords]);

  // Derived data status & real history from saved Firestore records + session imports
  const dataStatus = useMemo(() => {
    const csvSalesCount = bizSalesRecords.filter((s) => s.source === 'csv').length;
    const csvExpCount = bizExpenseRecords.filter((e) => e.source === 'csv').length;
    const totalSavedRecords = bizSalesRecords.length + bizExpenseRecords.length + bizInventoryRecords.length + activeProducts.length;
    const latestDate = [
      ...bizSalesRecords.map((s) => s.date.slice(0, 10)),
      ...bizExpenseRecords.map((e) => e.date.slice(0, 10)),
    ]
      .filter(Boolean)
      .sort()
      .pop();

    const sources: string[] = [];
    if (csvSalesCount + csvExpCount > 0) sources.push('CSV Import');
    if (bizSalesRecords.some((s) => s.source !== 'csv') || bizExpenseRecords.some((e) => e.source === 'manual')) {
      sources.push('Manual Entry');
    }
    if (activeProducts.length > 0 && sources.length === 0) sources.push('Product Catalog');

    const derivedHistory: ImportHistoryEntry[] = [...sessionImportHistory];
    if (csvSalesCount > 0 && !sessionImportHistory.some((h) => h.datasetLabel.includes('Sales'))) {
      derivedHistory.push({
        id: 'saved-sales',
        timestamp: latestDate ? formatReadableDate(latestDate) : 'Saved',
        fileName: 'Saved sales records',
        datasetLabel: 'Sales CSV',
        recordCount: csvSalesCount,
        source: 'csv',
        status: 'Imported',
      });
    }
    if (csvExpCount > 0 && !sessionImportHistory.some((h) => h.datasetLabel.includes('Expense'))) {
      derivedHistory.push({
        id: 'saved-expenses',
        timestamp: latestDate ? formatReadableDate(latestDate) : 'Saved',
        fileName: 'Saved expense records',
        datasetLabel: 'Expenses CSV',
        recordCount: csvExpCount,
        source: 'csv',
        status: 'Imported',
      });
    }
    return {
      totalSavedRecords,
      latestDate,
      sourceSummary: sources.length > 0 ? sources.join(' · ') : 'No records yet',
      derivedHistory,
    };
  }, [bizSalesRecords, bizExpenseRecords, bizInventoryRecords, activeProducts, sessionImportHistory]);

  // Real actionable notifications (no decorative/fake alerts)
  const realAlerts = useMemo(() => {
    const items: { id: string; title: string; detail: string; actionLabel: string; targetTab: BizTwinTab }[] = [];
    if (analytics.dataScenario === 'sales_only') {
      items.push({
        id: 'missing-expenses',
        title: 'Expense data missing',
        detail: 'Upload your expense data to calculate net profit and compare sales with expenses.',
        actionLabel: 'Go to Expenses',
        targetTab: 'expenses',
      });
    }
    if (analytics.dataScenario === 'expenses_only') {
      items.push({
        id: 'missing-sales',
        title: 'Sales data missing',
        detail: 'Upload a Sales CSV to unlock revenue, trends, gross profit, and net profit.',
        actionLabel: 'Upload Sales',
        targetTab: 'overview',
      });
    }
    if (analytics.financialOverview.productsMissingCostCount > 0) {
      items.push({
        id: 'missing-costs',
        title: `${analytics.financialOverview.productsMissingCostCount} product(s) missing cost price`,
        detail: 'Fill unit costs inline to unlock accurate product-level profit.',
        actionLabel: 'Update Products',
        targetTab: 'products',
      });
    }
    if (inventoryHealth.outOfStock.length > 0) {
      items.push({
        id: 'out-of-stock',
        title: `${inventoryHealth.outOfStock.length} item(s) out of stock`,
        detail: inventoryHealth.outOfStock.map((i) => i.productName).slice(0, 3).join(', '),
        actionLabel: 'Check Stock',
        targetTab: 'products',
      });
    }
    if (inventoryHealth.lowStock.length > 0) {
      items.push({
        id: 'low-stock',
        title: `${inventoryHealth.lowStock.length} item(s) running low`,
        detail: inventoryHealth.lowStock.map((i) => i.productName).slice(0, 3).join(', '),
        actionLabel: 'Check Stock',
        targetTab: 'products',
      });
    }
    return items;
  }, [analytics.dataScenario, analytics.financialOverview.productsMissingCostCount, inventoryHealth]);

  // ---------- UNIVERSAL CSV ANALYSIS ----------
  const runUniversalCsvAnalysis = async (params: {
    file?: File;
    csvText?: string;
    fileName?: string;
    columnMappingOverride?: ColumnMapping;
    datasetTypeOverride?: UniversalDatasetType;
  }) => {
    if (!activeBiz) {
      setErrorMsg('Please create or select a business profile first.');
      return;
    }
    setErrorMsg('');
    setStatusMsg('');
    setAnalyzingCsv(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in again before uploading CSV files.');

      let csvText = params.csvText ?? '';
      const fileName = params.fileName ?? params.file?.name ?? 'business_data.csv';
      if (params.file) {
        csvText = await params.file.text();
      }
      if (!csvText.trim()) {
        throw new Error('The selected CSV file is empty.');
      }
      setRawCsvPayload({ csvText, fileName });

      const response = await fetch('/api/biztwin/analyze-universal-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          csvText,
          fileName,
          businessId: activeBiz.id,
          defaultStoreName: activeBiz.name,
          existingSalesDedupeKeys,
          existingExpenseDedupeKeys,
          existingProductKeys,
          ...(params.columnMappingOverride ? { columnMappingOverride: params.columnMappingOverride } : {}),
          ...(params.datasetTypeOverride ? { datasetTypeOverride: params.datasetTypeOverride } : {}),
        }),
      });

      const payload = (await response.json()) as UniversalCsvAnalysisResult & { ok?: boolean; error?: string };
      if (!response.ok || payload.error) {
        throw new Error(payload.error || 'Could not analyze the uploaded CSV file.');
      }

      setCsvAnalysis(payload);
      setDraftMapping(payload.columnMapping ?? {});
      setDraftDatasetType(payload.datasetType);
      setShowMappingEditor(Boolean(payload.needsMappingConfirmation || payload.uncertainFields.length > 0));
      setShowExpenseModal(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze CSV file.');
    } finally {
      setAnalyzingCsv(false);
    }
  };

  const handleFileInput = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      setErrorMsg('Please select a valid .csv file.');
      return;
    }
    void runUniversalCsvAnalysis({ file });
  };

  const handleReapplyMapping = () => {
    if (!rawCsvPayload) return;
    void runUniversalCsvAnalysis({
      csvText: rawCsvPayload.csvText,
      fileName: rawCsvPayload.fileName,
      columnMappingOverride: draftMapping,
      datasetTypeOverride: draftDatasetType,
    });
  };

  const handleConfirmImport = async () => {
    if (!activeBiz || !csvAnalysis) return;
    const { salesRows, expenseRows, productCostRows, inventoryRows } = csvAnalysis.extracted;
    const totalToImport = salesRows.length + expenseRows.length + productCostRows.length + inventoryRows.length;
    if (totalToImport === 0) {
      setErrorMsg('No valid new rows to import. Adjust the column mapping or upload another CSV.');
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    setImportingCsv(true);

    try {
      const parts: string[] = [];

      if (productCostRows.length > 0) {
        const res = await upsertProductCostRows({
          businessId: activeBiz.id,
          businessName: activeBiz.name,
          businessLocation: activeBiz.location,
          ownerId,
          existingProducts: activeProducts,
          rows: productCostRows.map((r) => ({
            productName: r.productName,
            sellingPriceINR: r.sellingPriceINR,
            estimatedExpenseINR: r.estimatedExpenseINR,
          })),
        });
        parts.push(`${res.updatedCount} product(s) updated, ${res.createdCount} created`);
      }

      if (salesRows.length > 0) {
        await addSalesRecordsBatch(
          salesRows.map((r) => ({
            businessId: activeBiz.id,
            ownerId,
            productName: r.productName,
            quantitySold: r.quantitySold,
            sellingPrice: r.sellingPrice,
            date: r.date,
            totalRevenue: r.totalRevenue,
            ...(r.customerName ? { customerName: r.customerName } : {}),
            source: 'csv' as const,
            dedupeKey: r.dedupeKey,
            isSample: false,
          })),
        );
        parts.push(`${salesRows.length} sales record(s)`);
      }

      if (expenseRows.length > 0) {
        await addExpenseRecordsBatch(
          expenseRows.map((r) => ({
            businessId: activeBiz.id,
            ownerId,
            expenseCategory: r.expenseCategory,
            amount: r.amount,
            date: r.date,
            description: r.description,
            ...(r.paymentMethod ? { paymentMethod: r.paymentMethod } : {}),
            source: 'csv' as const,
            dedupeKey: r.dedupeKey,
            isSample: false,
          })),
        );
        parts.push(`${expenseRows.length} expense record(s)`);
      }

      if (inventoryRows.length > 0) {
        await addInventoryRecordsBatch(
          inventoryRows.map((r) => ({
            businessId: activeBiz.id,
            ownerId,
            productName: r.productName,
            availableStock: r.availableStock,
            minimumStockLevel: r.minimumStockLevel,
            reorderQuantity: r.reorderQuantity,
            productCategory: r.productCategory,
            isSample: false,
          })),
        );
        parts.push(`${inventoryRows.length} inventory item(s)`);
      }

      const timestamp = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      setLastImportSummary({ fileName: csvAnalysis.fileName, count: totalToImport, timestamp });
      setSessionImportHistory((prev) => [
        {
          id: `imp-${Date.now()}`,
          timestamp,
          fileName: csvAnalysis.fileName,
          datasetLabel: datasetTypeLabel(csvAnalysis.datasetType),
          recordCount: totalToImport,
          source: 'csv',
          status: 'Imported',
        },
        ...prev,
      ]);

      await onRefresh();
      const dupMsg = csvAnalysis.duplicateRows.length > 0 ? ` (${csvAnalysis.duplicateRows.length} duplicate(s) skipped)` : '';
      setStatusMsg(`Imported ${parts.join(', ')}${dupMsg}. All analytics and charts are up to date.`);
      setCsvAnalysis(null);
      setRawCsvPayload(null);
      setShowMappingEditor(false);
      setAiNarrative(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Database import failed. No records were marked imported.');
    } finally {
      setImportingCsv(false);
    }
  };

  // ---------- MANUAL EXPENSE ENTRY / EDIT / DELETE ----------
  const handleAddManualExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz) return;
    const amount = Number(expenseForm.amount);
    if (!expenseForm.date || !Number.isFinite(amount) || amount <= 0) {
      setErrorMsg('Enter a valid expense date and amount greater than ₹0.');
      return;
    }
    setSavingExpense(true);
    setErrorMsg('');
    try {
      const dedupeKey = buildExpenseDedupeKey({
        businessId: activeBiz.id,
        date: expenseForm.date,
        expenseCategory: expenseForm.expenseCategory,
        amount,
        description: expenseForm.description.trim(),
      });
      await addExpenseRecordsBatch([
        {
          businessId: activeBiz.id,
          ownerId,
          expenseCategory: expenseForm.expenseCategory,
          amount: Number(amount.toFixed(2)),
          date: expenseForm.date,
          description: expenseForm.description.trim(),
          paymentMethod: expenseForm.paymentMethod,
          source: 'manual',
          dedupeKey,
          isSample: false,
        },
      ]);
      setExpenseForm((prev) => ({ ...prev, description: '', amount: '' }));
      setShowExpenseModal(false);
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg(`Added ${expenseForm.expenseCategory} expense (${formatINR(amount)}). Net profit and charts updated.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleSaveExpenseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExpense) return;
    const amount = Number(editExpenseForm.amount);
    if (!editExpenseForm.date || !editExpenseForm.expenseCategory.trim() || !Number.isFinite(amount) || amount <= 0) {
      setErrorMsg('Enter a valid date, category, and amount greater than ₹0.');
      return;
    }
    try {
      const dedupeKey = buildExpenseDedupeKey({
        businessId: editingExpense.businessId,
        date: editExpenseForm.date,
        expenseCategory: editExpenseForm.expenseCategory.trim(),
        amount,
        description: editExpenseForm.description.trim(),
      });
      await updateExpenseRecord(editingExpense.id, {
        date: editExpenseForm.date,
        expenseCategory: editExpenseForm.expenseCategory.trim(),
        description: editExpenseForm.description.trim(),
        amount: Number(amount.toFixed(2)),
        paymentMethod: editExpenseForm.paymentMethod.trim() || 'Other',
        dedupeKey,
      });
      setEditingExpense(null);
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg('Expense updated and profitability recalculated.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update expense.');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setDeletingExpenseId(id);
    setErrorMsg('');
    try {
      await deleteExpenseRecord(id);
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg('Expense deleted and financial totals recalculated.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setDeletingExpenseId(null);
    }
  };

  // ---------- EDIT / DELETE SALE ----------
  const handleSaveSaleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSale) return;
    const qty = Number(editSaleForm.quantitySold);
    const price = Number(editSaleForm.sellingPrice);
    const rev = Number(editSaleForm.totalRevenue) || qty * price;
    if (!editSaleForm.date || !editSaleForm.productName.trim() || qty <= 0 || rev <= 0) {
      setErrorMsg('Enter valid sale date, product name, quantity, and revenue.');
      return;
    }
    try {
      const dedupeKey = buildSalesDedupeKey({
        businessId: editingSale.businessId,
        date: editSaleForm.date,
        productName: editSaleForm.productName.trim(),
        quantitySold: qty,
        sellingPrice: price,
        totalRevenue: rev,
        customerName: editSaleForm.customerName.trim() || undefined,
      });
      await updateSalesRecord(editingSale.id, {
        date: editSaleForm.date,
        productName: editSaleForm.productName.trim(),
        quantitySold: qty,
        sellingPrice: price,
        totalRevenue: rev,
        customerName: editSaleForm.customerName.trim(),
        dedupeKey,
      });
      setEditingSale(null);
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg('Sales transaction updated and analytics refreshed.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update sales record.');
    }
  };

  const handleDeleteSale = async (id: string) => {
    setDeletingSaleId(id);
    setErrorMsg('');
    try {
      await deleteSalesRecord(id);
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg('Sales transaction removed and analytics refreshed.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete sales record.');
    } finally {
      setDeletingSaleId(null);
    }
  };

  // ---------- INLINE PRODUCT COST UPDATE ----------
  const handleSaveInlineCost = async (row: UnifiedProductPerformanceRow) => {
    if (!activeBiz) return;
    const draft = costDrafts[row.productName];
    const parsedCost = Number(draft);
    if (draft === undefined || draft.trim() === '' || !Number.isFinite(parsedCost) || parsedCost < 0) {
      setErrorMsg(`Enter a valid unit cost (₹0 or higher) for "${row.productName}".`);
      return;
    }
    setSavingCostProduct(row.productName);
    setErrorMsg('');
    try {
      await upsertProductCostRows({
        businessId: activeBiz.id,
        businessName: activeBiz.name,
        businessLocation: activeBiz.location,
        ownerId,
        existingProducts: activeProducts,
        rows: [
          {
            productName: row.productName,
            sellingPriceINR: row.sellingPrice > 0 ? row.sellingPrice : parsedCost,
            estimatedExpenseINR: parsedCost,
          },
        ],
      });
      setCostDrafts((prev) => {
        const next = { ...prev };
        delete next[row.productName];
        return next;
      });
      setAiNarrative(null);
      await onRefresh();
      setStatusMsg(`Updated unit cost for "${row.productName}" to ${formatINR(parsedCost)}. COGS and Net Profit recalculated.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit cost.');
    } finally {
      setSavingCostProduct(null);
    }
  };

  // ---------- QUICK INVENTORY ----------
  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBiz || !inventoryForm.productName.trim()) return;
    setSavingInventory(true);
    setErrorMsg('');
    try {
      await addInventoryRecordsBatch([
        {
          businessId: activeBiz.id,
          ownerId,
          productName: inventoryForm.productName.trim(),
          availableStock: Math.max(0, Number(inventoryForm.availableStock) || 0),
          minimumStockLevel: Math.max(0, Number(inventoryForm.minimumStockLevel) || 0),
          reorderQuantity: Math.max(0, Number(inventoryForm.reorderQuantity) || 0),
          productCategory: inventoryForm.productCategory.trim() || 'General',
          isSample: false,
        },
      ]);
      setInventoryForm((prev) => ({ ...prev, productName: '' }));
      await onRefresh();
      setStatusMsg('Inventory record saved.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save inventory record.');
    } finally {
      setSavingInventory(false);
    }
  };

  // ---------- AI BUSINESS INSIGHTS ----------
  const handleGenerateAiInsights = async () => {
    if (!activeBiz) return;
    setAiLoading(true);
    setErrorMsg('');
    try {
      const response = await fetch('/api/biztwin/business-recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: activeBiz.name,
          products: activeProducts,
          salesRecords: bizSalesRecords,
          expenseRecords: bizExpenseRecords,
          inventoryRecords: bizInventoryRecords,
          searchEvents,
          viewEvents,
          contactEvents,
          startDate: effectiveStartDate || undefined,
          endDate: effectiveEndDate || undefined,
        }),
      });
      const payload = (await response.json()) as {
        insufficientData?: boolean;
        message?: string;
        aiNarrative?: NarrativeOutput | null;
        error?: string;
      };
      if (!response.ok || payload.error) {
        throw new Error(payload.error || 'Failed to generate AI business insights.');
      }
      if (payload.insufficientData) {
        setStatusMsg(payload.message || 'Upload business data first to generate AI insights.');
        setAiNarrative(null);
      } else if (payload.aiNarrative) {
        setAiNarrative(payload.aiNarrative);
        await saveAiPrediction({
          businessId: activeBiz.id,
          ownerId,
          analysisType: 'unified-business-intelligence',
          summary: payload.aiNarrative.executiveSummary.slice(0, 900),
        });
        setStatusMsg('AI business insights generated from your verified records.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reach AI insights service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleLoadCustomerDemand = async () => {
    if (!activeBiz) return;
    setDemandLoading(true);
    try {
      const response = await fetch('/api/biztwin/customer-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: activeBiz.name,
          products: activeProducts,
          searchEvents,
          viewEvents,
          contactEvents,
          salesRecords: bizSalesRecords,
          inventoryRecords: bizInventoryRecords,
          startDate: effectiveStartDate || undefined,
          endDate: effectiveEndDate || undefined,
        }),
      });
      const data = (await response.json()) as DemandApiResponse;
      if (response.ok) setDemandData(data);
    } finally {
      setDemandLoading(false);
    }
  };

  const handleTabSelect = (tab: BizTwinTab) => {
    setActiveTab(tab);
    if (tab === 'analytics' && !demandData) {
      void handleLoadCustomerDemand();
    }
  };

  const toggleProductSort = (key: ProductSortKey) => {
    if (productSort === key) {
      setProductSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setProductSort(key);
      setProductSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  if (businesses.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
          <BarChart3 className="w-5 h-5" />
        </div>
        <h2 className="font-display font-semibold text-lg text-[#0F172A]">Create a business profile first</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Add your shop details under Business Profile to unlock BizTwin AI Business Intelligence.
        </p>
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
          >
            Set Up Business Profile
          </button>
        )}
      </div>
    );
  }

  const fo = analytics.financialOverview;
  const sa = analytics.salesAnalytics;
  const ea = analytics.expenseAnalytics;
  const pa = analytics.profitAnalytics;
  const periodLabel = getPeriodLabel(dateWindow, effectiveStartDate, effectiveEndDate);

  // Reusable delta indicator (shown ONLY when historical data exists)
  const renderDelta = (pct: number | null | undefined, invertPositive = false) => {
    if (pct === null || pct === undefined) return null;
    const isGood = invertPositive ? pct <= 0 : pct >= 0;
    return (
      <span className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${isGood ? 'text-emerald-700' : 'text-orange-600'}`}>
        {pct >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
        {pct >= 0 ? '+' : ''}
        {pct}% vs prior
      </span>
    );
  };

  // Reusable compact Date Range Filter bar
  const renderDateFilterBar = (showYearly = true) => {
    const options: { id: DateWindow; label: string }[] = [
      { id: '7d', label: '7 Days' },
      { id: '30d', label: '30 Days' },
      { id: 'this_month', label: 'Monthly' },
      ...(showYearly ? [{ id: '1y' as DateWindow, label: 'Yearly' }] : []),
      { id: 'all', label: 'All Time' },
      { id: 'custom', label: 'Custom' },
    ];
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDateWindow(opt.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                dateWindow === opt.id
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {dateWindow === 'custom' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              aria-label="Start date"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[#0F172A] text-xs"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              aria-label="End date"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[#0F172A] text-xs"
            />
          </div>
        )}
      </div>
    );
  };

  // Reusable Universal CSV Upload Card
  const renderCsvUploadCard = () => (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        handleFileInput(e.dataTransfer.files?.[0]);
      }}
      className={`bg-white border rounded-xl p-5 transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
        dragActive ? 'border-[#2563EB] bg-blue-50/40' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display font-semibold text-sm text-[#0F172A]">Your Business Data</h3>
              {lastImportSummary && (
                <span className="text-xs text-emerald-700 tabular-nums">
                  · Last import: {lastImportSummary.count} records ({lastImportSummary.fileName})
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 max-w-xl">
              Upload your business data and let BizTwin AI turn it into actionable insights. Drop a Sales, Expense, Product, Inventory, or mixed CSV — columns are detected automatically.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={analyzingCsv}
            onClick={() => universalCsvRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {analyzingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {analyzingCsv ? 'Analyzing CSV…' : 'Browse Files'}
          </button>
          <button
            type="button"
            onClick={() => downloadCsvFile('sample-sales.csv', SALES_CSV_TEMPLATE)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-[#0F172A] border border-slate-200 rounded-lg bg-white hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Sample CSV
          </button>
        </div>
      </div>

      {/* Inline AI CSV Mapping Preview & Confirmation */}
      {csvAnalysis && (
        <div className="mt-5 pt-5 border-t border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#0F172A]">
                {csvAnalysis.fileName} — {datasetTypeLabel(csvAnalysis.datasetType)}
              </p>
              <p className="text-xs text-slate-600">
                {csvAnalysis.summaryNote}
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span>
                  {csvAnalysis.mappingSource === 'ai'
                    ? 'AI semantic match'
                    : csvAnalysis.mappingSource === 'manual_override'
                      ? 'Confirmed mapping'
                      : 'Auto-detected'}
                </span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span className={csvAnalysis.confidence === 'high' ? 'text-emerald-700 font-medium' : 'text-orange-600 font-medium'}>
                  {csvAnalysis.confidence} confidence
                </span>
              </p>
              {csvAnalysis.aiNote && <p className="text-xs text-orange-600">{csvAnalysis.aiNote}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowMappingEditor((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {showMappingEditor ? 'Hide Mapping' : 'Edit Mapping'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvAnalysis(null);
                  setRawCsvPayload(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Dismiss preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs tabular-nums py-3 border-y border-slate-100">
            <div>
              <p className="text-slate-500">Total Rows</p>
              <p className="font-mono font-semibold text-sm text-[#0F172A]">{csvAnalysis.totalRows}</p>
            </div>
            <div>
              <p className="text-slate-500">Sales</p>
              <p className="font-mono font-semibold text-sm text-[#2563EB]">{csvAnalysis.extracted.salesRows.length}</p>
            </div>
            <div>
              <p className="text-slate-500">Expenses</p>
              <p className="font-mono font-semibold text-sm text-orange-600">{csvAnalysis.extracted.expenseRows.length}</p>
            </div>
            <div>
              <p className="text-slate-500">Product Costs</p>
              <p className="font-mono font-semibold text-sm text-emerald-700">{csvAnalysis.extracted.productCostRows.length}</p>
            </div>
            <div>
              <p className="text-slate-500">Inventory</p>
              <p className="font-mono font-semibold text-sm text-slate-700">{csvAnalysis.extracted.inventoryRows.length}</p>
            </div>
            <div>
              <p className="text-slate-500">Dup. / Invalid</p>
              <p className="font-mono font-semibold text-sm text-slate-600">
                {csvAnalysis.duplicateRows.length} / {csvAnalysis.invalidRows.length}
              </p>
            </div>
          </div>

          {showMappingEditor && (
            <div className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#0F172A]">Confirm Column Mapping</p>
                  <p className="text-xs text-slate-500">Adjust any mismatched column before importing.</p>
                </div>
                <select
                  value={draftDatasetType}
                  onChange={(e) => setDraftDatasetType(e.target.value as UniversalDatasetType)}
                  aria-label="Dataset type"
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-[#0F172A]"
                >
                  <option value="sales">Sales CSV</option>
                  <option value="expenses">Expenses CSV</option>
                  <option value="product_costs">Product Cost CSV</option>
                  <option value="inventory">Inventory CSV</option>
                  <option value="mixed">Mixed Business CSV</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {CANONICAL_FIELD_META.map((field) => {
                  const isUncertain = csvAnalysis.uncertainFields.includes(field.key);
                  const currentVal = draftMapping[field.key] ?? '';
                  if (
                    !currentVal &&
                    !isUncertain &&
                    !['date', 'productName', 'quantity', 'unitPrice', 'totalAmount', 'costPrice', 'expenseAmount', 'expenseCategory', 'expenseDescription', 'paymentMethod'].includes(field.key)
                  ) {
                    return null;
                  }
                  return (
                    <label key={field.key} className="block space-y-1 text-xs">
                      <span className={`font-medium ${isUncertain ? 'text-orange-700' : 'text-slate-700'}`}>
                        {field.label} {isUncertain ? '(confirm)' : ''}
                      </span>
                      <select
                        value={currentVal}
                        onChange={(e) =>
                          setDraftMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value || null,
                          }))
                        }
                        className={`w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs text-[#0F172A] ${
                          isUncertain ? 'border-orange-300' : 'border-slate-200'
                        }`}
                      >
                        <option value="">Not in file</option>
                        {csvAnalysis.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={analyzingCsv}
                  onClick={handleReapplyMapping}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-xs font-semibold text-[#0F172A] rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  {analyzingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Re-apply Mapping
                </button>
              </div>
            </div>
          )}

          {(csvAnalysis.missingInfo.length > 0 ||
            csvAnalysis.warnings.length > 0 ||
            csvAnalysis.invalidRows.length > 0 ||
            Boolean(csvAnalysis.unmappedHeaders && csvAnalysis.unmappedHeaders.length > 0) ||
            Boolean(csvAnalysis.skippedUnpaidCount && csvAnalysis.skippedUnpaidCount > 0)) && (
            <div className="space-y-1 text-xs">
              {Boolean(csvAnalysis.skippedUnpaidCount && csvAnalysis.skippedUnpaidCount > 0) && (
                <p className="text-orange-700">
                  Excluded {csvAnalysis.skippedUnpaidCount} unpaid/pending/cancelled invoice row(s) from received revenue.
                </p>
              )}
              {csvAnalysis.unmappedHeaders && csvAnalysis.unmappedHeaders.length > 0 && (
                <p className="text-slate-500">
                  Unmapped columns ignored: <span className="font-medium text-slate-700">{csvAnalysis.unmappedHeaders.join(', ')}</span>
                </p>
              )}
              {csvAnalysis.missingInfo.map((m, i) => (
                <p key={`m-${i}`} className="text-orange-700">Note: {m}</p>
              ))}
              {csvAnalysis.warnings.slice(0, 5).map((w, i) => (
                <p key={`w-${i}`} className="text-slate-600">Warning: {w}</p>
              ))}
              {csvAnalysis.invalidRows.slice(0, 3).map((inv, i) => (
                <p key={`e-${i}`} className="text-rose-700">Row {inv.rowNumber}: {inv.message}</p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCsvAnalysis(null);
                setRawCsvPayload(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                importingCsv ||
                csvAnalysis.extracted.salesRows.length +
                  csvAnalysis.extracted.expenseRows.length +
                  csvAnalysis.extracted.productCostRows.length +
                  csvAnalysis.extracted.inventoryRows.length ===
                  0
              }
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {importingCsv ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {importingCsv ? 'Importing…' : 'Confirm & Import'}
            </button>
          </div>
        </div>
      )}
    </section>
  );

  // Reusable Product Performance Table
  const renderProductTable = (limit?: number, showInlineCostControls = true) => {
    const rows = limit ? sortedProductRows.slice(0, limit) : showAllProducts ? sortedProductRows : sortedProductRows.slice(0, 12);
    if (rows.length === 0) {
      return (
        <div className="p-8 text-center text-xs text-slate-500">
          Upload a sales or product CSV to see product performance, cost, profit, and margin.
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-4 font-medium">
                <button type="button" onClick={() => toggleProductSort('name')} className="hover:text-[#0F172A] cursor-pointer whitespace-nowrap">
                  Product Name {productSort === 'name' ? (productSortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                <button type="button" onClick={() => toggleProductSort('qty')} className="hover:text-[#0F172A] cursor-pointer">
                  Qty Sold {productSort === 'qty' ? (productSortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                <button type="button" onClick={() => toggleProductSort('revenue')} className="hover:text-[#0F172A] cursor-pointer">
                  Revenue {productSort === 'revenue' ? (productSortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Product Cost</th>
              <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                <button type="button" onClick={() => toggleProductSort('profit')} className="hover:text-[#0F172A] cursor-pointer">
                  Profit {productSort === 'profit' ? (productSortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">
                <button type="button" onClick={() => toggleProductSort('margin')} className="hover:text-[#0F172A] cursor-pointer">
                  Margin {productSort === 'margin' ? (productSortDir === 'asc' ? '↑' : '↓') : ''}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {rows.map((row) => {
              const draftVal = costDrafts[row.productName];
              const isEditingCost = draftVal !== undefined && showInlineCostControls;
              const profitVal = row.quantitySold > 0 ? row.totalProfit : row.profitPerUnit;
              return (
                <tr key={row.productName} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#0F172A] truncate max-w-[200px]" title={row.productName}>
                      {row.productName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      <span>{formatINR(row.sellingPrice)}/unit</span>
                      {row.status === 'missing_cost' && <span className="text-orange-600"> · Cost missing</span>}
                      {row.status === 'loss' && <span className="text-rose-600"> · Loss</span>}
                      {row.status === 'low_margin' && <span className="text-orange-600"> · Low margin</span>}
                      {row.status === 'catalog_only' && <span> · Catalog only</span>}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700">{row.quantitySold}</td>
                  <td className="py-3 px-3 text-right font-mono font-medium text-[#0F172A]">{formatINR(row.totalRevenue)}</td>
                  <td className="py-3 px-3 text-right">
                    {isEditingCost ? (
                      <div className="inline-flex items-center gap-1 justify-end">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draftVal}
                          onChange={(e) => setCostDrafts((prev) => ({ ...prev, [row.productName]: e.target.value }))}
                          placeholder="₹"
                          aria-label={`Cost price for ${row.productName}`}
                          className="w-20 px-2 py-1 text-right font-mono border border-[#2563EB] rounded-md bg-white text-[#0F172A]"
                        />
                        <button
                          type="button"
                          disabled={savingCostProduct === row.productName}
                          onClick={() => handleSaveInlineCost(row)}
                          className="p-1 bg-[#2563EB] text-white rounded-md hover:bg-blue-700 cursor-pointer"
                          title="Save cost"
                        >
                          {savingCostProduct === row.productName ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCostDrafts((prev) => {
                              const next = { ...prev };
                              delete next[row.productName];
                              return next;
                            })
                          }
                          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : showInlineCostControls ? (
                      <button
                        type="button"
                        onClick={() =>
                          setCostDrafts((prev) => ({
                            ...prev,
                            [row.productName]: row.costPrice !== null ? String(row.costPrice) : '',
                          }))
                        }
                        className={`font-mono hover:underline cursor-pointer ${
                          row.hasCostPrice ? 'text-slate-700' : 'text-[#2563EB] font-medium'
                        }`}
                        title="Click to edit unit cost"
                      >
                        {row.hasCostPrice && row.costPrice !== null ? formatINR(row.costPrice) : '+ Add cost'}
                      </button>
                    ) : (
                      <span className="font-mono text-slate-700">
                        {row.totalProductCost !== null ? formatINR(row.totalProductCost) : row.costPrice !== null ? `${formatINR(row.costPrice)}/u` : '—'}
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-3 px-3 text-right font-mono font-medium ${
                      profitVal === null ? 'text-slate-400' : profitVal >= 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {!row.hasCostPrice ? '—' : row.quantitySold > 0 && row.totalProfit !== null ? formatINR(row.totalProfit) : `${formatINR(row.profitPerUnit ?? 0)}/u`}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono ${
                      row.profitMarginPct === null ? 'text-slate-400' : row.profitMarginPct >= 15 ? 'text-emerald-700 font-medium' : row.profitMarginPct >= 0 ? 'text-orange-600' : 'text-rose-600 font-medium'
                    }`}
                  >
                    {row.profitMarginPct !== null ? `${row.profitMarginPct}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  // Reusable grouping toggle (Auto / Daily / Weekly / Monthly)
  const renderComparisonGroupingToggle = () => (
    <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg text-xs">
      {(['auto', 'daily', 'weekly', 'monthly'] as const).map((g) => (
        <button
          key={g}
          type="button"
          onClick={() => setComparisonGrouping(g)}
          className={`px-2.5 py-1 font-medium rounded-md capitalize cursor-pointer whitespace-nowrap ${
            comparisonGrouping === g
              ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
              : 'text-slate-600 hover:text-[#0F172A]'
          }`}
        >
          {g === 'auto' ? `Auto (${analytics.recommendedGrouping})` : g}
        </button>
      ))}
    </div>
  );

  // Reusable Revenue vs Expenses side-by-side BarChart
  const renderRevenueVsExpensesChart = (compact = false) => (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-base text-[#0F172A]">Revenue vs Expenses</h3>
          <p className="text-xs text-slate-500">
            Side-by-side comparison ({effectiveComparisonGrouping}, {periodLabel}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {renderComparisonGroupingToggle()}
          {!compact && renderDateFilterBar(true)}
        </div>
      </div>
      {activeComparisonSeries.length === 0 ? (
        <div className="h-[280px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-center px-4">
          <BarChart3 className="w-6 h-6 text-slate-400" />
          <p>Upload sales or expense data to visualize Revenue vs Expenses.</p>
        </div>
      ) : (
        <>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeComparisonSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={60} />
                <Tooltip
                  formatter={(val: unknown) => formatINR(Number(val))}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '10px',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                {analytics.dataReadiness.hasSales && (
                  <Bar dataKey="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={44} />
                )}
                {(analytics.dataReadiness.hasExpenses || fo.effectiveCOGS > 0) && (
                  <Bar dataKey="Expenses" fill="#EA580C" radius={[4, 4, 0, 0]} maxBarSize={44} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {analytics.dataScenario === 'sales_only' && (
            <p className="text-xs text-orange-700 bg-orange-50/70 border border-orange-200/80 rounded-lg px-3.5 py-2">
              Upload your expense data to calculate net profit and compare sales with expenses.
            </p>
          )}
          {analytics.dataScenario === 'expenses_only' && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
              Showing actual recorded expenses only. Upload sales data to compare revenue against expenses.
            </p>
          )}
        </>
      )}
    </section>
  );

  // Reusable Profit Trend LineChart (connectNulls={false} — never fabricates missing periods)
  const renderProfitTrendChart = () => (
    <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-semibold text-base text-[#0F172A]">Profit Trend</h3>
          <p className="text-xs text-slate-500">
            Gross profit and net profit over time ({effectiveComparisonGrouping}).
          </p>
        </div>
        {fo.netProfitStatus === 'estimated' && (
          <span className="text-[11px] font-medium text-orange-700">Estimated (partial/missing COGS)</span>
        )}
      </div>
      {!hasAnyProfitTrendPoint ? (
        <div className="h-[260px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-center px-6">
          <TrendingUp className="w-6 h-6 text-slate-400" />
          <p>
            {analytics.dataScenario === 'sales_only'
              ? 'Upload your expense data to calculate net profit and add product cost prices for gross profit.'
              : analytics.dataScenario === 'expenses_only'
                ? 'Revenue and profit are unavailable until you upload sales data.'
                : 'Upload sales, product cost, or expense data to track profit trends.'}
          </p>
        </div>
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={activeComparisonSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
              <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={60} />
              <Tooltip
                formatter={(val: unknown) => (val === null || val === undefined ? 'Unavailable' : formatINR(Number(val)))}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '10px',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
              {fo.grossProfitStatus !== 'unavailable' && (
                <Line
                  type="monotone"
                  dataKey="grossProfit"
                  name="Gross Profit"
                  stroke="#2563EB"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              )}
              {fo.netProfitStatus !== 'unavailable' && (
                <Line
                  type="monotone"
                  dataKey="netProfit"
                  name={fo.netProfitStatus === 'estimated' ? 'Net Profit (Est.)' : 'Net Profit'}
                  stroke="#16A34A"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );

  // Reusable Expense Breakdown Doughnut Chart
  const renderExpenseBreakdownCard = (showCta = true) => (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div>
        <h3 className="font-display font-semibold text-base text-[#0F172A]">Expense Breakdown</h3>
        <p className="text-xs text-slate-500">Share of recorded spend by category ({periodLabel}).</p>
      </div>
      {ea.categoryBreakdown.length === 0 ? (
        <div className="h-[240px] flex flex-col items-center justify-center gap-3 text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <p>No operating expenses recorded yet.</p>
          {showCta && (
            <button
              type="button"
              onClick={() => {
                setExpenseModalMode('manual');
                setShowExpenseModal(true);
              }}
              className="px-3.5 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              Log First Expense
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ea.categoryBreakdown}
                  dataKey="amount"
                  nameKey="category"
                  innerRadius={56}
                  outerRadius={86}
                  paddingAngle={2}
                >
                  {ea.categoryBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={EXPENSE_CHART_COLORS[idx % EXPENSE_CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2.5 text-xs tabular-nums">
            {ea.categoryBreakdown.slice(0, 6).map((cat, idx) => (
              <div key={cat.category} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700 truncate font-medium">{cat.category}</span>
                  <span className="font-mono text-[#0F172A] shrink-0">
                    {formatINRCompact(cat.amount)} · {cat.sharePct}%
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, cat.sharePct)}%`,
                      backgroundColor: EXPENSE_CHART_COLORS[idx % EXPENSE_CHART_COLORS.length],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );

  // Reusable Data Status & Import History Card
  const renderDataStatusFooter = () => (
    <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs tabular-nums">
          <div className="flex items-center gap-2 text-[#0F172A] font-semibold">
            <Database className="w-4 h-4 text-[#2563EB]" />
            <span>Data Status</span>
          </div>
          <span className="text-slate-600">
            Last activity:{' '}
            <strong className="font-medium text-[#0F172A]">
              {lastImportSummary ? lastImportSummary.timestamp : dataStatus.latestDate ? formatReadableDate(dataStatus.latestDate) : 'No imports yet'}
            </strong>
          </span>
          <span className="text-slate-600">
            Records: <strong className="font-mono font-medium text-[#0F172A]">{dataStatus.totalSavedRecords}</strong>
          </span>
          <span className="text-slate-600">
            Source: <strong className="font-medium text-[#0F172A]">{dataStatus.sourceSummary}</strong>
          </span>
          <span className="text-slate-600">
            Status:{' '}
            <strong className={`font-medium ${dataStatus.totalSavedRecords > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
              {dataStatus.totalSavedRecords > 0 ? 'Synced' : 'Awaiting upload'}
            </strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowImportHistory((v) => !v)}
          className="text-xs font-semibold text-[#2563EB] hover:text-blue-800 cursor-pointer whitespace-nowrap self-start md:self-auto"
        >
          {showImportHistory ? 'Hide import history' : 'View import history'}
        </button>
      </div>

      {showImportHistory && (
        <div className="pt-3 border-t border-slate-100 space-y-2">
          {dataStatus.derivedHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No CSV imports recorded yet. Upload a CSV above to begin tracking imports.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Time / Date</th>
                    <th className="py-2 pr-4 font-medium">Source / File</th>
                    <th className="py-2 pr-4 font-medium">Type</th>
                    <th className="py-2 pr-4 font-medium text-right">Records</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {dataStatus.derivedHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-4 text-slate-600">{h.timestamp}</td>
                      <td className="py-2 pr-4 font-medium text-[#0F172A]">{h.fileName}</td>
                      <td className="py-2 pr-4 text-slate-600">{h.datasetLabel}</td>
                      <td className="py-2 pr-4 text-right font-mono text-[#0F172A]">{h.recordCount}</td>
                      <td className="py-2 text-right font-medium text-emerald-700">{h.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            <button type="button" onClick={() => handleTabSelect('sales')} className="text-[#2563EB] hover:underline cursor-pointer">
              Review Sales ({bizSalesRecords.length})
            </button>
            <button type="button" onClick={() => handleTabSelect('expenses')} className="text-[#2563EB] hover:underline cursor-pointer">
              Review Expenses ({bizExpenseRecords.length})
            </button>
            <button type="button" onClick={() => handleTabSelect('products')} className="text-[#2563EB] hover:underline cursor-pointer">
              Review Products ({activeProducts.length})
            </button>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      {/* Hidden file inputs */}
      <input
        ref={universalCsvRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          handleFileInput(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={modalExpenseCsvRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          handleFileInput(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* ================================================================ */}
      {/* 1. COMPACT TOP NAVIGATION HEADER                                 */}
      {/* ================================================================ */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="font-display font-bold text-sm sm:text-base text-[#0F172A] tracking-tight truncate">
              BizTwin AI
            </p>
            <p className="text-[11px] text-slate-500 truncate hidden sm:block">
              Business Intelligence Platform
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Business Name / Switcher */}
          {businesses.length > 1 ? (
            <select
              value={activeBiz?.id ?? ''}
              onChange={(e) => {
                setSelectedBusinessId(e.target.value);
                setAiNarrative(null);
                setCsvAnalysis(null);
              }}
              aria-label="Select business"
              className="hidden md:block px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-[#0F172A] max-w-[180px]"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="hidden md:inline-block text-xs font-medium text-slate-600 max-w-[180px] truncate">
              {activeBiz?.name}
            </span>
          )}

          {/* Notifications Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowNotifications((v) => !v)}
              aria-label="Business alerts"
              className="relative w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {realAlerts.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-orange-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {realAlerts.length}
                </span>
              )}
            </button>
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A]">Data Alerts</span>
                  <button type="button" onClick={() => setShowNotifications(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {realAlerts.length === 0 ? (
                    <p className="px-4 py-6 text-xs text-slate-500 text-center">No active data alerts right now.</p>
                  ) : (
                    realAlerts.map((alert) => (
                      <div key={alert.id} className="px-4 py-3 space-y-1">
                        <p className="text-xs font-semibold text-[#0F172A]">{alert.title}</p>
                        <p className="text-[11px] text-slate-500">{alert.detail}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            handleTabSelect(alert.targetTab);
                          }}
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {alert.actionLabel}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Account Settings */}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Account settings & business profile"
              aria-label="Account settings"
              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {/* User Profile */}
          <div className="flex items-center gap-2 pl-1">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {getInitials(ownerName, ownerEmail)}
            </div>
            <span className="hidden lg:inline-block text-xs font-medium text-[#0F172A] max-w-[120px] truncate">
              {ownerName || ownerEmail?.split('@')[0] || 'Owner'}
            </span>
          </div>
        </div>
      </header>

      {/* ================================================================ */}
      {/* 2. HORIZONTAL TAB NAVIGATION BAR (DIRECTLY BELOW HEADER)         */}
      {/* ================================================================ */}
      <nav
        aria-label="BizTwin AI sections"
        className="bg-white border-b border-slate-200 px-3 sm:px-6 overflow-x-auto"
      >
        <div className="flex items-center gap-1 sm:gap-2 min-w-max">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabSelect(tab.id)}
                className={`relative inline-flex items-center gap-2 px-3.5 py-3 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#2563EB] bg-blue-50/60'
                    : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#2563EB]' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#2563EB] rounded-t-full"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ================================================================ */}
      {/* MAIN CONTENT VIEWPORT                                            */}
      {/* ================================================================ */}
      <div className="p-4 sm:p-6 space-y-6">
        {/* Global Status / Error Notifications */}
        {errorMsg && (
          <div className="flex items-start justify-between gap-3 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg('')} className="text-rose-600 hover:text-rose-900 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {statusMsg && (
          <div className="flex items-start justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
            <button type="button" onClick={() => setStatusMsg('')} className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Mobile business selector if multiple businesses */}
        {businesses.length > 1 && (
          <div className="md:hidden">
            <select
              value={activeBiz?.id ?? ''}
              onChange={(e) => {
                setSelectedBusinessId(e.target.value);
                setAiNarrative(null);
                setCsvAnalysis(null);
              }}
              aria-label="Select business"
              className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-[#0F172A]"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Always show staged CSV mapping confirmation if user switched tabs mid-import */}
        {activeTab !== 'overview' && csvAnalysis && renderCsvUploadCard()}

        {/* ============================================================== */}
        {/* TAB 1: OVERVIEW                                                */}
        {/* ============================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Welcome Section */}
            <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display font-bold text-2xl text-[#0F172A] tracking-tight">
                  {getGreeting()}
                </h2>
                <p className="text-sm text-slate-600">
                  Here&apos;s your business performance at a glance.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span className="font-medium text-[#0F172A]">{activeBiz?.name}</span>
                <span aria-hidden="true">·</span>
                <span>{periodLabel}</span>
              </div>
            </section>

            {/* Universal CSV Upload Section */}
            {renderCsvUploadCard()}

            {/* Four Primary Financial Summary Cards */}
            <section className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Total Revenue */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">Total Revenue</span>
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono font-bold text-2xl text-[#0F172A] tabular-nums">
                      {fo.revenueStatus === 'unavailable' ? '—' : formatINR(fo.totalRevenue)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{fo.revenueStatus === 'unavailable' ? 'Upload sales data' : statusLabelText(fo.revenueStatus)}</span>
                      {renderDelta(previousComparison?.revenuePct)}
                    </div>
                  </div>
                </div>

                {/* 2. Total Expenses */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">Total Expenses</span>
                    <div className="w-8 h-8 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center">
                      <Receipt className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono font-bold text-2xl text-[#0F172A] tabular-nums">
                      {!analytics.dataReadiness.hasExpenses
                        ? fo.effectiveCOGS > 0
                          ? formatINR(fo.effectiveCOGS)
                          : '—'
                        : analytics.dataScenario === 'expenses_only'
                          ? formatINR(ea.totalRecordedExpenses)
                          : formatINR(fo.totalExpensesCombined)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="tabular-nums">
                        {!analytics.dataReadiness.hasExpenses
                          ? fo.effectiveCOGS > 0
                            ? 'COGS only · Upload expense CSV for OpEx'
                            : 'Upload expense data'
                          : fo.cogsSource === 'product_cost'
                            ? `COGS ${formatINRCompact(fo.effectiveCOGS)} (unit) · OpEx ${formatINRCompact(fo.totalOperatingExpenses)}`
                            : fo.cogsSource === 'expense_cogs'
                              ? `COGS ${formatINRCompact(fo.effectiveCOGS)} (exp.) · OpEx ${formatINRCompact(fo.totalOperatingExpenses)}`
                              : 'Operating expenses only'}
                      </span>
                      {analytics.dataReadiness.hasExpenses && renderDelta(previousComparison?.expensesPct, true)}
                    </div>
                  </div>
                </div>

                {/* 3. Gross Profit */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">Gross Profit</span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <Wallet className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p
                      className={`font-mono font-bold text-2xl tabular-nums ${
                        fo.grossProfitStatus === 'unavailable'
                          ? 'text-[#0F172A]'
                          : fo.grossProfit >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                      }`}
                    >
                      {fo.grossProfitStatus === 'unavailable' ? '—' : formatINR(fo.grossProfit)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="tabular-nums">
                        {fo.grossProfitStatus === 'unavailable'
                          ? analytics.dataReadiness.hasSales
                            ? 'Add cost prices in Products'
                            : 'Upload sales data'
                          : `${fo.grossMarginPct}% gross margin${fo.grossProfitStatus === 'estimated' ? ' (est.)' : ''}`}
                      </span>
                      {renderDelta(previousComparison?.grossProfitPct)}
                    </div>
                  </div>
                </div>

                {/* 4. Net Profit */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">Net Profit</span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p
                      className={`font-mono font-bold text-2xl tabular-nums ${
                        fo.netProfitStatus === 'unavailable'
                          ? 'text-[#0F172A]'
                          : fo.netProfit >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                      }`}
                    >
                      {fo.netProfitStatus === 'unavailable' ? '—' : formatINR(fo.netProfit)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="tabular-nums">
                        {fo.netProfitStatus === 'unavailable'
                          ? analytics.dataReadiness.hasSales
                            ? 'Upload expense data'
                            : 'Upload sales data'
                          : `${fo.netProfitMarginPct}% net margin${
                              fo.cogsSource === 'none'
                                ? ' · Est. (COGS missing)'
                                : fo.netProfitStatus === 'estimated'
                                  ? ' (est.)'
                                  : ''
                            }`}
                      </span>
                      {renderDelta(previousComparison?.netProfitPct)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Secondary Metrics Row */}
              <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-slate-600 tabular-nums shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <span>
                  Transactions: <strong className="font-mono font-semibold text-[#0F172A]">{fo.totalTransactions}</strong>
                </span>
                <span>
                  Products: <strong className="font-mono font-semibold text-[#0F172A]">{fo.totalProducts}</strong>
                </span>
                <span>
                  Units Sold: <strong className="font-mono font-semibold text-[#0F172A]">{fo.totalUnitsSold}</strong>
                </span>
                <span>
                  Profit Margin:{' '}
                  <strong className="font-mono font-semibold text-[#0F172A]">
                    {fo.netProfitStatus === 'unavailable' ? '—' : `${fo.netProfitMarginPct}%`}
                  </strong>
                </span>
              </div>

              {/* Scenario A: Sales CSV only banner */}
              {analytics.dataScenario === 'sales_only' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-orange-50 border border-orange-200 rounded-xl px-5 py-3.5 text-xs text-orange-900">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                    <span>Upload your expense data to calculate net profit and compare sales with expenses.</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setExpenseModalMode('manual');
                        setShowExpenseModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-orange-600 text-white font-semibold rounded-lg hover:bg-orange-700 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Expense
                    </button>
                    <button
                      type="button"
                      onClick={() => universalCsvRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-orange-300 text-orange-900 font-semibold rounded-lg hover:bg-orange-100/60 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload CSV
                    </button>
                  </div>
                </div>
              )}

              {/* Scenario B: Expenses CSV only banner */}
              {analytics.dataScenario === 'expenses_only' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-50 border border-blue-200 rounded-xl px-5 py-3.5 text-xs text-blue-900">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                    <span>Expense data is active. Revenue and profit remain unavailable until you upload sales data.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => universalCsvRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload Sales CSV
                  </button>
                </div>
              )}

              {/* Double-counting prevented notice */}
              {fo.doubleCountPrevented && (
                <div className="flex items-start gap-2.5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Double-counting prevented: excluded <strong className="font-mono text-[#0F172A]">{formatINR(fo.cogsExpenseTotal)}</strong> in COGS-tagged expense rows from Operating Expenses because catalog unit Cost Prices (<strong className="font-mono text-[#0F172A]">{formatINR(fo.totalProductCost)}</strong>) are already used for COGS.
                  </span>
                </div>
              )}
            </section>

            {/* Primary Dynamic Charts: Revenue vs Expenses + Profit Trend */}
            {renderRevenueVsExpensesChart(false)}
            {renderProfitTrendChart()}

            {/* Top Performing Products + Short AI Business Summary */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">Top Performing Products</h3>
                    <p className="text-xs text-slate-500">Ranked by revenue in the selected period.</p>
                  </div>
                  {pa.unifiedProductRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleTabSelect('products')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-blue-800 cursor-pointer whitespace-nowrap"
                    >
                      View All
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {renderProductTable(5, false)}
              </div>

              {/* Short AI Business Summary */}
              <div className="lg:col-span-5 bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/60 border border-blue-200/80 rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="font-display font-semibold text-base text-[#0F172A] inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#2563EB]" />
                      Your AI Business Assistant
                    </h3>
                    <p className="text-xs text-slate-600">Actionable summary from your real uploaded data.</p>
                  </div>
                </div>

                {aiNarrative?.executiveSummary ? (
                  <p className="text-xs text-[#0F172A] leading-relaxed">{aiNarrative.executiveSummary}</p>
                ) : analytics.insights.length > 0 ? (
                  <ul className="space-y-2.5 text-xs text-slate-700">
                    {analytics.insights.slice(0, 3).map((line, i) => (
                      <li key={i} className="leading-relaxed pb-2.5 border-b border-blue-100/80 last:border-b-0 last:pb-0">
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Upload your sales, expense, or product CSV above to unlock instant profit analysis, cost-saving ideas, and product recommendations.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleGenerateAiInsights}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {aiLoading ? 'Analyzing…' : 'Generate Insights'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabSelect('ai')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Open AI Insights
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </section>

            {/* Recent Transactions */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Recent Transactions</h3>
                  <p className="text-xs text-slate-500">Latest sales and operating expense records.</p>
                </div>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <button type="button" onClick={() => handleTabSelect('sales')} className="text-[#2563EB] hover:underline cursor-pointer">
                    All Sales
                  </button>
                  <button type="button" onClick={() => handleTabSelect('expenses')} className="text-orange-600 hover:underline cursor-pointer">
                    All Expenses
                  </button>
                </div>
              </div>
              {recentTransactions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No transactions recorded yet. Upload a CSV or add an expense to see recent activity.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentTransactions.map((tx) => (
                    <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            tx.kind === 'sale' ? 'bg-blue-50 text-[#2563EB]' : 'bg-orange-50 text-orange-600'
                          }`}
                        >
                          {tx.kind === 'sale' ? <TrendingUp className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#0F172A] truncate">{tx.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {tx.kind === 'sale' ? 'Sale' : 'Expense'} · {tx.subtitle} · {formatReadableDate(tx.date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                          tx.kind === 'sale' ? 'text-emerald-700' : 'text-orange-600'
                        }`}
                      >
                        {tx.kind === 'sale' ? '+' : '−'}
                        {formatINR(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Data Status & Import History */}
            {renderDataStatusFooter()}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: SALES                                                   */}
        {/* ============================================================== */}
        {activeTab === 'sales' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#0F172A]">Sales &amp; Revenue</h2>
                <p className="text-xs text-slate-500">Analyze revenue trends and manage individual sales transactions.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {renderDateFilterBar(true)}
                <button
                  type="button"
                  onClick={() => universalCsvRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Sales CSV
                </button>
              </div>
            </div>

            {/* Sales KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Total Sales</p>
                <p className="font-mono font-bold text-xl text-[#0F172A] tabular-nums">
                  {analytics.dataReadiness.hasSales ? formatINR(fo.totalRevenue) : '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">{fo.totalTransactions} transactions</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Average Daily / Monthly</p>
                <p className="font-mono font-semibold text-lg text-[#0F172A] tabular-nums">
                  {analytics.dataReadiness.hasSales ? `${formatINRCompact(sa.avgDailySales)} / ${formatINRCompact(sa.avgMonthlySales)}` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">Avg weekly: {formatINRCompact(sa.avgWeeklySales)}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Best-Selling Product</p>
                <p className="font-semibold text-sm text-[#0F172A] truncate" title={sa.bestSellingProduct?.productName}>
                  {sa.bestSellingProduct ? sa.bestSellingProduct.productName : '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {sa.bestSellingProduct ? `${sa.bestSellingProduct.unitsSold} units · ${formatINRCompact(sa.bestSellingProduct.revenue)}` : 'Upload sales data'}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Sales Growth (MoM)</p>
                <p
                  className={`font-mono font-bold text-xl tabular-nums inline-flex items-center gap-1 ${
                    sa.salesGrowthPct === null ? 'text-slate-400' : sa.salesGrowthPct >= 0 ? 'text-emerald-700' : 'text-orange-600'
                  }`}
                >
                  {sa.salesGrowthPct === null ? (
                    '—'
                  ) : (
                    <>
                      {sa.salesGrowthPct >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                      {sa.salesGrowthPct >= 0 ? '+' : ''}
                      {sa.salesGrowthPct}%
                    </>
                  )}
                </p>
                <p className="text-[11px] text-slate-500">
                  {sa.salesGrowthPct === null ? 'Requires 2+ months of data' : 'Month-over-month revenue'}
                </p>
              </div>
            </div>

            {/* Sales Trend Chart */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Sales Trend</h3>
                  <p className="text-xs text-slate-500">Track revenue over daily, weekly, or monthly intervals.</p>
                </div>
                <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                  {(['daily', 'weekly', 'monthly'] as TrendGranularity[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setTrendGranularity(g)}
                      className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                        trendGranularity === g ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              {trendSeries.length === 0 ? (
                <div className="h-[260px] flex items-center justify-center text-xs text-slate-500">
                  No sales records found in this date range.
                </div>
              ) : (
                <div className="h-[270px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                      <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={60} />
                      <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                      <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            {/* Sales Transactions Table */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Sales Transactions ({filteredSalesRows.length})</h3>
                  <p className="text-xs text-slate-500">Edit or delete records — all totals recalculate automatically.</p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={salesSearch}
                    onChange={(e) => setSalesSearch(e.target.value)}
                    placeholder="Search product, customer, date…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-[#2563EB] outline-none"
                  />
                </div>
              </div>
              {filteredSalesRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-10 text-center">No sales records match the active filter.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Date</th>
                        <th className="py-2.5 px-3 font-medium">Product</th>
                        <th className="py-2.5 px-3 font-medium">Customer</th>
                        <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                        <th className="py-2.5 px-3 font-medium text-right">Unit Price</th>
                        <th className="py-2.5 px-3 font-medium text-right">Total Revenue</th>
                        <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {filteredSalesRows.slice(0, 80).map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{s.date.slice(0, 10)}</td>
                          <td className="py-2.5 px-3 font-medium text-[#0F172A]">{s.productName}</td>
                          <td className="py-2.5 px-3 text-slate-500">{s.customerName || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{s.quantitySold}</td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatINR(s.sellingPrice)}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#0F172A]">{formatINR(s.totalRevenue)}</td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSale(s);
                                  setEditSaleForm({
                                    date: s.date.slice(0, 10),
                                    productName: s.productName,
                                    quantitySold: String(s.quantitySold),
                                    sellingPrice: String(s.sellingPrice),
                                    totalRevenue: String(s.totalRevenue),
                                    customerName: s.customerName || '',
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-[#2563EB] cursor-pointer"
                                title="Edit sale"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingSaleId === s.id}
                                onClick={() => handleDeleteSale(s.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Delete sale"
                              >
                                {deletingSaleId === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: EXPENSES                                                */}
        {/* ============================================================== */}
        {activeTab === 'expenses' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#0F172A]">Expense Analysis</h2>
                <p className="text-xs text-slate-500">Track operating costs separately from product COGS for accurate net profit.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpenseModalMode('manual');
                    setShowExpenseModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Expense
                </button>
                <button
                  type="button"
                  onClick={() => modalExpenseCsvRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-[#0F172A] text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Expense CSV
                </button>
              </div>
            </div>

            {fo.hasPotentialRawMaterialOverlap && (
              <div className="flex items-start gap-2.5 px-4 py-3 bg-orange-50 border border-orange-200 rounded-xl text-xs text-orange-900">
                <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                <span>
                  Both unit Cost Prices ({formatINR(fo.totalProductCost)}) and Raw Materials expenses ({formatINR(fo.rawMaterialsExpenseTotal)}) are recorded. Make sure identical ingredient costs aren&apos;t counted twice.
                </span>
              </div>
            )}

            {/* Expense Summary Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">
                  {ea.cogsExpenseTotal > 0 && !ea.totalOperatingExpenses ? 'Total Recorded Expenses (COGS)' : 'Total Operating Expenses'}
                </p>
                <p className="font-mono font-bold text-2xl text-orange-600 tabular-nums">
                  {analytics.dataReadiness.hasExpenses
                    ? formatINR(ea.totalOperatingExpenses > 0 ? ea.totalOperatingExpenses : ea.totalRecordedExpenses)
                    : '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {filteredExpenseRows.length} entries in {periodLabel}
                  {ea.cogsExpenseTotal > 0 && ea.totalOperatingExpenses > 0
                    ? ` · ${formatINRCompact(ea.cogsExpenseTotal)} COGS recorded`
                    : ''}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Highest Expense Category</p>
                <p className="font-display font-bold text-lg text-[#0F172A]">
                  {ea.highestExpenseCategory ? ea.highestExpenseCategory.category : '—'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {ea.highestExpenseCategory
                    ? `${formatINR(ea.highestExpenseCategory.amount)} (${ea.highestExpenseCategory.sharePct}% of total)`
                    : 'No category breakdown yet'}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
                <p className="text-xs text-slate-500">Combined Total Outflow</p>
                <p className="font-mono font-bold text-2xl text-[#0F172A] tabular-nums">
                  {fo.expensesStatus === 'unavailable' ? '—' : formatINR(fo.totalExpensesCombined)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {analytics.dataReadiness.hasExpenses
                    ? `COGS ${formatINRCompact(fo.effectiveCOGS)} + OpEx ${formatINRCompact(fo.totalOperatingExpenses)}`
                    : fo.effectiveCOGS > 0
                      ? `COGS ${formatINRCompact(fo.effectiveCOGS)} · OpEx not uploaded`
                      : 'Upload expenses to track outflow'}
                </p>
              </div>
            </div>

            {fo.doubleCountPrevented && (
              <div className="flex items-start gap-2.5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Excluded {formatINR(fo.cogsExpenseTotal)} in COGS-tagged expense rows from Operating Expenses to avoid double counting with catalog unit Cost Prices ({formatINR(fo.totalProductCost)}).
                </span>
              </div>
            )}

            {/* Donut Chart + Expense Trend */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6">{renderExpenseBreakdownCard(true)}</div>

              <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">Expense Trend</h3>
                    <p className="text-xs text-slate-500">Recorded expenses over time ({effectiveComparisonGrouping}).</p>
                  </div>
                  {renderComparisonGroupingToggle()}
                </div>
                {expenseTrendSeries.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-xs text-slate-500">
                    Add expenses or upload an expense CSV to see trends.
                  </div>
                ) : (
                  <div className="h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={expenseTrendSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                        <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={58} />
                        <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                        <Bar dataKey="Expenses" fill="#EA580C" radius={[6, 6, 0, 0]} maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>
            </div>

            {/* Expense Ledger Table */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <h3 className="font-display font-semibold text-base text-[#0F172A]">Expense Records ({filteredExpenseRows.length})</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-none sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={expenseSearch}
                      onChange={(e) => setExpenseSearch(e.target.value)}
                      placeholder="Search expenses…"
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-[#2563EB] outline-none"
                    />
                  </div>
                  <select
                    value={expenseCategoryFilter}
                    onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                    aria-label="Filter category"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="all">All categories</option>
                    {uniqueExpenseCategoriesInData.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {filteredExpenseRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-10 text-center">No operating expenses match the active filter.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Date</th>
                        <th className="py-2.5 px-3 font-medium">Category</th>
                        <th className="py-2.5 px-3 font-medium">Description</th>
                        <th className="py-2.5 px-3 font-medium">Payment Method</th>
                        <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                        <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {filteredExpenseRows.slice(0, 80).map((e) => (
                        <tr key={e.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{e.date.slice(0, 10)}</td>
                          <td className="py-2.5 px-3 font-medium text-[#0F172A]">{e.expenseCategory}</td>
                          <td className="py-2.5 px-3 text-slate-600 max-w-[260px] truncate">{e.description || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-500">{e.paymentMethod || '—'}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-orange-600">{formatINR(e.amount)}</td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExpense(e);
                                  setEditExpenseForm({
                                    date: e.date.slice(0, 10),
                                    expenseCategory: e.expenseCategory,
                                    description: e.description || '',
                                    amount: String(e.amount),
                                    paymentMethod: e.paymentMethod || 'UPI',
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-[#2563EB] cursor-pointer"
                                title="Edit expense"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingExpenseId === e.id}
                                onClick={() => handleDeleteExpense(e.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Delete expense"
                              >
                                {deletingExpenseId === e.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: PRODUCTS                                                */}
        {/* ============================================================== */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#0F172A]">Product Performance</h2>
                <p className="text-xs text-slate-500">Compare selling prices, edit production costs inline, and monitor inventory stock.</p>
              </div>
              <button
                type="button"
                onClick={() => universalCsvRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Product CSV
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Total Products</p>
                <p className="font-mono font-bold text-xl text-[#0F172A] tabular-nums">{pa.unifiedProductRows.length}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Missing Cost Price</p>
                <p className={`font-mono font-bold text-xl tabular-nums ${fo.productsMissingCostCount > 0 ? 'text-orange-600' : 'text-emerald-700'}`}>
                  {fo.productsMissingCostCount}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Highest-Profit Product</p>
                <p className="font-semibold text-sm text-[#0F172A] truncate">
                  {pa.highestProfitSoldProduct?.productName ?? analytics.productCostCatalog.highestProfitProduct?.productName ?? '—'}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500">Lowest-Profit Product</p>
                <p className="font-semibold text-sm text-[#0F172A] truncate">
                  {pa.lowestProfitSoldProduct?.productName ?? analytics.productCostCatalog.lowestProfitProduct?.productName ?? '—'}
                </p>
              </div>
            </div>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products…"
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-[#2563EB] outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">Sort by:</span>
                  <select
                    value={productSort}
                    onChange={(e) => {
                      setProductSort(e.target.value as ProductSortKey);
                      setProductSortDir(e.target.value === 'name' ? 'asc' : 'desc');
                    }}
                    aria-label="Sort products"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="revenue">Revenue</option>
                    <option value="profit">Profit</option>
                    <option value="margin">Profit Margin</option>
                    <option value="qty">Quantity Sold</option>
                    <option value="name">Name</option>
                  </select>
                </div>
              </div>
              {renderProductTable(undefined, true)}
              {sortedProductRows.length > 12 && (
                <div className="px-5 py-3 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllProducts((v) => !v)}
                    className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {showAllProducts ? 'Show top 12 products' : `View All ${sortedProductRows.length} Products`}
                  </button>
                </div>
              )}
            </section>

            {/* Inventory Stock Levels */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Inventory Stock Levels</h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {inventoryHealth.outOfStock.length} out of stock · {inventoryHealth.lowStock.length} low · {inventoryHealth.healthyCount} healthy
                  </p>
                </div>
              </div>
              <form onSubmit={handleAddInventory} className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <input
                  type="text"
                  required
                  value={inventoryForm.productName}
                  onChange={(e) => setInventoryForm({ ...inventoryForm, productName: e.target.value })}
                  placeholder="Product name"
                  className="col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min="0"
                  value={inventoryForm.availableStock}
                  onChange={(e) => setInventoryForm({ ...inventoryForm, availableStock: e.target.value })}
                  placeholder="Stock qty"
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
                <input
                  type="number"
                  min="0"
                  value={inventoryForm.minimumStockLevel}
                  onChange={(e) => setInventoryForm({ ...inventoryForm, minimumStockLevel: e.target.value })}
                  placeholder="Min level"
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
                <button
                  type="submit"
                  disabled={savingInventory}
                  className="px-3 py-2 bg-[#0F172A] text-white font-semibold rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {savingInventory ? 'Saving…' : 'Add Stock'}
                </button>
              </form>
              {bizInventoryRecords.length > 0 ? (
                <div className="divide-y divide-slate-100 text-xs tabular-nums max-h-60 overflow-y-auto">
                  {bizInventoryRecords.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between">
                      <span className="font-medium text-[#0F172A]">{item.productName}</span>
                      <span
                        className={`font-mono ${
                          item.availableStock <= 0
                            ? 'text-rose-600 font-semibold'
                            : item.availableStock <= item.minimumStockLevel
                              ? 'text-orange-600 font-medium'
                              : 'text-emerald-700'
                        }`}
                      >
                        {item.availableStock} in stock (min {item.minimumStockLevel})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Add stock items above or upload an inventory CSV using the universal uploader.</p>
              )}
            </section>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: ANALYTICS                                               */}
        {/* ============================================================== */}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-xl text-[#0F172A]">Detailed Analytics</h2>
                <p className="text-xs text-slate-500">Comprehensive revenue, cost, profitability, and customer demand charts.</p>
              </div>
              {renderDateFilterBar(true)}
            </div>

            {/* Graph 1: Revenue vs Expenses (side-by-side BarChart) */}
            {renderRevenueVsExpensesChart(true)}

            {/* Graph 2: Profit Trend (Gross & Net Profit, connectNulls={false}) */}
            {renderProfitTrendChart()}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Graph 3: Sales Trend with Daily / Weekly / Monthly toggle */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">Sales Trend</h3>
                    <p className="text-xs text-slate-500">Revenue trajectory by period.</p>
                  </div>
                  <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                    {(['daily', 'weekly', 'monthly'] as TrendGranularity[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setTrendGranularity(g)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                          trendGranularity === g ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                {trendSeries.length === 0 ? (
                  <div className="h-[260px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    Upload sales data to view sales trends.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={trendSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                      <YAxis tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={58} />
                      <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                      <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Graph 4: Expense Breakdown Doughnut */}
              {renderExpenseBreakdownCard(false)}

              {/* Graph 5: Product Performance (Revenue & Quantity Sold) */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Product Performance</h3>
                  <p className="text-xs text-slate-500">Top-selling products comparing Revenue and Quantity Sold.</p>
                </div>
                {productSalesChartData.length === 0 ? (
                  <div className="h-[260px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    Upload a sales CSV to compare product revenue and quantity sold.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={productSalesChartData} margin={{ right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} interval={0} angle={-12} textAnchor="end" height={45} />
                      <YAxis yAxisId="rev" tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={56} />
                      <YAxis yAxisId="qty" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={34} />
                      <Tooltip
                        formatter={(val: unknown, name: unknown) =>
                          String(name) === 'Revenue' ? formatINR(Number(val)) : `${Number(val)} units`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="rev" dataKey="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="qty" dataKey="Units" name="Quantity Sold" fill="#16A34A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Product-Wise Profit (ONLY shown when costed products exist) */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Product-Wise Profit</h3>
                  <p className="text-xs text-slate-500">
                    {productProfitChartData.mode === 'total'
                      ? 'Gross profit per sold product (only products with cost prices).'
                      : 'Unit profit per catalog product (cost prices configured).'}
                  </p>
                </div>
                {productProfitChartData.data.length === 0 ? (
                  <div className="h-[260px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50 text-center px-6">
                    Product-wise profit requires unit Cost Prices. Add them in the Products tab to unlock this chart.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={productProfitChartData.data} layout="vertical" margin={{ left: 10, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis type="number" tickFormatter={(v) => formatINRCompact(Number(v))} tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#334155' }} />
                      <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                      <Bar dataKey="Profit" radius={[0, 4, 4, 0]}>
                        {productProfitChartData.data.map((entry, idx) => (
                          <Cell key={idx} fill={entry.Profit >= 0 ? '#16A34A' : '#DC2626'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Customer Search Demand */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">Customer Search Demand</h3>
                  <p className="text-xs text-slate-500">Live signals from customers browsing your shop catalog.</p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadCustomerDemand}
                  disabled={demandLoading}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${demandLoading ? 'animate-spin' : ''}`} />
                  {demandLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-4 py-3 border-y border-slate-100 text-xs tabular-nums">
                <div className="flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#2563EB]" />
                  <span><strong className="font-mono text-[#0F172A]">{demandData?.summary.totalSearches ?? searchEvents.length}</strong> searches</span>
                </div>
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-slate-500" />
                  <span><strong className="font-mono text-[#0F172A]">{demandData?.summary.totalViews ?? viewEvents.length}</strong> views</span>
                </div>
                <div className="flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-emerald-700" />
                  <span><strong className="font-mono text-[#0F172A]">{demandData?.summary.totalContacts ?? contactEvents.length}</strong> enquiries</span>
                </div>
              </div>
              {demandData?.demandVsSalesInsights?.length ? (
                <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                  {demandData.demandVsSalesInsights.map((ins, i) => (
                    <li key={i}>{ins}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  Customer searches, product views, and enquiries appear here automatically as shoppers browse your catalog.
                </p>
              )}
            </section>

            {renderDataStatusFooter()}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 6: AI INSIGHTS                                             */}
        {/* ============================================================== */}
        {activeTab === 'ai' && (
          <div className="space-y-6">
            <section className="bg-gradient-to-br from-blue-50/80 via-white to-indigo-50/70 border border-blue-200/80 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display font-bold text-xl text-[#0F172A] inline-flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#2563EB]" />
                  Your AI Business Assistant
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
                  Recommendations grounded strictly in your uploaded sales, expense, product cost, and inventory records ({periodLabel}). No fabricated numbers.
                </p>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateAiInsights}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {aiLoading ? 'Generating Insights…' : aiNarrative ? 'Refresh Insights' : 'Generate Insights'}
              </button>
            </section>

            {/* Factual deterministic data insights */}
            <section className="space-y-3">
              <h3 className="font-display font-semibold text-base text-[#0F172A]">Key Signals from Your Data</h3>
              {analytics.insights.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {analytics.insights.map((line, i) => (
                    <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                      <span className="w-6 h-6 rounded-md bg-blue-50 text-[#2563EB] text-xs font-mono font-semibold flex items-center justify-center shrink-0">
                        {i + 1}
                      </span>
                      <p className="text-xs text-slate-700 leading-relaxed">{line}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
                  <Sparkles className="w-6 h-6 text-[#2563EB] mx-auto" />
                  <p className="text-sm font-medium text-[#0F172A]">No business data uploaded yet</p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Upload a sales, expense, or product CSV in the Overview tab to generate profit optimization, cost reduction, and pricing insights.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleTabSelect('overview')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                  >
                    Go to Upload
                  </button>
                </div>
              )}
            </section>

            {/* Generated AI Executive Summary & Action Cards */}
            {aiNarrative && (
              <section className="space-y-5">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <p className="text-xs font-semibold text-[#2563EB]">Executive Summary</p>
                  <p className="text-sm text-[#0F172A] leading-relaxed">{aiNarrative.executiveSummary}</p>
                  {aiNarrative.keyFindings?.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <p className="text-xs font-semibold text-[#0F172A]">Key Findings</p>
                      <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                        {aiNarrative.keyFindings.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {aiNarrative.recommendations?.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">Recommended Actions</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {aiNarrative.recommendations.map((rec, i) => (
                        <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                          <div className="flex items-start justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#0F172A]">{rec.title}</span>
                            <span
                              className={`font-medium shrink-0 ${
                                rec.priority.toLowerCase().includes('high')
                                  ? 'text-orange-600'
                                  : rec.priority.toLowerCase().includes('med')
                                    ? 'text-[#2563EB]'
                                    : 'text-slate-500'
                              }`}
                            >
                              {rec.priority}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">{rec.action}</p>
                          <p className="text-[11px] text-slate-500 leading-relaxed">{rec.rationale}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {/* ================================================================ */}
      {/* MODAL: ADD BUSINESS EXPENSES (MANUAL OR CSV)                     */}
      {/* ================================================================ */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#2563EB]" />
                <h3 className="font-display font-semibold text-base text-[#0F172A]">Add Expense</h3>
              </div>
              <button type="button" onClick={() => setShowExpenseModal(false)} className="text-slate-400 hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setExpenseModalMode('manual')}
                  className={`flex-1 py-1.5 font-medium rounded-md cursor-pointer ${
                    expenseModalMode === 'manual' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Manual Entry
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseModalMode('csv')}
                  className={`flex-1 py-1.5 font-medium rounded-md cursor-pointer ${
                    expenseModalMode === 'csv' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Upload Expense CSV
                </button>
              </div>

              {expenseModalMode === 'manual' ? (
                <form onSubmit={handleAddManualExpense} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Date</span>
                      <input
                        type="date"
                        required
                        value={expenseForm.date}
                        onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Amount (₹)</span>
                      <input
                        type="number"
                        required
                        min="0.01"
                        step="0.01"
                        value={expenseForm.amount}
                        onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                        placeholder="e.g. 15000"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Category</span>
                      <select
                        value={expenseForm.expenseCategory}
                        onChange={(e) => setExpenseForm({ ...expenseForm, expenseCategory: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Payment Method</span>
                      <select
                        value={expenseForm.paymentMethod}
                        onChange={(e) => setExpenseForm({ ...expenseForm, paymentMethod: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        {PAYMENT_METHODS.map((pm) => (
                          <option key={pm} value={pm}>
                            {pm}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Description</span>
                    <input
                      type="text"
                      value={expenseForm.description}
                      onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                      placeholder="e.g. Monthly shop rent or electricity bill"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowExpenseModal(false)} className="px-4 py-2 text-slate-600 cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingExpense}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                    >
                      {savingExpense ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      Save Expense
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4 text-xs text-center py-3">
                  <Receipt className="w-8 h-8 text-orange-600 mx-auto" />
                  <p className="text-slate-600">
                    Upload any expense CSV. Records merge automatically with your saved sales data and Net Profit updates immediately.
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => modalExpenseCsvRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Choose Expense CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCsvFile('sample-expenses.csv', EXPENSE_CSV_TEMPLATE)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-slate-600 hover:text-[#0F172A] border border-slate-200 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Template
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT EXPENSE */}
      {editingExpense && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-[#0F172A]">Edit Expense</h3>
              <button type="button" onClick={() => setEditingExpense(null)} className="text-slate-400 hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveExpenseEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Date</span>
                  <input type="date" required value={editExpenseForm.date} onChange={(e) => setEditExpenseForm({ ...editExpenseForm, date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Amount (₹)</span>
                  <input type="number" required min="0.01" step="0.01" value={editExpenseForm.amount} onChange={(e) => setEditExpenseForm({ ...editExpenseForm, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Category</span>
                  <select value={editExpenseForm.expenseCategory} onChange={(e) => setEditExpenseForm({ ...editExpenseForm, expenseCategory: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {Array.from(new Set([...EXPENSE_CATEGORIES, editExpenseForm.expenseCategory].filter(Boolean))).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Payment Method</span>
                  <select value={editExpenseForm.paymentMethod} onChange={(e) => setEditExpenseForm({ ...editExpenseForm, paymentMethod: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white">
                    {PAYMENT_METHODS.map((pm) => <option key={pm} value={pm}>{pm}</option>)}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Description</span>
                <input type="text" value={editExpenseForm.description} onChange={(e) => setEditExpenseForm({ ...editExpenseForm, description: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingExpense(null)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SALE */}
      {editingSale && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base text-[#0F172A]">Edit Sales Transaction</h3>
              <button type="button" onClick={() => setEditingSale(null)} className="text-slate-400 hover:text-[#0F172A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSaleEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Date</span>
                  <input type="date" required value={editSaleForm.date} onChange={(e) => setEditSaleForm({ ...editSaleForm, date: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Product</span>
                  <input type="text" required value={editSaleForm.productName} onChange={(e) => setEditSaleForm({ ...editSaleForm, productName: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Qty</span>
                  <input type="number" required min="0.01" step="0.01" value={editSaleForm.quantitySold} onChange={(e) => setEditSaleForm({ ...editSaleForm, quantitySold: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Price (₹)</span>
                  <input type="number" required min="0" step="0.01" value={editSaleForm.sellingPrice} onChange={(e) => setEditSaleForm({ ...editSaleForm, sellingPrice: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Total (₹)</span>
                  <input type="number" required min="0.01" step="0.01" value={editSaleForm.totalRevenue} onChange={(e) => setEditSaleForm({ ...editSaleForm, totalRevenue: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Customer Name</span>
                <input type="text" value={editSaleForm.customerName} onChange={(e) => setEditSaleForm({ ...editSaleForm, customerName: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg" />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingSale(null)} className="px-4 py-2 text-slate-600 cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-[#2563EB] text-white font-semibold rounded-lg hover:bg-blue-700 cursor-pointer">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
