/**
 * Tipos de datos para el módulo de Reportes POS
 * Reutiliza y replica con exactitud los tipos del backend y del desktop
 */

export type PeriodType = 'today' | 'week' | 'month' | 'custom';

export interface ReportQueryParams {
  period: PeriodType;
  from?: string;
  to?: string;
  businessId?: string;
  channel?: string;
  driverId?: string;
  status?: string;
  paymentMode?: string;
  waiterId?: string;
  staffId?: string;
  paymentMethod?: string;
  cashRegisterId?: string;
}

export interface ReportComparisonMetric {
  current: number;
  previous: number;
  changePercent: number | null;
}

export interface ReportOverviewComparison {
  previousPeriod: {
    from: string;
    to: string;
  };
  totalSales: ReportComparisonMetric;
  salesCount: ReportComparisonMetric;
  averageTicket: ReportComparisonMetric;
}

export interface ProductStockSummary {
  id: string;
  name: string;
  stock: number;
  minStock: number;
  unit?: string;
  category?: { id: string; name: string } | null;
}

export interface SalesSummaryDetail {
  period: { from: string; to: string };
  totalSales: number;
  totalRevenue: number;
  totalDiscount: number;
  totalTax: number;
  netRevenue: number;
  taxableSales?: number;
  exemptSales?: number;
  averageTicket: number;
  byPaymentMethod: Record<string, number>;
  byDay: Array<{
    date: string;
    count: number;
    revenue: number;
  }>;
}

export interface ReportsSummary {
  totalSales: number;
  salesCount: number;
  averageTicket: number;
  totalCash: number;
  totalCard: number;
  totalTransfer: number;
  taxableSales?: number;
  exemptSales?: number;
  totalTax?: number;
  topProducts: Array<{
    productId: string;
    productName: string;
    quantity: number;
    revenue: number;
  }>;
  lowStockProducts: ProductStockSummary[];
  summary?: SalesSummaryDetail;
  comparison?: ReportOverviewComparison;
}

export interface SalesByTimeItem {
  hour: number;
  count: number;
  revenue: number;
}

export interface SalesByDayOfWeekItem {
  dayOfWeek: number;
  dayName: string;
  count: number;
  revenue: number;
}

export interface SalesByTimeReport {
  period: { from: string; to: string };
  byHour: SalesByTimeItem[];
  peakHour: SalesByTimeItem | null;
  byDayOfWeek: SalesByDayOfWeekItem[];
  peakDay: SalesByDayOfWeekItem | null;
}

export interface SalesByCategoryItem {
  categoryId: string;
  categoryName: string;
  quantity: number;
  revenue: number;
  percentage: number;
}

export interface SalesByCategoryReport {
  period: { from: string; to: string };
  totalRevenue: number;
  categories: SalesByCategoryItem[];
}

export interface SalesByCashierItem {
  cashierId: string;
  cashierName: string;
  salesCount: number;
  totalSales: number;
  netRevenue?: number;
  averageTicket: number;
  percentage: number;
}

export interface SalesByCashierReport {
  period: { from: string; to: string };
  totalSales: number;
  cashiers: SalesByCashierItem[];
}

export interface ProfitMissingProduct {
  id: string;
  name: string;
  quantitySold: number;
  totalSold: number;
}

export interface ProfitSourceItem {
  revenue: number;
  cost: number;
  lines: number;
}

export interface ProfitReport {
  period: { from: string; to: string };
  totalRevenue: number;
  coveredRevenue: number;
  uncoveredRevenue: number;
  coveragePercent: number; // 0 a 100
  totalCost: number | null;
  estimatedProfit: number | null;
  marginPercent: number | null;
  laborRevenue: number;
  deliveryRevenue?: number;
  channelFees?: {
    pedidosYaCommission: number;
    pedidosYaTax: number;
    total: number;
  };
  bySource?: Record<string, ProfitSourceItem>;
  uncategorizedRevenue?: number;
  missingCostCount: number;
  missingCostProducts: ProfitMissingProduct[];
  comparison?: {
    previousPeriod: { from: string; to: string };
    totalRevenue: ReportComparisonMetric;
    coveredRevenue?: ReportComparisonMetric;
    totalCost: { current: number | null; previous: number | null; changePercent: number | null };
    estimatedProfit: { current: number | null; previous: number | null; changePercent: number | null };
    marginPercent: { current: number | null; previous: number | null; changePercent: number | null };
  };
}

export interface ControlVoidedSaleItem {
  id: string;
  invoiceNumber: string;
  total: number;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  selfApproved?: boolean;
  cashier: { id: string; name: string } | null;
  voidedBy?: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
}

export interface ControlReturnItem {
  id: string;
  returnNumber: string;
  refundAmount: number;
  refundMethod: string;
  reason: string;
  createdAt: string;
  selfApproved?: boolean;
  createdBy: { id: string; name: string } | null;
  approvedBy: { id: string; name: string } | null;
}

export interface ControlDiscountItem {
  id: string;
  invoiceNumber: string;
  subtotal: number;
  discountAmount: number;
  total: number;
  createdAt: string;
  cashier: { id: string; name: string } | null;
}

export interface ControlCashDiscrepancyItem {
  id: string;
  openedAt: string;
  closedAt: string;
  cashier: { id: string; name: string };
  expectedCash: number;
  closingCash: number;
  difference: number;
  notes: string | null;
}

export interface ControlReport {
  period: { from: string; to: string };
  voidedSales: {
    count: number;
    totalAmount: number;
    recent: ControlVoidedSaleItem[];
  };
  returns: {
    count: number;
    totalAmount: number;
    recent: ControlReturnItem[];
  };
  discounts: {
    count: number;
    totalAmount: number;
    recent: ControlDiscountItem[];
  };
  cashDiscrepancies: {
    closedRegistersCount: number;
    totalDifference: number;
    shortageCount: number;
    shortageTotal: number;
    overageCount: number;
    overageTotal: number;
    recent: ControlCashDiscrepancyItem[];
  };
}

export interface WorkshopServiceItem {
  productId: string;
  productName: string;
  quantity: number;
  total: number;
}

export interface WorkshopTechnicianItem {
  technicianId: string;
  technicianName: string;
  ordersCount: number;
  totalRevenue: number;
}

export interface WorkshopAttendedVehicleItem {
  vehicleId: string;
  plate: string;
  description: string | null;
  ordersCount: number;
  totalRevenue: number;
}

export interface WorkshopReport {
  isWorkshop: boolean;
  period: { from: string; to: string };
  services: WorkshopServiceItem[];
  technicians: WorkshopTechnicianItem[];
  vehiclesAttendedCount: number;
  vehiclesAttended: WorkshopAttendedVehicleItem[];
}

export interface SellerProductStat {
  productId: string;
  productName: string;
  units: number;
  revenue: number;
}

export interface SellerReportRow {
  sellerId: string;
  sellerName: string;
  ticketsSent: number;
  ticketsCharged: number;
  ticketsCancelled: number;
  ticketsExpired: number;
  conversionRate: number;
  grossSales: number;
  returnsDiscounted: number;
  netSales: number;
  salesCount: number;
  averageTicket: number;
  unitsSold: number;
  topProducts: SellerProductStat[];
}

export interface SalesBySellerReport {
  period: {
    from: string;
    to: string;
  };
  sellers: SellerReportRow[];
}

// -------------------------------------------------------------
// Reportes de Canales de Venta (221c)
// -------------------------------------------------------------

export type SaleChannelCode = 'MOSTRADOR' | 'DOMICILIO' | 'PEDIDOSYA';

export interface SalesByChannelItem {
  channel: SaleChannelCode;
  count: number;
  gross: number;
  tax: number;
  net: number;
  units: number;
  avgTicket: number;
  pctOfTotal: number;
}

export interface SalesByChannelDayItem {
  date: string;
  channel: SaleChannelCode | string;
  count: number;
  gross: number;
}

export interface SalesByChannelHourItem {
  hour: number;
  channel: SaleChannelCode | string;
  count: number;
  gross: number;
}

export interface SalesByChannelReport {
  period: {
    from: string;
    to: string;
  };
  totalGross: number;
  summary: SalesByChannelItem[];
  byDay: SalesByChannelDayItem[];
  byHour: SalesByChannelHourItem[];
}

export interface DomicilioDriverSummary {
  driverId: string;
  driverName: string;
  ordersCount: number;
  totalSales: number;
  totalFees: number;
  averageTicket: number;
}

export interface DomicilioAddressSummary {
  address: string;
  ordersCount: number;
  totalSales: number;
}

export interface DomicilioOrderItem {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  total: number;
  deliveryFee: number;
  deliveryAddress?: string | null;
  driverName?: string | null;
  driverId?: string | null;
  customerName?: string | null;
}

export interface DomicilioReport {
  period: {
    from: string;
    to: string;
  };
  totalOrders: number;
  totalSales: number;
  totalDeliveryFees: number;
  byDriver: DomicilioDriverSummary[];
  byAddress: DomicilioAddressSummary[];
  orders: DomicilioOrderItem[];
}

export interface PedidosYaPaymentModeStats {
  count: number;
  total: number;
  commission: number;
  tax: number;
  netPayout: number;
}

export interface PedidosYaSettlementStatusStats {
  count: number;
  total: number;
  netPayout: number;
}

export interface PedidosYaTopProduct {
  productId: string;
  productName: string;
  units: number;
  total: number;
}

export interface PedidosYaOrderItem {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  orderNumber?: string | null;
  paymentMode: 'APP' | 'EFECTIVO';
  settlementStatus: 'PENDIENTE' | 'LIQUIDADO';
  grossTotal: number;
  commissionAmount: number;
  taxAmount: number;
  netPayout: number;
}

export interface PedidosYaReport {
  period: {
    from: string;
    to: string;
  };
  summary: {
    totalOrders: number;
    grossTotal: number;
    totalCommission: number;
    totalTax: number;
    netPayout: number;
  };
  byPaymentMode: {
    APP: PedidosYaPaymentModeStats;
    EFECTIVO: PedidosYaPaymentModeStats;
  };
  bySettlementStatus: {
    PENDIENTE: PedidosYaSettlementStatusStats;
    LIQUIDADO: PedidosYaSettlementStatusStats;
  };
  topProducts: PedidosYaTopProduct[];
  orders: PedidosYaOrderItem[];
}

export interface PedidosYaSettlementPendingOrder {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  orderNumber?: string | null;
  paymentMode: 'APP' | 'EFECTIVO';
  grossTotal: number;
  commissionAmount: number;
  taxAmount: number;
  netPayout: number;
}

export interface PedidosYaSettlementPendingSummary {
  ordersCount: number;
  grossTotal: number;
  commissionTotal: number;
  taxTotal: number;
  netPayout: number;
  appSales: {
    ordersCount: number;
    gross: number;
    commission: number;
    tax: number;
    net: number;
  };
  cashSales: {
    ordersCount: number;
    gross: number;
    commission: number;
    tax: number;
    net: number;
  };
  orders: PedidosYaSettlementPendingOrder[];
}

export interface PedidosYaSettlementRecord {
  id: string;
  depositDate: string;
  depositAmount: number;
  expectedAmount: number;
  difference: number;
  bankId?: string | null;
  bank?: { id: string; name: string } | null;
  reference?: string | null;
  notes?: string | null;
  ordersCount?: number;
  sales?: Array<{ id: string; invoiceNumber: string; total: number }>;
  createdAt: string;
  createdById?: string;
  createdBy?: { id: string; name: string } | null;
}

export interface ChannelDriver {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface PosBank {
  id: string;
  name: string;
  code?: string;
  accountNumber?: string;
  isActive?: boolean;
}

// -------------------------------------------------------------
// Ganancias unificado (264a/264c - /pos/reports/profit/summary & /products)
// -------------------------------------------------------------

export interface ProfitChannelFees {
  commission: number;
  tax: number;
  total: number;
}

export interface ProfitChannelColumn {
  sales: number;
  coveredSales: number;
  uncoveredSales: number;
  cost: number | null;
  channelFees: ProfitChannelFees | null;
  netSales: number;
  productProfit: number | null;
  marginPercent: number | null;
}

export interface ProfitChannelSummary {
  own: ProfitChannelColumn;
  pedidosYa: ProfitChannelColumn | null;
  total: ProfitChannelColumn;
  deliveryRevenue: number;
  totalProfit: number | null;
}

export interface ProfitSummaryTotals {
  sales: number;
  coveredSales: number;
  cost: number | null;
  grossProfit: number | null;
  marginPercent: number | null;
  discounts: number;
  receipts: number;
  uncoveredRevenue: number;
  deliveryRevenue?: number;
  totalProfit?: number | null;
}

export interface ProfitByDayItem {
  date: string;
  sales: number;
  coveredSales: number;
  cost: number;
  profit: number;
  marginPercent: number | null;
}

export interface ProfitByHourItem {
  hour: number;
  date: string;
  sales: number;
  coveredSales: number;
  cost: number;
  profit: number;
  marginPercent: number | null;
}

export interface ProfitByCategoryItem {
  categoryId: string | null;
  name: string;
  sales: number;
  coveredSales: number;
  cost: number;
  profit: number;
  marginPercent: number | null;
  salesSharePercent?: number;
  sharePercent?: number | null;
}

export interface ProfitByCustomerItem {
  customerId: string | null;
  name: string;
  receipts: number;
  sales: number;
  profit: number;
}

export interface ProfitAlerts {
  lossProducts?: {
    count: number;
    lossAmount: number;
  };
  lowMarginProducts?: {
    count: number;
  };
  missingCost?: {
    count: number;
    revenue: number;
    products?: Array<{ productId: string | null; name: string }>;
  };
}

export interface ProfitSummaryReport {
  period: { from: string; to: string };
  previousPeriod?: { from: string; to: string };
  totals: ProfitSummaryTotals;
  channelSummary?: ProfitChannelSummary;
  previous?: ProfitSummaryTotals | null;
  costBasis?: 'HISTORICAL' | 'CURRENT' | 'MIXED';
  historicalSharePercent?: number;
  costBasisNote?: string;
  expenses?: { total: number; byCategory?: any[]; categories?: any[] } | null;
  netProfit?: number | null;
  netProfitNote?: string | null;
  byDay?: ProfitByDayItem[];
  byHour?: ProfitByHourItem[];
  byCategory?: ProfitByCategoryItem[];
  byCustomer?: ProfitByCustomerItem[];
  counterSales?: {
    receipts: number;
    sales: number;
    profit: number;
  };
  alerts?: ProfitAlerts;
  bestDay?: { date: string; profit: number } | null;
}

export interface ProfitProductItem {
  productId: string | null;
  name: string;
  category?: string;
  categoryId?: string | null;
  unit?: string;
  unitsSold: number;
  sales: number;
  cost: number | null;
  profit: number | null;
  marginPercent: number | null;
  salesSharePercent?: number;
  sharePercent?: number | null;
  hasCost: boolean;
  cost_source?: string;
  costSource?: string;
}

export interface ProfitProductsResponse {
  items: ProfitProductItem[];
  page: number;
  pageSize: number;
  total: number;
  totals?: {
    sales: number;
    coveredSales: number;
    cost: number | null;
    profit: number | null;
    marginPercent: number | null;
    unitsSold: number;
  };
}

export interface ProfitProductsQueryParams extends ReportQueryParams {
  page?: number;
  pageSize?: number;
  sort?: string;
  dir?: string;
  search?: string;
  categoryId?: string;
  filter?: string;
}

// ── 333a / 333b: Reporte "Valor del inventario" ──

export interface InventoryValueQueryParams {
  categoryId?: string;
  search?: string;
}

export interface InventoryValueTotals {
  productCount: number;
  costedProductCount: number;
  withoutCostCount: number;
  productsWithWholesaleCount: number;
  totalUnits: number;
  costValue: number;
  saleValue: number;
  costedSaleValue: number;
  unpricedCostSaleValue: number;
  wholesaleValue: number;
  potentialProfit: number;
  marginPct: number;
}

export interface InventoryValueCategoryRow {
  categoryId: string | null;
  categoryName: string;
  productCount: number;
  costedProductCount: number;
  withoutCostCount: number;
  productsWithWholesaleCount: number;
  totalUnits: number;
  costValue: number;
  saleValue: number;
  costedSaleValue: number;
  wholesaleValue: number;
  potentialProfit: number;
  marginPct: number;
}

export interface InventoryValueProductRow {
  id: string;
  name: string;
  code: string | null;
  sku: string | null;
  barcode: string | null;
  categoryId: string | null;
  categoryName: string;
  parentProductId: string | null;
  parentProductName: string | null;
  isVariant: boolean;
  stock: number;
  unit: string;
  cost: number | null;
  hasCost: boolean;
  salePrice: number;
  wholesalePrice: number | null;
  costValue: number | null;
  saleValue: number;
  wholesaleValue: number | null;
  potentialProfit: number | null;
  marginPct: number | null;
  costAbovePrice: boolean;
}

export interface InventoryValueWarningItem {
  id: string;
  name: string;
  code: string | null;
  categoryId: string | null;
  categoryName: string;
  stock: number;
  unit: string;
  cost: number | null;
  salePrice: number;
  saleValue: number;
}

export interface InventoryValueReport {
  generatedAt: string;
  generatedDate: string;
  business: {
    id: string;
    name: string;
    slug: string | null;
    currency: string;
    currencySymbol: string;
    wholesaleEnabled: boolean;
  };
  currency: string;
  currencySymbol: string;
  filters: {
    categoryId: string | null;
    search: string | null;
  };
  totals: InventoryValueTotals;
  byCategory: InventoryValueCategoryRow[];
  products: InventoryValueProductRow[];
  warnings: {
    withoutCost: {
      count: number;
      saleValue: number;
      items: InventoryValueWarningItem[];
    };
    negativeStock: {
      count: number;
      items: InventoryValueWarningItem[];
    };
    costAbovePrice: {
      count: number;
      items: InventoryValueWarningItem[];
    };
  };
}


