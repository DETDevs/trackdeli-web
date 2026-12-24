import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import { Link, useLocation } from "react-router-dom";
import {
  Package,
  MagnifyingGlass,
  WarningCircle,
  ArrowsClockwise,
  Plus,
  Tag,
  PencilSimple,
  Trash,
  ArrowsDownUp,
  CaretLeft,
  CaretRight,
  CaretDown,
  SlidersHorizontal,
  Info,
  UploadSimple,
  Truck,
  Barcode,
  Printer,
  ChartBar,
  X,
} from "@phosphor-icons/react";
import {
  PosProductItem,
  PosCategory,
  PosSettingsData,
  PosPoliciesData,
  PosInventoryAdjustmentType,
  type PharmacyItemType,
  type SharedCatalogWarning,
  getPosProducts,
  getPosCategories,
  getPosProductFields,
  getPosExpiringBatches,
  getMyBusiness,
  getPosSettings,
  getPosPolicies,
} from "api-client";
import { useAuthStore } from "../../store/auth.store";
import { useUserPermissions } from "../../utils/userPermissions";
import { formatCurrency, formatQuantity } from "../../utils/formatters";
import { BarcodeScanButton } from "../../components/common/BarcodeScanButton";
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from "../../utils/barcodeMatching";
import {
  isPharmacyIndustry,
  resolvePharmacyItemType,
} from "../../utils/productIndustryRules";
import {
  resolveCatalogItemKind,
  getServiceComponentsCount,
} from "../../utils/catalogItemKind";
import { formatCatalogStockWithForms } from "../../utils/presentationHelpers";
import { getExpiryRelativeInfo } from "../../utils/batchStatus";
import { isBatchExpiredDate, round3 } from "../../utils/batchExpiry";
import { getManaguaTodayYMD } from "../../utils/dateManagua";
import { ProductModal } from "../../components/pos/inventory/ProductModal";
import { ProductBatchesModal } from "../../components/pos/inventory/ProductBatchesModal";
import { CategoriesModal } from "../../components/pos/inventory/CategoriesModal";
import { SuppliersListModal } from "../../components/pos/inventory/SuppliersListModal";
import { StockAdjustmentModal } from "../../components/pos/inventory/StockAdjustmentModal";
import { DeleteProductConfirmModal } from "../../components/pos/inventory/DeleteProductConfirmModal";
import { ImportCatalogModal } from "../../components/pos/inventory/ImportCatalogModal";
import { GenerateMissingBarcodesModal } from "../../components/pos/inventory/GenerateMissingBarcodesModal";
import {
  CategorySelector,
  normalizeCategorySearch,
  type CategorySelectorItem,
} from "../../components/pos/CategorySelector";

type StockFilterType = "all" | "low" | "near_low" | "out" | "no_cost";
type SortOrderType =
  | "name_asc"
  | "name_desc"
  | "stock_asc"
  | "stock_desc"
  | "price_asc"
  | "price_desc";

const formatUnitLabel = (unit?: string): string => {
  const u = (unit || "UND").trim().toUpperCase();
  switch (u) {
    case "LB":
      return "por libra";
    case "KG":
      return "por kilo";
    case "LT":
      return "por litro";
    case "GAL":
      return "por galón";
    case "UND":
      return "por unidad";
    case "ROLLO":
      return "por rollo";
    case "MT":
      return "por metro";
    case "DOC":
      return "por docena";
    case "PAR":
      return "por par";
    case "CAJA":
      return "por caja";
    default:
      return `por ${u.toLowerCase()}`;
  }
};

export const PosInventoryPage: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const sharedCatalogEnabled = useAuthStore((s) => s.sharedCatalogEnabled);
  const userRole = String(user?.role || "").toUpperCase();
  const perms = useUserPermissions();
  const isLegacyManager =
    userRole === "SUPERADMIN" || userRole === "ENCARGADO";
  const canManageCatalog = perms.canEdit("catalog", isLegacyManager);
  const canViewCosts = perms.canViewCosts;
  const isReadOnlyRole = !canManageCatalog;

  // Data states
  const [products, setProducts] = useState<PosProductItem[]>([]);
  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [productFields, setProductFields] = useState<any[]>([]);
  const [business, setBusiness] = useState<any>(null);
  const [posSettings, setPosSettings] = useState<PosSettingsData | null>(null);
  const [policies, setPolicies] = useState<PosPoliciesData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters (persistencia de categoría en la sesión actual)
  const categorySessionKey = `pos_inventory_category_${user?.businessId || "default"}`;
  const recentCategoriesKey = `pos_recent_categories_${user?.businessId || "default"}`;
  const [searchTerm, setSearchTerm] = useState("");
  const [remoteBarcodeProducts, setRemoteBarcodeProducts] = useState<PosProductItem[]>([]);
  const catalogSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    if (typeof window === "undefined") return "all";
    try {
      return window.sessionStorage.getItem(categorySessionKey) || "all";
    } catch {
      return "all";
    }
  });
  const [stockFilter, setStockFilter] = useState<StockFilterType>(() => {
    const st = (location.state as any) || null;
    const raw = String(st?.stockFilter || st?.filter || "").toLowerCase();
    return ["all", "low", "near_low", "out", "no_cost"].includes(raw)
      ? (raw as StockFilterType)
      : "all";
  });
  const [sortBy, setSortBy] = useState<SortOrderType>("name_asc");
  const [pharmacyTypeFilter, setPharmacyTypeFilter] = useState<
    "all" | PharmacyItemType
  >("all");
  const [detectedPharmacyFromProducts, setDetectedPharmacyFromProducts] =
    useState(false);
  const [expiredQtyByProduct, setExpiredQtyByProduct] = useState<
    Record<string, number>
  >({});
  const [expandedVariantIds, setExpandedVariantIds] = useState<Set<string>>(
    new Set(),
  );

  const toggleExpandVariants = (productId: string) => {
    setExpandedVariantIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  useEffect(() => {
    const st = (location.state as any) || null;
    if (!st) return;
    const raw = String(st.stockFilter || st.filter || "").toLowerCase();
    if (["all", "low", "near_low", "out", "no_cost"].includes(raw)) {
      setStockFilter(raw as StockFilterType);
      setPage(1);
    }
  }, [location.state]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(categorySessionKey, selectedCategoryId);
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  }, [categorySessionKey, selectedCategoryId]);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Modals
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<PosProductItem | null>(
    null,
  );

  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [isSuppliersModalOpen, setIsSuppliersModalOpen] = useState(false);

  const [isAdjustStockModalOpen, setIsAdjustStockModalOpen] = useState(false);
  const [productToAdjust, setProductToAdjust] = useState<PosProductItem | null>(
    null,
  );
  const [adjustmentPreset, setAdjustmentPreset] = useState<{
    initialType?: PosInventoryAdjustmentType;
    initialBatchId?: string;
    initialBatchNumber?: string;
    initialQty?: number;
  } | null>(null);

  const [isBatchesModalOpen, setIsBatchesModalOpen] = useState(false);
  const [productForBatches, setProductForBatches] =
    useState<PosProductItem | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<PosProductItem | null>(
    null,
  );

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isGenerateMissingBarcodesOpen, setIsGenerateMissingBarcodesOpen] =
    useState(false);
  const [sharedCatalogWarnings, setSharedCatalogWarnings] = useState<
    SharedCatalogWarning[]
  >([]);
  const hasSharedCatalog = Boolean(
    sharedCatalogEnabled ||
      (user?.business?.sharedCatalogEnabled === undefined &&
        business?.sharedCatalogEnabled),
  );
  useEffect(() => {
    setSharedCatalogWarnings([]);
    setPharmacyTypeFilter("all");
    setDetectedPharmacyFromProducts(false);
  }, [user?.businessId]);
  const businessIdParam =
    userRole === "SUPERADMIN" ? user?.businessId : undefined;

  // Currency & batch policy
  const currency = business?.currency || "NIO";
  const isPharmacy = useMemo(
    () =>
      isPharmacyIndustry(business || (user as any)?.business, productFields) ||
      detectedPharmacyFromProducts,
    [business, user, productFields, detectedPharmacyFromProducts],
  );
  const businessTracksBatches = Boolean(
    business?.tracksBatches ?? (user as any)?.business?.tracksBatches,
  );
  const todayManagua = getManaguaTodayYMD();

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [
        prodsData,
        catsData,
        fieldsData,
        bizData,
        settingsData,
        policiesData,
        expiringRes,
      ] = await Promise.all([
        getPosProducts({
          isActive: true,
          groupVariants: true,
          pharmacyItemType:
            pharmacyTypeFilter !== "all" ? pharmacyTypeFilter : undefined,
        }),
        getPosCategories().catch(() => []),
        getPosProductFields().catch(() => []),
        getMyBusiness().catch(() => null),
        getPosSettings().catch(() => null),
        getPosPolicies().catch(() => null),
        canManageCatalog
          ? getPosExpiringBatches(30).catch(() => null)
          : Promise.resolve(null),
      ]);
      setProductFields(Array.isArray(fieldsData) ? fieldsData : []);
      const expMap: Record<string, number> = {};
      if (expiringRes && Array.isArray(expiringRes.items)) {
        for (const b of expiringRes.items) {
          const qty = Number(b.quantity ?? 0);
          const pid = b.product?.id;
          if (pid && qty > 0 && isBatchExpiredDate(b.expiryDate)) {
            expMap[pid] = round3((expMap[pid] || 0) + qty);
          }
        }
      }
      setExpiredQtyByProduct(expMap);
      const validProducts = Array.isArray(prodsData) ? prodsData : [];
      setProducts(validProducts);
      if (
        validProducts.some(
          (p) =>
            p.pharmacyItemType === "MEDICINE" ||
            p.pharmacyItemType === "SUPPLY",
        )
      ) {
        setDetectedPharmacyFromProducts(true);
      }
      const validCategories = Array.isArray(catsData) ? catsData : [];
      setCategories(validCategories);
      if (validCategories.length > 0) {
        setSelectedCategoryId((prev) =>
          prev !== "all" && !validCategories.some((c) => c.id === prev)
            ? "all"
            : prev,
        );
      }
      if (bizData) {
        setBusiness(bizData);
        if (bizData.sharedCatalogEnabled !== undefined) {
          useAuthStore.getState().syncBusinessFlags({
            id: bizData.id,
            sharedCatalogEnabled: Boolean(bizData.sharedCatalogEnabled),
          });
        }
      }
      if (settingsData) setPosSettings(settingsData);
      if (policiesData) setPolicies(policiesData);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          "No se pudo cargar el catálogo de productos. Inténtalo nuevamente.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [canManageCatalog, pharmacyTypeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectorCategories = useMemo<CategorySelectorItem[]>(() => {
    const counts: Record<string, number> = {};
    products.forEach((p) => {
      const catId = p.categoryId || p.category?.id;
      if (catId) counts[catId] = (counts[catId] || 0) + 1;
    });
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      count: counts[c.id] ?? c._count?.products ?? 0,
    }));
  }, [categories, products]);

  // Client-side filtering & sorting (incluye coincidencias remotas por código de barras fuera de la lista actual)
  const allCatalogProducts = useMemo(() => {
    if (remoteBarcodeProducts.length === 0) return products;
    const seen = new Set(products.map((p) => p.id));
    const extras = remoteBarcodeProducts.filter((p) => !seen.has(p.id));
    return extras.length > 0 ? [...extras, ...products] : products;
  }, [products, remoteBarcodeProducts]);

  const filteredProducts = useMemo(() => {
    const rawSearch = searchTerm.trim();
    const term = normalizeCategorySearch(rawSearch);

    return allCatalogProducts.filter((p) => {
      // Category filter
      if (selectedCategoryId !== "all") {
        const catId = p.categoryId || p.category?.id;
        if (catId !== selectedCategoryId) return false;
      }

      // Stock status filter
      const isService = Boolean(p.isService || p.type === "SERVICE");
      const rawSt = p.stock ?? 0;
      const expQty = Number(p.expiredQty ?? expiredQtyByProduct[p.id] ?? 0);
      const sellable = Math.max(0, rawSt - expQty);
      const minSt = p.minStock ?? 0;

      if (stockFilter === "low") {
        if (isService || minSt <= 0 || sellable > minSt || sellable <= 0)
          return false;
      } else if (stockFilter === "near_low") {
        if (
          isService ||
          minSt <= 0 ||
          sellable <= minSt ||
          sellable > Math.max(minSt + 2, Math.ceil(minSt * 1.35))
        ) {
          return false;
        }
      } else if (stockFilter === "out") {
        if (isService || sellable > 0) return false;
      } else if (stockFilter === "no_cost") {
        if (p.cost && p.cost > 0) return false;
      }

      // Search term filter (accent-insensitive + equivalencia UPC-A / EAN-13 en producto, formas y variantes)
      if (term) {
        const nameNorm = normalizeCategorySearch(p.name || "");
        const skuNorm = normalizeCategorySearch(p.sku || "");
        const barcodeNorm = normalizeCategorySearch(p.barcode || "");
        const catNorm = normalizeCategorySearch(p.category?.name || "");
        const matchesEquivalentBarcode =
          barcodesMatchEquivalent(p.barcode, rawSearch) ||
          (Array.isArray(p.presentations) &&
            p.presentations.some((pr) => barcodesMatchEquivalent(pr.barcode, rawSearch))) ||
          (Array.isArray(p.variants) &&
            p.variants.some((va) => barcodesMatchEquivalent(va.barcode, rawSearch)));
        if (
          !matchesEquivalentBarcode &&
          !nameNorm.includes(term) &&
          !skuNorm.includes(term) &&
          !barcodeNorm.includes(term) &&
          !catNorm.includes(term)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    allCatalogProducts,
    searchTerm,
    selectedCategoryId,
    stockFilter,
    expiredQtyByProduct,
  ]);

  // Sorted products
  const sortedProducts = useMemo(() => {
    const list = [...filteredProducts];
    list.sort((a, b) => {
      switch (sortBy) {
        case "name_desc":
          return (b.name || "").localeCompare(a.name || "");
        case "stock_asc":
          return (a.stock ?? 0) - (b.stock ?? 0);
        case "stock_desc":
          return (b.stock ?? 0) - (a.stock ?? 0);
        case "price_asc":
          return (a.price ?? 0) - (b.price ?? 0);
        case "price_desc":
          return (b.price ?? 0) - (a.price ?? 0);
        case "name_asc":
        default:
          return (a.name || "").localeCompare(b.name || "");
      }
    });
    return list;
  }, [filteredProducts, sortBy]);

  // Paginated products
  const totalPages = Math.max(1, Math.ceil(sortedProducts.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedProducts.slice(start, start + pageSize);
  }, [sortedProducts, currentPage, pageSize]);

  // Handlers
  const handleOpenCreate = () => {
    setProductToEdit(null);
    setIsProductModalOpen(true);
  };

  const handleOpenEdit = (p: PosProductItem) => {
    setProductToEdit(p);
    setIsProductModalOpen(true);
  };

  const handleOpenAdjust = (
    p: PosProductItem,
    preset?: {
      initialType?: PosInventoryAdjustmentType;
      initialBatchId?: string;
      initialBatchNumber?: string;
      initialQty?: number;
    },
  ) => {
    setProductToAdjust(p);
    setAdjustmentPreset(preset || null);
    setIsAdjustStockModalOpen(true);
  };

  const handleOpenBatches = (p: PosProductItem) => {
    setProductForBatches(p);
    setIsBatchesModalOpen(true);
  };

  const renderBatchPill = (p: PosProductItem) => {
    const isTracked = Boolean(
      p.tracksBatches ||
      p.hasBatches ||
      (p.activeBatchCount ?? 0) > 0 ||
      (p.batchesCount ?? 0) > 0,
    );
    if (!isTracked) return null;

    const count = p.activeBatchCount ?? p.batchesCount ?? 0;
    const countText =
      count > 0 ? `${count} ${count === 1 ? "lote" : "lotes"}` : "Sin lotes";

    if (p.nextExpiryDate) {
      const rel = getExpiryRelativeInfo(p.nextExpiryDate, todayManagua);
      return (
        <button
          type="button"
          onClick={() => handleOpenBatches(p)}
          title="Ver y editar lotes y vencimientos"
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border transition-opacity hover:opacity-90 ${rel.badgeClass}`}
        >
          <Tag size={12} weight="bold" />
          <span>
            {countText} · {rel.text}
          </span>
        </button>
      );
    }

    if (count > 0) {
      return (
        <button
          type="button"
          onClick={() => handleOpenBatches(p)}
          title="Ver y completar fechas de vencimiento"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-950/60"
        >
          <Tag size={12} weight="bold" />
          <span>{countText} · Sin fecha</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => handleOpenBatches(p)}
        title="Gestionar lotes"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950/60"
      >
        <Tag size={12} weight="bold" />
        <span>Lotes · Sin stock</span>
      </button>
    );
  };

  const handleOpenDelete = (p: PosProductItem) => {
    setProductToDelete(p);
    setIsDeleteModalOpen(true);
  };

  const getProductStatus = (p: PosProductItem) => {
    const itemKind = resolveCatalogItemKind(p);
    if (itemKind === "COMBO") {
      return {
        label: "Combo",
        color: "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60",
      };
    }
    if (itemKind === "SERVICE") {
      return {
        label: "Servicio",
        color: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60",
      };
    }
    const rawSt = p.stock ?? 0;
    const expQty = Number(p.expiredQty ?? expiredQtyByProduct[p.id] ?? 0);
    const sellable = Math.max(0, rawSt - expQty);
    const minSt = p.minStock ?? 0;

    if (sellable <= 0) {
      if (rawSt > 0 && expQty > 0) {
        return {
          label: "100% vencido",
          color: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60",
        };
      }
      return {
        label: "Agotado",
        color: "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60",
      };
    }
    if (minSt > 0 && sellable <= minSt) {
      return {
        label: "Bajo mínimo",
        color: "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60",
      };
    }
    if (minSt > 0 && sellable <= Math.max(minSt + 2, Math.ceil(minSt * 1.35))) {
      return {
        label: "Próximo a mín.",
        color: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60",
      };
    }
    return {
      label: "Normal",
      color: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60",
    };
  };

  return (
    <div className="space-y-4 pb-12 max-w-7xl mx-auto px-2 sm:px-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-base shadow-2xs">
            <Package size={22} weight="duotone" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-nx-ink tracking-tight">
                Catálogo de productos
              </h1>
              {isReadOnlyRole && (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                  Solo lectura
                </span>
              )}
            </div>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Administración de productos, precios, categorías y ajustes de
              existencias
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadData()}
            className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5"
            title="Actualizar listado"
          >
            <ArrowsClockwise
              size={16}
              className={isLoading ? "animate-spin" : ""}
            />
            <span className="hidden sm:inline">Actualizar</span>
          </button>

          {canManageCatalog && (
            <>
              <button
                type="button"
                onClick={() => setIsCategoriesModalOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5"
              >
                <Tag size={16} weight="bold" />
                <span>Categorías</span>
              </button>

              <button
                type="button"
                onClick={() => setIsSuppliersModalOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
              >
                <Truck size={16} weight="bold" />
                <span>Proveedores</span>
              </button>

              <button
                type="button"
                onClick={() => setIsGenerateMissingBarcodesOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
              >
                <Barcode size={16} weight="bold" />
                <span>Generar códigos faltantes</span>
              </button>

              <Link
                to="/pos/labels"
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5"
              >
                <Printer size={16} weight="bold" />
                <span>Imprimir etiquetas</span>
              </Link>

              <Link
                to="/reports"
                state={{ tab: "inventory_value" }}
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5"
              >
                <ChartBar size={16} weight="bold" />
                <span>Valor del inventario</span>
              </Link>

              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
              >
                <UploadSimple size={16} weight="bold" />
                <span>Importar catálogo</span>
              </button>

              <button
                type="button"
                onClick={handleOpenCreate}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white hover:bg-purple-700 text-xs font-semibold transition-colors shadow-2xs flex items-center gap-1.5"
              >
                <Plus size={16} weight="bold" />
                <span>Nuevo producto</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 p-4 rounded-2xl flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200 shadow-2xs">
          <WarningCircle size={20} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => loadData()}
              className="mt-1 font-bold underline hover:text-red-900 dark:hover:text-red-200"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}

      {/* Filtros y Buscador */}
      <div className="bg-nx-surface p-4 rounded-2xl border border-nx-border shadow-2xs space-y-3">
        {/* Fila 1: Buscador y Selector de Categoría */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Buscador */}
          <div className="flex items-center gap-2 lg:col-span-2">
            <div className="relative flex-1 min-w-0">
              <MagnifyingGlass
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
              />
              <input
                ref={catalogSearchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  if (!e.target.value.trim()) setRemoteBarcodeProducts([]);
                  setPage(1);
                }}
                placeholder="Buscar por nombre, código de barras o SKU..."
                className="w-full h-11 pl-9 pr-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink placeholder:text-nx-ink-3 bg-nx-surface-2/50 focus:bg-nx-surface focus:outline-none focus:border-purple-600 shadow-2xs"
              />
            </div>
            <BarcodeScanButton
              title="Escanear código en catálogo"
              testId="catalog-scan-btn"
              onManualEntry={() => catalogSearchInputRef.current?.focus()}
              onDetected={async (code) => {
                setSelectedCategoryId("all");
                setStockFilter("all");
                setPage(1);
                const localHit = products.find(
                  (p) =>
                    barcodesMatchEquivalent(p.barcode, code) ||
                    (Array.isArray(p.presentations) &&
                      p.presentations.some((pr) => barcodesMatchEquivalent(pr.barcode, code))) ||
                    (Array.isArray(p.variants) &&
                      p.variants.some((va) => barcodesMatchEquivalent(va.barcode, code))),
                );
                if (localHit) {
                  setSearchTerm(code);
                  toast.success(`Producto encontrado: ${localHit.name}`);
                  return;
                }
                const apiHit = await lookupProductByBarcodeViaApi(code, user?.businessId);
                if (apiHit.status === "found") {
                  setRemoteBarcodeProducts((prev) =>
                    prev.some((x) => x.id === apiHit.product.id)
                      ? prev
                      : [apiHit.product, ...prev],
                  );
                  setSearchTerm(apiHit.product.barcode || apiHit.matchedCode || code);
                  toast.success(`Producto encontrado: ${apiHit.product.name}`);
                } else if (apiHit.status === "error") {
                  setSearchTerm(code);
                  toast.error("No se pudo comprobar");
                } else {
                  setSearchTerm(code);
                  toast.error("No encontramos ningún producto con ese código.");
                }
              }}
            />
          </div>

          {/* Categoría */}
          <CategorySelector
            categories={selectorCategories}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={(categoryId) => {
              setSelectedCategoryId(categoryId);
              setPage(1);
            }}
            totalProductsCount={products.length}
            allValue="all"
            compactVariant="select"
            recentStorageKey={recentCategoriesKey}
          />

          {/* Orden */}
          <div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOrderType)}
              className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink-2 bg-nx-surface-2/50 focus:bg-nx-surface focus:outline-none focus:border-purple-600 shadow-2xs cursor-pointer"
            >
              <option value="name_asc">Nombre: A → Z</option>
              <option value="name_desc">Nombre: Z → A</option>
              <option value="stock_asc">Existencia: menor a mayor</option>
              <option value="stock_desc">Existencia: mayor a menor</option>
              <option value="price_asc">Precio: menor a mayor</option>
              <option value="price_desc">Precio: mayor a menor</option>
            </select>
          </div>
        </div>

        {/* Fila 2: Pills de Estado de Stock */}
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-nx-border">
          <span className="text-xs font-semibold text-nx-ink-2 mr-1 flex items-center gap-1">
            <SlidersHorizontal size={14} />
            <span>Filtro:</span>
          </span>

          <button
            type="button"
            onClick={() => {
              setStockFilter("all");
              setPage(1);
            }}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors shadow-2xs ${
              stockFilter === "all"
                ? "bg-purple-600 text-white"
                : "bg-nx-surface-2 text-nx-ink-2 hover:bg-nx-surface-2 border border-nx-border-strong"
            }`}
          >
            Todos ({products.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setStockFilter("low");
              setPage(1);
            }}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors shadow-2xs ${
              stockFilter === "low"
                ? "bg-amber-600 text-white"
                : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60"
            }`}
          >
            Bajo mínimo
          </button>

          <button
            type="button"
            onClick={() => {
              setStockFilter("near_low");
              setPage(1);
            }}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors shadow-2xs ${
              stockFilter === "near_low"
                ? "bg-blue-600 text-white"
                : "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60"
            }`}
          >
            Próximo a mínimo
          </button>

          <button
            type="button"
            onClick={() => {
              setStockFilter("out");
              setPage(1);
            }}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors shadow-2xs ${
              stockFilter === "out"
                ? "bg-red-600 text-white"
                : "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 border border-red-200 dark:border-red-800/60"
            }`}
          >
            Agotados
          </button>

          {canViewCosts && (
            <button
              type="button"
              onClick={() => {
                setStockFilter("no_cost");
                setPage(1);
              }}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors shadow-2xs ${
                stockFilter === "no_cost"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink"
                  : "bg-nx-surface-2 text-nx-ink-2 hover:bg-nx-surface-2 border border-nx-border-strong"
              }`}
            >
              Sin costo
            </button>
          )}

          {isPharmacy && (
            <div className="flex items-center gap-1.5 sm:ml-auto flex-wrap">
              <span className="text-xs font-semibold text-nx-ink-2">Tipo:</span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong">
                {(
                  [
                    { value: "all", label: "Todos" },
                    { value: "MEDICINE", label: "Medicamento" },
                    { value: "SUPPLY", label: "Insumo" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setPharmacyTypeFilter(opt.value);
                      setPage(1);
                    }}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                      pharmacyTypeFilter === opt.value
                        ? "bg-purple-600 text-white shadow-2xs"
                        : "text-nx-ink-2 hover:text-nx-ink"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Avisos de réplica del catálogo compartido (no bloqueantes) */}
      {sharedCatalogWarnings.length > 0 && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 flex items-start justify-between gap-3 shadow-2xs"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <WarningCircle
              size={18}
              weight="fill"
              className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
            />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold text-amber-950 dark:text-amber-200">
                El producto se guardó, pero hubo avisos al replicar en otras sucursales:
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-amber-900 dark:text-amber-200">
                {sharedCatalogWarnings.map((w, idx) => (
                  <li key={`${w.businessId}-${w.code}-${idx}`}>
                    {w.businessName ? (
                      <strong className="font-semibold">{w.businessName}: </strong>
                    ) : null}
                    {w.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSharedCatalogWarnings([])}
            aria-label="Cerrar avisos"
            className="p-1 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Contenido: Tabla Desktop + Tarjetas Móvil */}
      {isLoading ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-12 text-center space-y-3 shadow-2xs">
          <div className="w-8 h-8 border-3 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-nx-ink-2 text-xs">
            Cargando catálogo de productos...
          </p>
        </div>
      ) : paginatedProducts.length === 0 ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-12 text-center shadow-2xs space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-300 flex items-center justify-center mx-auto">
            <Package size={26} />
          </div>
          <h2 className="font-bold text-sm text-nx-ink">
            No se encontraron productos
          </h2>
          <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
            {searchTerm ||
            selectedCategoryId !== "all" ||
            stockFilter !== "all" ||
            pharmacyTypeFilter !== "all"
              ? "No hay productos que coincidan con los filtros aplicados."
              : "Aún no has agregado productos a tu catálogo."}
          </p>
          {searchTerm ||
          selectedCategoryId !== "all" ||
          stockFilter !== "all" ||
          pharmacyTypeFilter !== "all" ? (
            <button
              type="button"
              onClick={() => {
                setSearchTerm("");
                setSelectedCategoryId("all");
                setStockFilter("all");
                setPharmacyTypeFilter("all");
                setPage(1);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink hover:opacity-90 text-xs font-semibold transition-colors shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Limpiar filtros</span>
            </button>
          ) : canManageCatalog ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white hover:bg-purple-700 text-xs font-semibold transition-colors shadow-2xs inline-flex items-center gap-1.5"
            >
              <Plus size={16} weight="bold" />
              <span>Crear mi primer producto</span>
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {/* Vista Escritorio: Tabla completa */}
          <div className="hidden lg:block bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-nx-ink-2">
                <thead className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3.5">Producto</th>
                    <th className="px-4 py-3.5">Categoría</th>
                    <th className="px-4 py-3.5">Código / SKU</th>
                    {canManageCatalog && (
                      <th className="px-4 py-3.5 text-right">Costo</th>
                    )}
                    <th className="px-4 py-3.5 text-right">Precio venta</th>
                    <th className="px-4 py-3.5 text-right">Existencia</th>
                    <th className="px-4 py-3.5 text-center">Estado</th>
                    <th className="px-4 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {paginatedProducts.map((p) => {
                    const status = getProductStatus(p);
                    const itemKind = resolveCatalogItemKind(p);
                    const isService = itemKind !== "PRODUCT";
                    const compCount = getServiceComponentsCount(p);
                    const wp = p.wholesalePrice ?? (p as any).wholesale_price;
                    const wmq =
                      p.wholesaleMinQty ?? (p as any).wholesale_min_qty;
                    const hasBatches = Boolean(
                      p.hasBatches ||
                      p.tracksBatches ||
                      (p.activeBatchCount ?? 0) > 0 ||
                      (p.batchesCount ?? 0) > 0,
                    );
                    const hasComponents = Boolean(
                      p.components && p.components.length > 0,
                    );
                    const hasPresentations = Boolean(
                      p.presentations && p.presentations.length > 0,
                    );
                    const isVariantParent = Boolean(p.isVariantParent);
                    const variantsCount = p.variants?.length || 0;
                    const isExpanded = expandedVariantIds.has(p.id);
                    const effectiveStock =
                      isVariantParent &&
                      Array.isArray(p.variants) &&
                      p.variants.length > 0
                        ? p.variants.reduce((acc, v) => acc + (v.stock || 0), 0)
                        : (p.stock ?? 0);
                    const activeVariants =
                      isVariantParent && Array.isArray(p.variants)
                        ? p.variants.filter((v: any) => v.isActive !== false)
                        : [];
                    const variantPrices = activeVariants.map((v: any) =>
                      Number(v.price ?? p.price),
                    );
                    const minVariantPrice =
                      variantPrices.length > 0
                        ? Math.min(...variantPrices)
                        : Number(p.price);
                    const maxVariantPrice =
                      variantPrices.length > 0
                        ? Math.max(...variantPrices)
                        : Number(p.price);
                    const priceDisplay =
                      isVariantParent && variantPrices.length > 0
                        ? minVariantPrice === maxVariantPrice
                          ? formatCurrency(minVariantPrice, currency)
                          : `${formatCurrency(minVariantPrice, currency)} – ${formatCurrency(maxVariantPrice, currency)}`
                        : formatCurrency(p.price, currency);

                    return (
                      <React.Fragment key={p.id}>
                        <tr className="hover:bg-nx-surface-2/70 transition-colors">
                          {/* Foto, Nombre y pills */}
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              {p.imageUrl ? (
                                <img
                                  src={p.imageUrl}
                                  alt={p.name}
                                  className="w-10 h-10 rounded-xl object-cover border border-nx-border-strong shrink-0 bg-nx-surface-2"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-xl bg-nx-surface-2 border border-nx-border-strong flex items-center justify-center text-nx-ink-3 shrink-0">
                                  <Package size={20} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-nx-ink">
                                    {p.name}
                                  </span>
                                  {isPharmacy && !isService && (() => {
                                    const pType = resolvePharmacyItemType(p);
                                    return (
                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
                                          pType === "SUPPLY"
                                            ? "bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong"
                                            : "bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800/60"
                                        }`}
                                      >
                                        {pType === "SUPPLY"
                                          ? "Insumo"
                                          : "Medicamento"}
                                      </span>
                                    );
                                  })()}
                                  {hasSharedCatalog && Boolean(p.isShared || p.sharedProductId) && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800/60">
                                      Compartido
                                    </span>
                                  )}
                                  {hasSharedCatalog &&
                                    Boolean(p.isShared || p.sharedProductId) &&
                                    Boolean(p.priceOverridden) && (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                                        Precio propio
                                      </span>
                                    )}
                                  {isVariantParent && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpandVariants(p.id)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 transition-colors cursor-pointer"
                                      title={
                                        isExpanded
                                          ? "Ocultar variantes"
                                          : "Mostrar variantes"
                                      }
                                    >
                                      <span>{variantsCount} variantes</span>
                                      <CaretDown
                                        size={12}
                                        weight="bold"
                                        className={`transition-transform duration-200 ${
                                          isExpanded ? "rotate-180" : ""
                                        }`}
                                      />
                                    </button>
                                  )}
                                  {hasPresentations &&
                                    (() => {
                                      const activeFormsCount =
                                        (p.presentations || []).filter(
                                          (pr) => pr.isActive !== false,
                                        ).length ||
                                        p.presentations?.length ||
                                        0;
                                      return (
                                        <span
                                          title={`${activeFormsCount} ${activeFormsCount === 1 ? "forma de venta" : "formas de venta"}`}
                                          className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60"
                                        >
                                          {activeFormsCount}{" "}
                                          {activeFormsCount === 1
                                            ? "forma"
                                            : "formas"}
                                        </span>
                                      );
                                    })()}
                                  {wp && wmq && wmq >= 2 && (
                                    <span
                                      title={`Precio mayorista ${formatCurrency(wp, currency)} a partir de ${wmq} unidades`}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60"
                                    >
                                      Mayor ≥ {wmq}
                                    </span>
                                  )}
                                  {hasBatches && renderBatchPill(p)}
                                  {itemKind === "PRODUCT" &&
                                    (Boolean(p.isRecipe) || hasComponents) && (
                                      <span
                                        title="Contiene receta de insumos"
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60"
                                      >
                                        <Info size={12} weight="bold" />
                                        <span>Receta</span>
                                      </span>
                                    )}
                                  {itemKind === "SERVICE" && compCount > 0 && (
                                    <span
                                      title="Servicio con insumos del inventario"
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60"
                                    >
                                      Con {compCount}{" "}
                                      {compCount === 1 ? "insumo" : "insumos"}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Categoría */}
                          <td className="px-4 py-3.5 text-nx-ink-2 whitespace-nowrap">
                            {p.category?.name || "Sin categoría"}
                          </td>

                          {/* SKU / Barcode */}
                          <td className="px-4 py-3.5 font-mono text-xs text-nx-ink-2 whitespace-nowrap">
                            {p.sku || p.barcode || "—"}
                          </td>

                          {/* Costo (solo Encargado/Superadmin) */}
                          {canManageCatalog && (
                            <td className="px-4 py-3.5 text-right whitespace-nowrap text-nx-ink-2">
                              {p.cost != null && p.cost > 0
                                ? formatCurrency(p.cost, currency)
                                : "—"}
                            </td>
                          )}

                          {/* Precio */}
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="font-bold text-nx-ink">
                              {priceDisplay}
                            </div>
                            {wp && wmq && (
                              <div className="text-xs text-purple-700 dark:text-purple-300">
                                Mayor: {formatCurrency(wp, currency)}
                              </div>
                            )}
                          </td>

                          {/* Existencia */}
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {isService ? (
                              <span className="text-nx-ink-3 font-medium">
                                Ilimitado
                              </span>
                            ) : (
                              <div>
                                <span
                                  className={`font-bold ${
                                    effectiveStock <= 0
                                      ? "text-red-700 dark:text-red-300"
                                      : effectiveStock <= (p.minStock ?? 0)
                                        ? "text-amber-800 dark:text-amber-200"
                                        : "text-nx-ink"
                                  }`}
                                >
                                  {hasPresentations
                                    ? formatCatalogStockWithForms(
                                        effectiveStock,
                                        p,
                                      )
                                    : formatQuantity(effectiveStock, p.unit)}
                                </span>
                                {!hasPresentations && (
                                  <div className="text-xs text-nx-ink-2 font-normal">
                                    {formatUnitLabel(p.unit)}
                                  </div>
                                )}
                                {p.minStock != null && p.minStock > 0 && (
                                  <div className="text-xs text-nx-ink-3">
                                    Mín: {formatQuantity(p.minStock, p.unit)}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Estado */}
                          <td className="px-4 py-3.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${status.color}`}
                            >
                              {status.label}
                            </span>
                          </td>

                          {/* Acciones */}
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {canManageCatalog ? (
                              <div className="flex items-center justify-end gap-1">
                                {!isService && !isVariantParent && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAdjust(p)}
                                    className="min-h-[38px] px-2.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-medium transition-colors shadow-2xs flex items-center gap-1"
                                    title="Ajustar existencia"
                                  >
                                    <ArrowsDownUp size={15} />
                                    <span>Ajustar</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenEdit(p)}
                                  className="w-10 h-10 flex items-center justify-center rounded-xl text-nx-ink-2 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition-colors"
                                  title="Editar producto"
                                  aria-label="Editar"
                                >
                                  <PencilSimple size={18} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleOpenDelete(p)}
                                  className="w-10 h-10 flex items-center justify-center rounded-xl text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
                                  title="Desactivar producto"
                                  aria-label="Desactivar"
                                >
                                  <Trash size={18} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(p)}
                                className="min-h-[38px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-semibold transition-colors shadow-2xs inline-flex items-center gap-1"
                                title="Ver detalle del producto"
                              >
                                <MagnifyingGlass size={15} />
                                <span>Ver</span>
                              </button>
                            )}
                          </td>
                        </tr>

                        {/* Filas desplegables de variantes (Ticket 294) */}
                        {isVariantParent &&
                          isExpanded &&
                          Array.isArray(p.variants) &&
                          p.variants.map((v) => (
                            <tr
                              key={v.id}
                              className="bg-indigo-50/25 dark:bg-indigo-950/40 border-b border-indigo-100/60 dark:border-indigo-800/60 hover:bg-indigo-50/45 dark:hover:bg-indigo-950/60 transition-colors"
                            >
                              <td className="px-4 py-2.5 pl-14">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs text-indigo-400 font-mono">
                                    ↳
                                  </span>
                                  {v.imageUrl ? (
                                    <img
                                      src={v.imageUrl}
                                      alt={v.name}
                                      className="w-7 h-7 rounded-lg object-cover border border-nx-border-strong shrink-0"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-lg bg-indigo-100/70 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-300 text-xs font-bold shrink-0">
                                      V
                                    </div>
                                  )}
                                  <span className="font-semibold text-nx-ink text-xs">
                                    {v.name}
                                  </span>
                                  {!v.isActive && (
                                    <span className="px-1.5 py-0.2 rounded text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                                      Inactiva
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-xs text-nx-ink-2 whitespace-nowrap">
                                {p.category?.name || "—"}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-xs text-nx-ink-2 whitespace-nowrap">
                                {v.sku || v.barcode || "—"}
                              </td>
                              {canManageCatalog && (
                                <td className="px-4 py-2.5 text-right whitespace-nowrap text-xs text-nx-ink-2">
                                  {v.cost != null && v.cost > 0
                                    ? formatCurrency(v.cost, currency)
                                    : "—"}
                                </td>
                              )}
                              <td className="px-4 py-2.5 text-right whitespace-nowrap text-xs font-bold text-nx-ink">
                                {formatCurrency(v.price, currency)}
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap text-xs font-semibold text-nx-ink">
                                {formatQuantity(v.stock, p.unit)}
                              </td>
                              <td className="px-4 py-2.5 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                    v.isActive
                                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60"
                                      : "bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong"
                                  }`}
                                >
                                  {v.isActive ? "Activa" : "Inactiva"}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                {canManageCatalog && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(p)}
                                    className="min-h-[30px] px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-medium transition-colors shadow-2xs inline-flex items-center gap-1"
                                    title="Editar variantes en el producto"
                                  >
                                    <PencilSimple size={13} />
                                    <span>Editar</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vista Celular: Tarjetas legibles a 375 px */}
          <div className="lg:hidden space-y-3">
            {paginatedProducts.map((p) => {
              const status = getProductStatus(p);
              const itemKind = resolveCatalogItemKind(p);
              const isService = itemKind !== "PRODUCT";
              const compCount = getServiceComponentsCount(p);
              const wp = p.wholesalePrice ?? (p as any).wholesale_price;
              const wmq = p.wholesaleMinQty ?? (p as any).wholesale_min_qty;
              const hasBatches = Boolean(
                p.hasBatches ||
                p.tracksBatches ||
                (p.activeBatchCount ?? 0) > 0 ||
                (p.batchesCount ?? 0) > 0,
              );
              const hasComponents = Boolean(
                p.components && p.components.length > 0,
              );
              const hasPresentations = Boolean(
                p.presentations && p.presentations.length > 0,
              );
              const isVariantParent = Boolean(p.isVariantParent);
              const variantsCount = p.variants?.length || 0;
              const isExpanded = expandedVariantIds.has(p.id);
              const effectiveStock =
                isVariantParent &&
                Array.isArray(p.variants) &&
                p.variants.length > 0
                  ? p.variants.reduce((acc, v) => acc + (v.stock || 0), 0)
                  : (p.stock ?? 0);
              const activeVariants =
                isVariantParent && Array.isArray(p.variants)
                  ? p.variants.filter((v: any) => v.isActive !== false)
                  : [];
              const variantPrices = activeVariants.map((v: any) =>
                Number(v.price ?? p.price),
              );
              const minVariantPrice =
                variantPrices.length > 0
                  ? Math.min(...variantPrices)
                  : Number(p.price);
              const maxVariantPrice =
                variantPrices.length > 0
                  ? Math.max(...variantPrices)
                  : Number(p.price);
              const priceDisplay =
                isVariantParent && variantPrices.length > 0
                  ? minVariantPrice === maxVariantPrice
                    ? formatCurrency(minVariantPrice, currency)
                    : `${formatCurrency(minVariantPrice, currency)} – ${formatCurrency(maxVariantPrice, currency)}`
                  : formatCurrency(p.price, currency);

              return (
                <div
                  key={p.id}
                  className="bg-nx-surface border border-nx-border rounded-2xl p-4 shadow-2xs space-y-3"
                >
                  {/* Encabezado de tarjeta con foto y datos */}
                  <div className="flex items-start gap-3">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-12 h-12 rounded-xl object-cover border border-nx-border-strong shrink-0 bg-nx-surface-2"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-nx-surface-2 border border-nx-border-strong flex items-center justify-center text-nx-ink-3 shrink-0">
                        <Package size={22} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <h2 className="font-bold text-xs sm:text-sm text-nx-ink leading-snug">
                          {p.name}
                        </h2>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${status.color}`}
                        >
                          {status.label}
                        </span>
                      </div>
                      <p className="text-xs text-nx-ink-2 mt-0.5">
                        {p.category?.name || "Sin categoría"}
                        {p.sku && ` · SKU: ${p.sku}`}
                        {p.barcode && ` · ${p.barcode}`}
                      </p>
                    </div>
                  </div>

                  {/* Pills de Variantes / Presentaciones / Mayoreo / Lotes / Receta */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isPharmacy && !isService && (() => {
                      const pType = resolvePharmacyItemType(p);
                      return (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
                            pType === "SUPPLY"
                              ? "bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong"
                              : "bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800/60"
                          }`}
                        >
                          {pType === "SUPPLY" ? "Insumo" : "Medicamento"}
                        </span>
                      );
                    })()}
                    {hasSharedCatalog && Boolean(p.isShared || p.sharedProductId) && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800/60">
                        Compartido
                      </span>
                    )}
                    {hasSharedCatalog &&
                      Boolean(p.isShared || p.sharedProductId) &&
                      Boolean(p.priceOverridden) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                          Precio propio
                        </span>
                      )}
                    {isVariantParent && (
                      <button
                        type="button"
                        onClick={() => toggleExpandVariants(p.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 transition-colors"
                      >
                        <span>{variantsCount} variantes</span>
                        <CaretDown
                          size={12}
                          weight="bold"
                          className={`transition-transform duration-200 ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    )}
                    {hasPresentations &&
                      (() => {
                        const activeFormsCount =
                          (p.presentations || []).filter(
                            (pr) => pr.isActive !== false,
                          ).length ||
                          p.presentations?.length ||
                          0;
                        return (
                          <span
                            title={`${activeFormsCount} ${activeFormsCount === 1 ? "forma de venta" : "formas de venta"}`}
                            className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60"
                          >
                            {activeFormsCount}{" "}
                            {activeFormsCount === 1 ? "forma" : "formas"}
                          </span>
                        );
                      })()}
                    {wp && wmq && wmq >= 2 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60">
                        Mayor: {formatCurrency(wp, currency)} (≥ {wmq})
                      </span>
                    )}
                    {hasBatches && renderBatchPill(p)}
                    {itemKind === "PRODUCT" &&
                      (Boolean(p.isRecipe) || hasComponents) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                          <Info size={12} weight="bold" />
                          <span>Receta</span>
                        </span>
                      )}
                    {itemKind === "SERVICE" && compCount > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60">
                        Con {compCount} {compCount === 1 ? "insumo" : "insumos"}
                      </span>
                    )}
                  </div>

                  {/* Lista expandible de variantes en móvil */}
                  {isVariantParent &&
                    isExpanded &&
                    Array.isArray(p.variants) && (
                      <div className="p-2.5 rounded-xl bg-indigo-50/40 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/60 space-y-2">
                        <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                          Variantes ({p.variants.length})
                        </p>
                        <div className="space-y-1.5 divide-y divide-indigo-100/70 dark:divide-indigo-900/50">
                          {p.variants.map((v) => (
                            <div
                              key={v.id}
                              className="pt-1.5 first:pt-0 flex items-center justify-between text-xs gap-2"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-nx-ink block truncate">
                                  {v.name}
                                </span>
                                <span className="text-xs text-nx-ink-2 font-mono">
                                  {v.barcode || v.sku || "Sin código"}
                                </span>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-bold text-nx-ink block">
                                  {formatCurrency(v.price, currency)}
                                </span>
                                <span className="text-xs text-nx-ink-2 font-medium">
                                  {formatQuantity(v.stock, p.unit)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Datos numéricos: Existencia y Precio */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-nx-border text-xs">
                    <div>
                      <span className="text-nx-ink-3 block font-medium">
                        Existencia
                      </span>
                      {isService ? (
                        <span className="font-semibold text-nx-ink-2">
                          {itemKind === "COMBO" ? "Combo" : "Servicio"}
                        </span>
                      ) : (
                        <div>
                          <span
                            className={`font-bold ${
                              effectiveStock <= 0
                                ? "text-red-700 dark:text-red-300"
                                : effectiveStock <= (p.minStock ?? 0)
                                  ? "text-amber-800 dark:text-amber-200"
                                  : "text-nx-ink"
                            }`}
                          >
                            {formatQuantity(effectiveStock, p.unit)}
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            {formatUnitLabel(p.unit)}
                          </span>
                          {p.minStock != null && p.minStock > 0 && (
                            <span className="text-nx-ink-3 text-xs block">
                              Mínimo: {formatQuantity(p.minStock, p.unit)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="text-nx-ink-3 block font-medium">
                        Precio
                      </span>
                      <span className="font-bold text-nx-ink text-xs sm:text-sm">
                        {priceDisplay}
                      </span>
                      {canViewCosts && p.cost != null && p.cost > 0 && (
                        <span className="text-nx-ink-2 text-xs block">
                          Costo: {formatCurrency(p.cost, currency)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Botones de acción móvil (mínimo 44px) */}
                  {canManageCatalog ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-nx-border">
                      {!isService && !isVariantParent && (
                        <button
                          type="button"
                          onClick={() => handleOpenAdjust(p)}
                          className="flex-1 min-h-[44px] rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                        >
                          <ArrowsDownUp size={16} />
                          <span>Ajustar stock</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(p)}
                        className="flex-1 min-h-[44px] rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-purple-200 dark:border-purple-800/60"
                      >
                        <PencilSimple size={16} />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenDelete(p)}
                        className="w-11 h-11 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 flex items-center justify-center shrink-0 transition-colors"
                        title="Desactivar producto"
                        aria-label="Desactivar"
                      >
                        <Trash size={18} />
                      </button>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-nx-border">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(p)}
                        className="w-full min-h-[44px] rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <MagnifyingGlass size={16} />
                        <span>Ver detalle</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Paginación */}
          {sortedProducts.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-nx-surface px-4 py-3.5 rounded-2xl border border-nx-border shadow-2xs text-xs">
              <div className="text-nx-ink-2 text-center sm:text-left">
                Mostrando{" "}
                <span className="font-semibold text-nx-ink">
                  {Math.min(
                    (currentPage - 1) * pageSize + 1,
                    sortedProducts.length,
                  )}
                </span>{" "}
                a{" "}
                <span className="font-semibold text-nx-ink">
                  {Math.min(currentPage * pageSize, sortedProducts.length)}
                </span>{" "}
                de{" "}
                <span className="font-semibold text-nx-ink">
                  {sortedProducts.length}
                </span>{" "}
                productos
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {/* Selector de cantidad por página */}
                <div className="flex items-center gap-1.5 text-nx-ink-2">
                  <span className="hidden sm:inline">Por página:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-9 px-2 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 text-xs font-medium text-nx-ink-2 focus:outline-none focus:border-purple-600 cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={30}>30</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                {/* Botones de navegación */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold shadow-2xs flex items-center gap-1"
                    title="Página anterior"
                  >
                    <CaretLeft size={16} weight="bold" />
                    <span className="hidden sm:inline">Anterior</span>
                  </button>

                  <span className="px-2 font-bold text-nx-ink text-xs">
                    {currentPage} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold shadow-2xs flex items-center gap-1"
                    title="Página siguiente"
                  >
                    <span className="hidden sm:inline">Siguiente</span>
                    <CaretRight size={16} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modales */}
      {isProductModalOpen && (
        <ProductModal
          isOpen={isProductModalOpen}
          product={productToEdit}
          categories={categories}
          business={business}
          posSettings={posSettings}
          currency={currency}
          hasSharedCatalog={hasSharedCatalog}
          onSharedCatalogWarnings={(warnings) =>
            setSharedCatalogWarnings(warnings)
          }
          onClose={() => setIsProductModalOpen(false)}
          onSaved={() => {
            loadData();
          }}
          onCategoriesChanged={() => {
            loadData();
          }}
          onRequestStockAdjustment={(prod, preset) => {
            handleOpenAdjust(prod, preset);
          }}
        />
      )}

      {isBatchesModalOpen && productForBatches && (
        <ProductBatchesModal
          isOpen={isBatchesModalOpen}
          product={productForBatches}
          currency={currency}
          canManageCatalog={canManageCatalog}
          onClose={() => {
            setIsBatchesModalOpen(false);
            setProductForBatches(null);
          }}
          onBatchesUpdated={() => {
            loadData();
          }}
          onWriteOffBatch={(prod, batch) => {
            setIsBatchesModalOpen(false);
            handleOpenAdjust(prod, {
              initialType: "EXPIRED",
              initialBatchId: batch.id,
              initialBatchNumber: batch.batchNumber,
              initialQty: batch.quantity,
            });
          }}
        />
      )}

      {isCategoriesModalOpen && (
        <CategoriesModal
          isOpen={isCategoriesModalOpen}
          isPharmacy={isPharmacy}
          warrantiesEnabled={Boolean(
            posSettings?.warrantiesEnabled ??
              business?.warrantiesEnabled ??
              (user as any)?.business?.warrantiesEnabled,
          )}
          onClose={() => setIsCategoriesModalOpen(false)}
          onCategoriesChanged={() => {
            loadData();
          }}
        />
      )}

      {isSuppliersModalOpen && (
        <SuppliersListModal
          isOpen={isSuppliersModalOpen}
          onClose={() => setIsSuppliersModalOpen(false)}
          onSuppliersChanged={() => {
            loadData();
          }}
        />
      )}

      {isAdjustStockModalOpen && productToAdjust && (
        <StockAdjustmentModal
          isOpen={isAdjustStockModalOpen}
          product={productToAdjust}
          businessTracksBatches={businessTracksBatches}
          policies={policies}
          initialType={adjustmentPreset?.initialType}
          initialBatchId={adjustmentPreset?.initialBatchId}
          initialBatchNumber={adjustmentPreset?.initialBatchNumber}
          initialQty={adjustmentPreset?.initialQty}
          onClose={() => {
            setIsAdjustStockModalOpen(false);
            setProductToAdjust(null);
            setAdjustmentPreset(null);
          }}
          onSuccess={() => {
            loadData();
          }}
        />
      )}

      {isDeleteModalOpen && productToDelete && (
        <DeleteProductConfirmModal
          isOpen={isDeleteModalOpen}
          product={productToDelete}
          onClose={() => {
            setIsDeleteModalOpen(false);
            setProductToDelete(null);
          }}
          onSuccess={() => {
            loadData();
          }}
        />
      )}

      {isImportModalOpen && canManageCatalog && (
        <ImportCatalogModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={() => {
            loadData();
          }}
          businessId={businessIdParam}
          userRole={userRole}
        />
      )}

      {isGenerateMissingBarcodesOpen && canManageCatalog && (
        <GenerateMissingBarcodesModal
          isOpen={isGenerateMissingBarcodesOpen}
          onClose={() => setIsGenerateMissingBarcodesOpen(false)}
          onGenerated={() => {
            loadData();
          }}
        />
      )}
    </div>
  );
};
