import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import {
  X,
  FloppyDisk,
  WarningCircle,
  Package,
  CurrencyDollar,
  Stack,
  Info,
  Plus,
  CaretDown,
  CaretUp,
  Tag,
  Clock,
  PencilSimple,
  Trash,
  ArrowsClockwise,
  Check,
  ChefHat,
  SlidersHorizontal,
  Camera,
  Barcode,
  CircleNotch,
  ShieldCheck,
} from "@phosphor-icons/react";
import {
  type PosProductItem,
  type PosCategory,
  type WarrantyUnit,
  type ServiceKind,
  type ComponentsPricingMode,
  type ComboPricingMode,
  type PosProductBatchItem,
  type PosBatchStockBalance,
  type PosStockMovementItem,
  type PosSettingsData,
  type PosInventoryAdjustmentType,
  type PosSupplier,
  type PosRecipeComponentItem,
  type PosUnit,
  type SharedCatalogWarning,
  createPosProduct,
  updatePosProduct,
  getPosPresentations,
  getPosCategories,
  getPosProducts,
  getPosProductComponents,
  setPosProductComponents,
  getPosSuppliers,
  getPosProductFields,
  getPosProductBatches,
  getPosProductStockMovements,
  updatePosBatch,
  getPosSettings,
  getPosUnits,
  uploadPosProductImage,
  getPosVariants,
  generatePosVariants,
  updatePosVariant,
  createPosInventoryAdjustment,
  createPosProductFieldOption,
  generateNextPosBarcode,
} from "api-client";
import toast from "react-hot-toast";
import { useAuthStore } from "../../../store/auth.store";
import {
  type PharmacyItemType,
  PHARMACY_CLINICAL_FIELD_KEYS,
  PHARMACY_SUPPLY_HIDDEN_FIELD_KEYS,
  isPharmacyIndustry,
  resolvePharmacyItemType,
  validateProductForIndustry,
} from "../../../utils/productIndustryRules";
import {
  parseCostInput,
  computeSuggestedPrice,
  formatSuggestedPriceInput,
  computeProfitSummary,
  extractApiErrorMessage,
} from "../../../utils/productCost";
import { getBatchStatusMeta } from "../../../utils/batchStatus";
import { formatCurrency, formatQuantity } from "../../../utils/formatters";
import { formatManaguaDateTime } from "../../../utils/dateManagua";
import { extractDateYmd, formatCalendarDate } from "../../../utils/batchExpiry";
import { ListFieldSelect, type ProductField } from "./ListFieldSelect";
import { EditBatchModal, type BatchToEdit } from "./EditBatchModal";
import { RegularizeBatchesModal } from "./RegularizeBatchesModal";
import { SupplierModal } from "./SupplierModal";
import { CategoriesModal } from "./CategoriesModal";
import { ServiceComboSection, type ServiceComboSummaryView } from "./ServiceComboSection";
import { WarrantyDurationFields } from "./WarrantyDurationFields";
import { resolveCatalogItemKind } from "../../../utils/catalogItemKind";
import {
  formatWarrantyDurationLabel,
  validateWarrantyDuration,
} from "../../../utils/warrantyDuration";
import { CreateUnitModal } from "./CreateUnitModal";
import { CreateFieldModal } from "./CreateFieldModal";
import { BarcodeScanButton } from "../../common/BarcodeScanButton";
import { lookupProductByBarcodeViaApi } from "../../../utils/barcodeMatching";
import {
  ProductPresentationsSection,
  type SaleFormDraftRow,
  draftRowFromPresentation,
  isBlankSaleFormRow,
  validateSaleFormRows,
  syncSaleFormRows,
} from "./ProductPresentationsSection";
import {
  formatStockEquivalenceLine,
  getBaseUnitDisplayName,
  getMeasureLabels,
  resolveSaleUnitsConfig,
  buildDynamicSaleFormsTitle,
  getIndustryProductPlaceholders,
  type SuggestedBaseUnit,
} from "../../../utils/presentationHelpers";
import {
  VariantsOptionsSection,
  VariantsTableSection,
  type VariantsDraftState,
  type DraftVariantRow,
  buildCombinations,
  isComboChecked,
  countTotalCombinations,
  hydrateVariantsDraftFromExisting,
  makeCanonicalComboKey,
  extractFieldOptionLabels,
  MAX_VARIANTS,
} from "./ProductVariantsSection";

export interface ProductQuickCreateDraft {
  name: string;
  barcode: string;
  sku: string;
  cost: string;
  markupPct: string;
  price: string;
  categoryId: string;
  unit: string;
  baseUnitName: string;
  costEditedManually?: boolean;
  priceEditedManually?: boolean;
}

interface ProductModalProps {
  isOpen: boolean;
  product?: PosProductItem | null;
  categories: PosCategory[];
  business?: any;
  posSettings?: PosSettingsData | null;
  currency?: string;
  initialName?: string;
  initialBarcode?: string;
  initialSku?: string;
  initialCost?: string | number;
  initialUnit?: string;
  initialDraft?: ProductQuickCreateDraft | null;
  onSaveDraftOnClose?: (draft: ProductQuickCreateDraft) => void;
  availableProducts?: PosProductItem[];
  onSelectExistingProduct?: (existing: PosProductItem) => void;
  lockInitialStockZero?: boolean;
  hasSharedCatalog?: boolean;
  onSharedCatalogWarnings?: (warnings: SharedCatalogWarning[]) => void;
  onClose: () => void;
  onSaved: () => void;
  onProductCreated?: (product: PosProductItem) => void;
  onOpenCategoriesModal?: () => void;
  onCategoriesChanged?: () => void;
  onRequestStockAdjustment?: (
    product: PosProductItem,
    opts?: {
      initialType?: PosInventoryAdjustmentType;
      initialBatchId?: string;
      initialBatchNumber?: string;
      initialQty?: number;
    },
  ) => void;
}

const normalizeUnitToken = (raw?: string | null): string =>
  String(raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.+$/g, "");

const INVOICE_UNIT_ALIASES: Record<string, string> = {
  uni: "unidad",
  und: "unidad",
  unid: "unidad",
  unidad: "unidad",
  unidades: "unidad",
  u: "unidad",
  "c/u": "unidad",
  pz: "unidad",
  pza: "unidad",
  pieza: "unidad",
  piezas: "unidad",
  lb: "libra",
  lbs: "libra",
  libra: "libra",
  libras: "libra",
  kg: "kilo",
  kgs: "kilo",
  kilo: "kilo",
  kilos: "kilo",
  kilogramo: "kilo",
  kilogramos: "kilo",
  lt: "litro",
  lts: "litro",
  l: "litro",
  litro: "litro",
  litros: "litro",
  gal: "galon",
  galon: "galon",
  galones: "galon",
  mt: "metro",
  mts: "metro",
  m: "metro",
  metro: "metro",
  metros: "metro",
  ml: "mililitro",
  mililitro: "mililitro",
  mililitros: "mililitro",
  pie: "pie",
  pies: "pie",
  ft: "pie",
  par: "par",
  pares: "par",
  juego: "juego",
  juegos: "juego",
  tableta: "tableta",
  tabletas: "tableta",
  capsula: "capsula",
  capsulas: "capsula",
  sobre: "sobre",
  sobres: "sobre",
  frasco: "frasco",
  frascos: "frasco",
};

function resolveInvoiceInitialMeasure(
  rawUnit: string,
  baseUnits: Array<{ name: string; plural?: string; unitOfMeasure?: string }>,
): { unitCode: string; baseUnitName: string } {
  const token = normalizeUnitToken(rawUnit);
  const canonical = INVOICE_UNIT_ALIASES[token] || token;

  if (canonical) {
    const match = baseUnits.find((bu) => {
      const n = normalizeUnitToken(bu.name);
      const pl = normalizeUnitToken(bu.plural);
      const code = normalizeUnitToken(bu.unitOfMeasure);
      return n === canonical || pl === canonical || (code && code === token);
    });
    if (match) {
      return {
        unitCode: match.unitOfMeasure || "UND",
        baseUnitName: match.name,
      };
    }
  }

  // Por defecto "Unidad" (391e)
  const unidadOpt = baseUnits.find((bu) => normalizeUnitToken(bu.name) === "unidad");
  return {
    unitCode: unidadOpt?.unitOfMeasure || "UND",
    baseUnitName: unidadOpt?.name || "Unidad",
  };
}

function formatPreloadedCostInput(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  const rounded2 = Math.round(n * 100) / 100;
  if (rounded2 === 0) {
    return String(Math.round(n * 10000) / 10000);
  }
  return rounded2.toFixed(2);
}

const ALLOWED_UNITS = [
  { value: "UND", label: "Unidad (UND)" },
  { value: "LB", label: "Libra (LB)" },
  { value: "KG", label: "Kilogramo (KG)" },
  { value: "LT", label: "Litro (LT)" },
  { value: "ML", label: "Mililitro (ML)" },
  { value: "GAL", label: "Galón (GAL)" },
  { value: "MT", label: "Metro (MT)" },
];

type SectionKey =
  | "basic"
  | "pricing"
  | "inventory"
  | "presentations"
  | "variants"
  | "batches"
  | "kardex"
  | "warranty"
  | "operation";

const KARDEX_TYPE_META: Record<string, { label: string; badgeClass: string }> =
  {
    COMPRA: {
      label: "Compra",
      badgeClass:
        "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800/60",
    },
    PURCHASE: {
      label: "Compra",
      badgeClass:
        "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800/60",
    },
    VENTA: {
      label: "Venta",
      badgeClass:
        "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60",
    },
    AJUSTE: {
      label: "Ajuste",
      badgeClass: "bg-nx-surface-2 text-nx-ink border-nx-border-strong",
    },
    DEVOLUCION: {
      label: "Devolución",
      badgeClass:
        "bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60",
    },
    PERDIDA: {
      label: "Pérdida",
      badgeClass:
        "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60",
    },
    TRASLADO: {
      label: "Traslado",
      badgeClass:
        "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/60",
    },
    INITIAL: {
      label: "Stock inicial",
      badgeClass:
        "bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border-purple-200 dark:border-purple-800/60",
    },
    REGULARIZACION: {
      label: "Regularización",
      badgeClass:
        "bg-violet-50 dark:bg-violet-950/40 text-violet-900 dark:text-violet-200 border-violet-200 dark:border-violet-800/60",
    },
    CORRECCION_COMPRA: {
      label: "Corrección de compra",
      badgeClass:
        "bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/60",
    },
  };

const getKardexMovementMeta = (
  type?: string | null,
  typeLabel?: string | null,
) => {
  const key = String(type || "").toUpperCase();
  const mapped = KARDEX_TYPE_META[key];
  const resolvedLabel =
    (typeof typeLabel === "string" && typeLabel.trim()) ||
    mapped?.label ||
    type ||
    "Movimiento";
  return {
    label: resolvedLabel,
    badgeClass:
      mapped?.badgeClass ||
      "bg-nx-surface-2 text-nx-ink border-nx-border-strong",
  };
};

const normalizeDynamicAttributeValue = (val: any): string => {
  if (val === undefined || val === null) return "";
  if (typeof val === "object")
    return String(val.label || val.name || val.id || "");
  return String(val);
};

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  product,
  categories,
  business,
  posSettings: posSettingsProp,
  currency = "NIO",
  initialName = "",
  initialBarcode = "",
  initialSku = "",
  initialCost = "",
  initialUnit,
  initialDraft = null,
  onSaveDraftOnClose,
  availableProducts = [],
  onSelectExistingProduct,
  lockInitialStockZero = false,
  hasSharedCatalog = false,
  onSharedCatalogWarnings,
  onClose,
  onSaved,
  onProductCreated,
  onCategoriesChanged,
  onRequestStockAdjustment,
}) => {
  const user = useAuthStore((s) => s.user);
  const authSharedCatalogEnabled = useAuthStore((s) => s.sharedCatalogEnabled);
  const userRole = String(user?.role || "").toUpperCase();
  const isReadOnly = userRole !== "SUPERADMIN" && userRole !== "ENCARGADO";
  const canRegularizeBatches =
    userRole === "SUPERADMIN" ||
    userRole === "ENCARGADO" ||
    Boolean(user?.isOrgOwner);
  const isSharedCatalogContext = Boolean(
    authSharedCatalogEnabled ||
    (user?.business?.sharedCatalogEnabled === undefined &&
      (business?.sharedCatalogEnabled ?? hasSharedCatalog)),
  );

  const [fetchedSettings, setFetchedSettings] =
    useState<PosSettingsData | null>(posSettingsProp ?? null);

  // Settings & Business policies (paridad con pos-desktop)
  const effectiveSettings = posSettingsProp ?? fetchedSettings;
  const businessTracksBatches = Boolean(
    business?.tracksBatches ?? (user as any)?.business?.tracksBatches,
  );
  const canManageBatches = !isReadOnly && businessTracksBatches;
  const useListPrice = Boolean(
    business?.useListPrice ??
    (effectiveSettings as any)?.useListPrice ??
    (user as any)?.business?.useListPrice,
  );
  const rawDefaultMarkup =
    business?.defaultMarkupPct ?? (user as any)?.business?.defaultMarkupPct;
  const defaultMarkupPct =
    rawDefaultMarkup !== undefined &&
    rawDefaultMarkup !== null &&
    String(rawDefaultMarkup).trim() !== "" &&
    !isNaN(Number(rawDefaultMarkup))
      ? Number(rawDefaultMarkup)
      : null;

  const wholesaleEnabled = Boolean(
    effectiveSettings?.wholesale_enabled ??
    effectiveSettings?.wholesaleEnabled ??
    business?.wholesaleEnabled ??
    business?.wholesale_enabled,
  );
  const posVertical = String(
    effectiveSettings?.posVertical ?? business?.posVertical ?? "RETAIL",
  ).toUpperCase();
  const isRestaurant = posVertical === "RESTAURANTE";
  const isTaller =
    posVertical === "TALLER" ||
    business?.salonProfile === "TALLER" ||
    business?.industry?.code?.toLowerCase() === "taller";
  const isWholesaleActive = wholesaleEnabled && !isRestaurant && !isTaller;

  const taxEnabled = Boolean(
    effectiveSettings?.taxEnabled ?? business?.taxEnabled,
  );
  const taxRate = Number(effectiveSettings?.taxRate ?? business?.taxRate ?? 0);

  // 358c: Módulo Garantías (si falta o es false, no mostrar ni enviar campos)
  const warrantiesEnabled = Boolean(
    effectiveSettings?.warrantiesEnabled ??
      business?.warrantiesEnabled ??
      (user as any)?.business?.warrantiesEnabled,
  );

  // Form States
  const [itemType, setItemType] = useState<"PRODUCT" | "SERVICE">("PRODUCT");
  const [serviceKind, setServiceKind] = useState<ServiceKind>("SERVICE");
  const [componentsPricing, setComponentsPricing] =
    useState<ComponentsPricingMode>("INCLUDED");
  const [comboPricingMode, setComboPricingMode] =
    useState<ComboPricingMode>("FIXED");
  const [laborPrice, setLaborPrice] = useState("");
  const [showBelowCostConfirm, setShowBelowCostConfirm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [barcode, setBarcode] = useState("");
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);
  const [barcodeDuplicateWarning, setBarcodeDuplicateWarning] = useState<string | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [unit, setUnit] = useState("UND");
  const [baseUnitName, setBaseUnitName] = useState("");
  const [isCustomMeasure, setIsCustomMeasure] = useState(false);
  const [measureTouched, setMeasureTouched] = useState(false);
  const [saleFormRows, setSaleFormRows] = useState<SaleFormDraftRow[]>([]);
  const [isLoadingSaleForms, setIsLoadingSaleForms] = useState(false);
  const [saleFormsError, setSaleFormsError] = useState<string | null>(null);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);

  const [price, setPrice] = useState("");
  const [priceOverridden, setPriceOverridden] = useState(false);
  const [cost, setCost] = useState("");
  const [markupPct, setMarkupPct] = useState("");
  const [taxable, setTaxable] = useState(false);
  const [listPrice, setListPrice] = useState("");

  const [wholesaleEnabledLocal, setWholesaleEnabledLocal] = useState(false);
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [wholesaleMinQty, setWholesaleMinQty] = useState("");
  const [allowDiscount, setAllowDiscount] = useState(true);
  const [promoEnabled, setPromoEnabled] = useState(false);
  const [promoDiscountPct, setPromoDiscountPct] = useState("");

  const [trackStock, setTrackStock] = useState(true);
  const [stock, setStock] = useState("0");
  const [stockAdjustmentReason, setStockAdjustmentReason] = useState("");
  const [minStock, setMinStock] = useState("5");
  const [maxStock, setMaxStock] = useState("");

  // Batches states
  const [tracksBatches, setTracksBatches] = useState(false);

  // Warranty states (358c)
  const [warrantyUseCategory, setWarrantyUseCategory] = useState(true);
  const [warrantyEnabled, setWarrantyEnabled] = useState(false);
  const [warrantyDuration, setWarrantyDuration] = useState("");
  const [warrantyUnit, setWarrantyUnit] = useState<WarrantyUnit | "">("MONTHS");
  const [warrantyTerms, setWarrantyTerms] = useState("");
  const [warrantyRequiresSerial, setWarrantyRequiresSerial] = useState(false);
  const [confirmedInitialBatch, setConfirmedInitialBatch] = useState(false);
  const [confirmedDisableBatches, setConfirmedDisableBatches] = useState(false);
  const [pendingEnableBatchesConfirm, setPendingEnableBatchesConfirm] =
    useState(false);
  const [pendingDisableBatchesConfirm, setPendingDisableBatchesConfirm] =
    useState(false);

  const [initialLotNumber, setInitialLotNumber] = useState("");
  const [initialExpiryDate, setInitialExpiryDate] = useState("");

  const [batches, setBatches] = useState<PosProductBatchItem[]>([]);
  const [batchesStockBalance, setBatchesStockBalance] =
    useState<PosBatchStockBalance | null>(null);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);
  const [batchesError, setBatchesError] = useState<string | null>(null);
  const [singleBatchId, setSingleBatchId] = useState<string | null>(null);
  const [singleBatchNumber, setSingleBatchNumber] = useState("");
  const [singleBatchExpiry, setSingleBatchExpiry] = useState("");
  const [originalSingleBatch, setOriginalSingleBatch] = useState<{
    number: string;
    expiry: string;
  } | null>(null);

  const [batchToEdit, setBatchToEdit] = useState<BatchToEdit | null>(null);
  const [isEditBatchOpen, setIsEditBatchOpen] = useState(false);
  const [isRegularizeOpen, setIsRegularizeOpen] = useState(false);

  // Kárdex y trazabilidad de movimientos de inventario (Ticket 344c)
  const [kardexMovements, setKardexMovements] = useState<
    PosStockMovementItem[]
  >([]);
  const [kardexTotal, setKardexTotal] = useState(0);
  const [isLoadingKardex, setIsLoadingKardex] = useState(false);
  const [kardexError, setKardexError] = useState<string | null>(null);
  const [kardexTypeFilter, setKardexTypeFilter] = useState("");

  // Operation states
  const [sendToKitchen, setSendToKitchen] = useState(true);
  const [isActive, setIsActive] = useState(true);

  // Foto del producto (Ticket 294)
  const [imageUrl, setImageUrl] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  // Unidades dinámicas (Ticket 294)
  const [units, setUnits] = useState<PosUnit[]>([]);
  const [isCreateUnitOpen, setIsCreateUnitOpen] = useState(false);
  const [isCreateFieldOpen, setIsCreateFieldOpen] = useState(false);

  // Dynamic attributes
  const [attributes, setAttributes] = useState<Record<string, any>>({});
  const [pharmacyItemType, setPharmacyItemType] =
    useState<PharmacyItemType>("MEDICINE");
  const [showSupplySwitchConfirm, setShowSupplySwitchConfirm] = useState(false);
  const pharmacyTypeTouchedRef = useRef(false);

  // Auxiliary data
  const [localCategories, setLocalCategories] =
    useState<PosCategory[]>(categories);
  const [isCategoriesModalOpen, setIsCategoriesModalOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<PosSupplier[]>([]);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [productFields, setProductFields] = useState<ProductField[]>([]);
  const [catalogCandidates, setCatalogCandidates] = useState<PosProductItem[]>(
    [],
  );
  const [recipeComponents, setRecipeComponents] = useState<
    PosRecipeComponentItem[]
  >([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [candidateQty, setCandidateQty] = useState("1");
  const [componentError, setComponentError] = useState<string | null>(null);

  // Variantes (Ticket 301b)
  const [variantsDraft, setVariantsDraft] = useState<VariantsDraftState>({
    enabled: false,
    samePrice: true,
    sameCost: true,
    selectedAxisKeys: [],
    axisValues: {},
    valuePriceDeltas: {},
    rows: {},
  });
  const [isLoadingVariants, setIsLoadingVariants] = useState(false);

  // Accordion & UI states
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(
    {
      basic: true,
      pricing: true,
      inventory: true,
      presentations: false,
      variants: false,
      batches: true,
      kardex: false,
      warranty: false,
      operation: false,
    },
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const initialSnapshotRef = useRef<string>("");
  const initializedForKeyRef = useRef<string | null>(null);
  const costEditedManuallyRef = useRef<boolean>(false);
  const priceEditedManuallyRef = useRef<boolean>(false);
  const initialCostEditedRef = useRef<boolean>(false);
  const initialPriceEditedRef = useRef<boolean>(false);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  const selectedCategoryObj = useMemo(
    () => localCategories.find((c) => c.id === categoryId) || null,
    [localCategories, categoryId],
  );

  const inheritedWarrantySummary = useMemo(() => {
    if (selectedCategoryObj) {
      if (
        selectedCategoryObj.warrantyEnabled &&
        selectedCategoryObj.warrantyDuration &&
        selectedCategoryObj.warrantyUnit
      ) {
        return {
          enabled: true,
          duration: selectedCategoryObj.warrantyDuration,
          unit: selectedCategoryObj.warrantyUnit,
          durationLabel: selectedCategoryObj.warrantyDurationLabel || null,
          terms: selectedCategoryObj.warrantyTerms || null,
          requiresSerial: Boolean(selectedCategoryObj.warrantyRequiresSerial),
        };
      }
      return {
        enabled: false,
        duration: null as number | null,
        unit: null as WarrantyUnit | null,
        durationLabel: null as string | null,
        terms: null as string | null,
        requiresSerial: false,
      };
    }
    if (
      product?.effectiveWarranty?.enabled &&
      product.effectiveWarranty.duration &&
      product.effectiveWarranty.unit
    ) {
      return {
        enabled: true,
        duration: product.effectiveWarranty.duration,
        unit: product.effectiveWarranty.unit,
        durationLabel: product.effectiveWarranty.durationLabel || null,
        terms: product.effectiveWarranty.terms || null,
        requiresSerial: Boolean(product.effectiveWarranty.requiresSerial),
      };
    }
    return {
      enabled: false,
      duration: null as number | null,
      unit: null as WarrantyUnit | null,
      durationLabel: null as string | null,
      terms: null as string | null,
      requiresSerial: false,
    };
  }, [selectedCategoryObj, product?.effectiveWarranty]);

  const handleToggleWarrantyUseCategory = (useCategory: boolean) => {
    setWarrantyUseCategory(useCategory);
    if (!useCategory) {
      // Precargar con los valores efectivos actuales (de la categoría o efectivos del producto)
      setWarrantyEnabled(inheritedWarrantySummary.enabled);
      setWarrantyDuration(
        inheritedWarrantySummary.duration
          ? String(inheritedWarrantySummary.duration)
          : "",
      );
      setWarrantyUnit(inheritedWarrantySummary.unit || "MONTHS");
      setWarrantyTerms(inheritedWarrantySummary.terms || "");
      setWarrantyRequiresSerial(inheritedWarrantySummary.requiresSerial);
    }
    setFieldErrors((prev) => ({
      ...prev,
      warrantyDuration: "",
      warrantyUnit: "",
    }));
  };

  const isPharmacy = useMemo(
    () => isPharmacyIndustry(business, productFields),
    [business, productFields],
  );
  const effectiveBusiness = business ?? (user as any)?.business;
  const industryCodeValue =
    effectiveBusiness?.industry?.code ??
    effectiveBusiness?.industryCode ??
    (effectiveSettings as any)?.industryCode;
  const industryNameValue =
    effectiveBusiness?.industry?.name ??
    effectiveBusiness?.industryName ??
    (effectiveSettings as any)?.industryName;
  const saleUnits = useMemo(
    () =>
      resolveSaleUnitsConfig({
        settingsSaleUnits: (effectiveSettings as any)?.saleUnits,
        businessSaleUnits: effectiveBusiness?.saleUnits,
        settingsBusinessId: effectiveSettings?.businessId,
        currentBusinessId: effectiveBusiness?.id,
        industryCode: industryCodeValue,
        industryName: industryNameValue,
        businessType: effectiveBusiness?.type,
        posVertical,
        salonProfile: effectiveBusiness?.salonProfile,
        isPharmacy,
      }),
    [
      effectiveSettings,
      effectiveBusiness,
      industryCodeValue,
      industryNameValue,
      posVertical,
      isPharmacy,
    ],
  );
  const placeholders = useMemo(
    () =>
      getIndustryProductPlaceholders({
        industryCode: industryCodeValue,
        industryName: industryNameValue,
        businessType: isRestaurant ? effectiveBusiness?.type : undefined,
        posVertical,
        salonProfile: effectiveBusiness?.salonProfile,
        isPharmacy,
      }),
    [
      effectiveBusiness,
      industryCodeValue,
      industryNameValue,
      isRestaurant,
      posVertical,
      isPharmacy,
    ],
  );
  useEffect(() => {
    setBarcodeDuplicateWarning(null);
  }, [isOpen, product?.id]);

  const handleScanProductBarcode = async (code: string) => {
    setBarcode(code);
    setBarcodeDuplicateWarning(null);
    const res = await lookupProductByBarcodeViaApi(code, user?.businessId);
    if (res.status === "found" && res.product.id !== product?.id) {
      const msg = `Este código ya lo usa «${res.product.name}».`;
      setBarcodeDuplicateWarning(msg);
      toast.error(msg);
    } else if (res.status === "error") {
      setBarcodeDuplicateWarning("No se pudo comprobar si el código ya está en uso.");
    }
  };

  const isService = itemType === "SERVICE";
  const isCombo = isService && serviceKind === "COMBO";
  const isPureService = isService && serviceKind === "SERVICE";
  const hasExistingWholesaleOnService = Boolean(
    isService &&
      product &&
      ((product.wholesalePrice !== undefined &&
        product.wholesalePrice !== null) ||
        ((product as any).wholesale_price !== undefined &&
          (product as any).wholesale_price !== null)),
  );
  const hasComponents = Boolean(
    !isService && product?.components && product.components.length > 0,
  );
  const activeCustomFields = useMemo(
    () =>
      productFields.filter(
        (f) => f.isActive !== false && !f.key?.endsWith("_id"),
      ),
    [productFields],
  );

  const isExistingProductWithStock = Boolean(
    product && !product.isVariantParent && Number(product.stock) !== 0,
  );
  const canToggleVariants =
    !product || (!product.isVariantParent && !isExistingProductWithStock);
  const isEditingExistingParent = Boolean(product?.isVariantParent);

  const activeCommonFields = useMemo(
    () =>
      activeCustomFields.filter(
        (f) =>
          !variantsDraft.enabled ||
          !variantsDraft.selectedAxisKeys.includes(f.key),
      ),
    [activeCustomFields, variantsDraft.enabled, variantsDraft.selectedAxisKeys],
  );

  const allAvailableUnits = useMemo(() => {
    const list: Array<{
      value: string;
      label: string;
      allowsDecimals: boolean;
    }> = [];
    const seenCodes = new Set<string>();

    for (const u of units) {
      if (u.isActive !== false) {
        list.push({
          value: u.code,
          label: `${u.name} (${u.code})`,
          allowsDecimals: Boolean(u.allowsDecimals),
        });
        seenCodes.add(u.code.toUpperCase());
      }
    }

    for (const d of ALLOWED_UNITS) {
      if (!seenCodes.has(d.value.toUpperCase())) {
        list.push({
          value: d.value,
          label: d.label,
          allowsDecimals: ["LT", "ML", "GAL", "KG", "LB", "MT"].includes(
            d.value,
          ),
        });
        seenCodes.add(d.value.toUpperCase());
      }
    }

    return list;
  }, [units]);

  const selectedUnitObj = allAvailableUnits.find(
    (u) => u.value.toUpperCase() === (unit || "").toUpperCase(),
  );

  const resolveInitialMeasure = useCallback(
    (
      targetProd: PosProductItem | null | undefined,
      baseUnitsList: SuggestedBaseUnit[],
    ): { baseUnitName: string; unitCode: string; isOther: boolean } => {
      const fallbackOpt = baseUnitsList[0] || {
        name: isPharmacy ? "Tableta" : "Unidad",
        plural: isPharmacy ? "Tabletas" : "Unidades",
        unitOfMeasure: "UND",
        allowsDecimals: false,
      };
      if (!targetProd) {
        return {
          baseUnitName: fallbackOpt.name,
          unitCode: fallbackOpt.unitOfMeasure || "UND",
          isOther: false,
        };
      }
      const rawBase = (targetProd.baseUnitName || "").trim();
      const rawUnit = (targetProd.unit || "UND").trim().toUpperCase();
      if (
        rawBase &&
        (rawBase.toLowerCase() !== "unidad" || rawUnit === "UND")
      ) {
        const byName = baseUnitsList.find(
          (u) => u.name.trim().toLowerCase() === rawBase.toLowerCase(),
        );
        if (byName) {
          return {
            baseUnitName: byName.name,
            unitCode: rawUnit || byName.unitOfMeasure || "UND",
            isOther: false,
          };
        }
        return {
          baseUnitName: rawBase,
          unitCode: rawUnit || "UND",
          isOther: true,
        };
      }
      const byUnit = baseUnitsList.find(
        (u) => u.unitOfMeasure.trim().toUpperCase() === rawUnit,
      );
      if (byUnit) {
        return {
          baseUnitName: byUnit.name,
          unitCode: rawUnit || byUnit.unitOfMeasure,
          isOther: false,
        };
      }
      return {
        baseUnitName: rawBase || "",
        unitCode: rawUnit || "UND",
        isOther: true,
      };
    },
    [isPharmacy],
  );

  useEffect(() => {
    if (!isOpen || product || measureTouched || isService) return;
    const defaultOpt = saleUnits.baseUnits[0];
    if (!defaultOpt) return;
    setUnit(defaultOpt.unitOfMeasure || "UND");
    setBaseUnitName(defaultOpt.name);
    setIsCustomMeasure(false);
  }, [isOpen, product, measureTouched, isService, saleUnits.baseUnits]);

  // Load settings if parent didn't pass them
  useEffect(() => {
    if (!isOpen) return;
    if (posSettingsProp) {
      setFetchedSettings(posSettingsProp);
      return;
    }
    getPosSettings()
      .then((data) => setFetchedSettings(data))
      .catch(() => {});
  }, [isOpen, posSettingsProp]);

  // Load suppliers and field definitions
  useEffect(() => {
    if (!isOpen) return;
    getPosSuppliers()
      .then((data) => setSuppliers(Array.isArray(data) ? data : []))
      .catch(() => setSuppliers([]));

    getPosProductFields()
      .then((data) => setProductFields(Array.isArray(data) ? data : []))
      .catch(() => setProductFields([]));

    getPosProducts()
      .then((data) => setCatalogCandidates(Array.isArray(data) ? data : []))
      .catch(() => setCatalogCandidates([]));

    getPosUnits({ businessId: business?.id })
      .then((data) => setUnits(Array.isArray(data) ? data : []))
      .catch(() => setUnits([]));
  }, [isOpen, business?.id]);

  // Reducción de imagen en cliente con Canvas nativo sin dependencias (Ticket 294)
  const resizeImageClient = (file: File): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const MAX_DIM = 1024;
          let width = img.width;
          let height = img.height;
          if (width > MAX_DIM || height > MAX_DIM) {
            if (width > height) {
              height = Math.round((height * MAX_DIM) / width);
              width = MAX_DIM;
            } else {
              width = Math.round((width * MAX_DIM) / height);
              height = MAX_DIM;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("No se pudo procesar la imagen"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              if (blob) resolve(blob);
              else
                reject(new Error("No se pudo convertir la imagen procesada"));
            },
            "image/jpeg",
            0.85,
          );
        };
        img.onerror = () =>
          reject(new Error("No se pudo cargar la imagen seleccionada"));
        img.src = e.target?.result as string;
      };
      reader.onerror = () =>
        reject(new Error("No se pudo leer el archivo seleccionado"));
      reader.readAsDataURL(file);
    });
  };

  const handleImageFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type.toLowerCase())) {
      setImageError("El archivo debe ser una imagen JPG, PNG o WebP.");
      return;
    }

    setIsUploadingImage(true);
    setImageError(null);
    try {
      const resizedBlob = await resizeImageClient(file);
      const res = await uploadPosProductImage(resizedBlob, business?.id);
      if (res?.imageUrl) {
        setImageUrl(res.imageUrl);
      }
    } catch (err: any) {
      setImageError(
        err?.response?.data?.message ||
          err?.message ||
          "No se pudo subir la foto.",
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const loadBatches = useCallback(async (productId: string) => {
    setIsLoadingBatches(true);
    setBatchesError(null);
    try {
      const res = await getPosProductBatches(productId);
      const list = Array.isArray(res?.batches) ? res.batches : [];
      setBatches(list);
      setBatchesStockBalance(res?.stockBalance ?? null);
      if (list.length === 1) {
        const b = list[0];
        const exp = b.expiryDateYmd || extractDateYmd(b.expiryDate) || "";
        setSingleBatchId(b.id);
        setSingleBatchNumber(b.batchNumber || "");
        setSingleBatchExpiry(exp);
        setOriginalSingleBatch({ number: b.batchNumber || "", expiry: exp });
      } else {
        setSingleBatchId(null);
        setSingleBatchNumber("");
        setSingleBatchExpiry("");
        setOriginalSingleBatch(null);
      }
    } catch (err: any) {
      setBatchesError(
        extractApiErrorMessage(err, "No se pudieron cargar los lotes."),
      );
      setBatches([]);
      setBatchesStockBalance(null);
    } finally {
      setIsLoadingBatches(false);
    }
  }, []);

  const loadKardex = useCallback(async (productId: string, typeFilter = "") => {
    setIsLoadingKardex(true);
    setKardexError(null);
    try {
      const res = await getPosProductStockMovements(productId, {
        limit: 100,
        ...(typeFilter ? { type: typeFilter } : {}),
      });
      const list = Array.isArray(res?.data) ? res.data : [];
      setKardexMovements(list);
      setKardexTotal(res?.pagination?.total ?? list.length);
    } catch (err: any) {
      setKardexError(
        extractApiErrorMessage(
          err,
          "No se pudo cargar el kárdex de movimientos.",
        ),
      );
      setKardexMovements([]);
      setKardexTotal(0);
    } finally {
      setIsLoadingKardex(false);
    }
  }, []);

  // Build snapshot helper for unsaved changes detection
  const buildFormSnapshot = useCallback(
    (vals: {
      itemType: string;
      name: string;
      description: string;
      imageUrl: string;
      barcode: string;
      sku: string;
      categoryId: string;
      supplierId: string;
      unit: string;
      price: string;
      cost: string;
      markupPct: string;
      taxable: boolean;
      listPrice: string;
      wholesaleEnabledLocal: boolean;
      wholesalePrice: string;
      wholesaleMinQty: string;
      allowDiscount: boolean;
      promoEnabled: boolean;
      promoDiscountPct: string;
      trackStock: boolean;
      stock: string;
      minStock: string;
      maxStock: string;
      tracksBatches: boolean;
      initialLotNumber: string;
      initialExpiryDate: string;
      singleBatchNumber: string;
      singleBatchExpiry: string;
      sendToKitchen: boolean;
      isActive: boolean;
      attributes: Record<string, any>;
      pharmacyItemType?: PharmacyItemType;
      serviceKind?: ServiceKind;
      componentsPricing?: ComponentsPricingMode;
      comboPricingMode?: ComboPricingMode;
      laborPrice?: string;
      warrantyUseCategory?: boolean;
      warrantyEnabled?: boolean;
      warrantyDuration?: string;
      warrantyUnit?: string;
      warrantyTerms?: string;
      warrantyRequiresSerial?: boolean;
    }) => JSON.stringify(vals),
    [],
  );

  // Sync modal fields on open / product change (una sola vez por apertura para no borrar lo escrito si recargan categorías/campos)
  useEffect(() => {
    if (!isOpen) {
      initializedForKeyRef.current = null;
      return;
    }
    const initKey = product?.id || "__NEW__";
    if (initializedForKeyRef.current === initKey) return;
    initializedForKeyRef.current = initKey;

    setError(null);
    setFieldErrors({});
    setShowDiscardConfirm(false);
    setPendingEnableBatchesConfirm(false);
    setPendingDisableBatchesConfirm(false);
    setConfirmedInitialBatch(false);
    setConfirmedDisableBatches(false);

    if (product) {
      costEditedManuallyRef.current = false;
      priceEditedManuallyRef.current = false;
      initialCostEditedRef.current = false;
      initialPriceEditedRef.current = false;
      const nextKind = resolveCatalogItemKind(product);
      const nextType: "PRODUCT" | "SERVICE" =
        nextKind === "PRODUCT" ? "PRODUCT" : "SERVICE";
      const nextServiceKind: ServiceKind =
        nextKind === "COMBO" ? "COMBO" : "SERVICE";
      const nextComponentsPricing: ComponentsPricingMode =
        product.componentsPricing === "CHARGED" ? "CHARGED" : "INCLUDED";
      const nextComboPricingMode: ComboPricingMode =
        product.comboPricingMode === "SUM" ? "SUM" : "FIXED";
      const nextLaborPrice =
        nextKind === "SERVICE"
          ? product.laborPrice !== undefined && product.laborPrice !== null
            ? String(product.laborPrice)
            : product.price !== undefined && product.price !== null
              ? String(product.price)
              : ""
          : "";
      const nextName = product.name || "";
      const nextDesc = product.description || "";
      const nextBarcode = product.barcode || "";
      const nextSku = product.sku || "";
      const nextCatId = product.categoryId || product.category?.id || "";
      const nextSuppId =
        product.supplierId || (product as any).supplier_id || "";
      const resolvedMeasure = resolveInitialMeasure(
        product,
        saleUnits.baseUnits,
      );
      const nextUnit = resolvedMeasure.unitCode;
      setBaseUnitName(resolvedMeasure.baseUnitName);
      setIsCustomMeasure(resolvedMeasure.isOther);
      setMeasureTouched(false);
      const initialActivePres = Array.isArray(product.presentations)
        ? product.presentations
            .filter((p) => p.isActive !== false)
            .map(draftRowFromPresentation)
        : [];
      setSaleFormRows(initialActivePres);
      setSaleFormsError(null);
      setCreatedProductId(null);
      if (product.id && nextType !== "SERVICE" && !product.isVariantParent) {
        setIsLoadingSaleForms(true);
        getPosPresentations(product.id, business?.id, {
          includePurchaseOnly: true,
        })
          .then((list) => {
            const active = (Array.isArray(list) ? list : [])
              .filter((p) => p.isActive !== false)
              .map(draftRowFromPresentation);
            setSaleFormRows(active);
          })
          .catch(() => {})
          .finally(() => setIsLoadingSaleForms(false));
      } else {
        setIsLoadingSaleForms(false);
      }
      const nextPrice = product.price != null ? String(product.price) : "";
      const nextCost = product.cost != null ? String(product.cost) : "";
      const nextMarkup =
        product.markupPct != null ? String(product.markupPct) : "";
      const nextTaxable = Boolean(product.taxable);
      const nextListPrice =
        product.listPrice != null ? String(product.listPrice) : "";

      const wp = product.wholesalePrice ?? product.wholesale_price;
      const wmq = product.wholesaleMinQty ?? product.wholesale_min_qty;
      const hasWp = wp != null && Number(wp) > 0;
      const nextWp = hasWp ? String(wp) : "";
      const nextWmq = wmq != null && Number(wmq) > 0 ? String(wmq) : "";
      const rawAllowDiscount =
        product.allowDiscount !== undefined
          ? product.allowDiscount
          : (product as any).allow_discount;
      const nextAllowDiscount = rawAllowDiscount !== false;
      const rawPromoPct =
        product.promoDiscountPct ?? product.promo_discount_pct;
      const hasPromoPct =
        rawPromoPct != null &&
        Number(rawPromoPct) > 0 &&
        Number(rawPromoPct) < 100;
      const nextPromoPct = hasPromoPct ? String(rawPromoPct) : "";

      const nextTrackStock =
        nextType === "SERVICE" ? false : (product.trackStock ?? true);
      const nextStock = product.stock != null ? String(product.stock) : "0";
      const nextMinStock =
        product.minStock != null ? String(product.minStock) : "0";
      const nextMaxStock =
        product.maxStock != null ? String(product.maxStock) : "";
      const nextTracksBatches = Boolean(product.tracksBatches);
      const nextSendToKitchen =
        product.sendToKitchen !== undefined
          ? Boolean(product.sendToKitchen)
          : true;
      const nextIsActive = product.isActive !== false;

      // Garantía del producto (358c)
      const hasProductWarrantyOverride =
        (product.warrantyEnabled !== undefined &&
          product.warrantyEnabled !== null) ||
        (product.warrantyDuration !== undefined &&
          product.warrantyDuration !== null) ||
        (product.warrantyUnit !== undefined &&
          product.warrantyUnit !== null) ||
        (product.warrantyTerms !== undefined &&
          product.warrantyTerms !== null) ||
        (product.warrantyRequiresSerial !== undefined &&
          product.warrantyRequiresSerial !== null);
      const nextWarrantyUseCategory = !hasProductWarrantyOverride;
      const effW = product.effectiveWarranty;
      const nextWarrantyEnabled = hasProductWarrantyOverride
        ? Boolean(product.warrantyEnabled ?? effW?.enabled ?? false)
        : Boolean(effW?.enabled ?? false);
      const nextWarrantyDurationRaw = hasProductWarrantyOverride
        ? (product.warrantyDuration ?? effW?.duration ?? null)
        : (effW?.duration ?? null);
      const nextWarrantyDuration =
        nextWarrantyDurationRaw !== null && nextWarrantyDurationRaw !== undefined
          ? String(nextWarrantyDurationRaw)
          : "";
      const nextWarrantyUnit: WarrantyUnit | "" =
        (hasProductWarrantyOverride
          ? (product.warrantyUnit ?? effW?.unit)
          : effW?.unit) || "MONTHS";
      const nextWarrantyTerms = hasProductWarrantyOverride
        ? (product.warrantyTerms ?? effW?.terms ?? "")
        : (effW?.terms ?? "");
      const nextWarrantyRequiresSerial = hasProductWarrantyOverride
        ? Boolean(product.warrantyRequiresSerial ?? effW?.requiresSerial ?? false)
        : Boolean(effW?.requiresSerial ?? false);
      const nextAttrs: Record<string, any> =
        product.attributes && typeof product.attributes === "object"
          ? { ...product.attributes }
          : {};
      if (product.laboratorio && !nextAttrs.laboratorio)
        nextAttrs.laboratorio = product.laboratorio;
      if (product.presentacion && !nextAttrs.presentacion)
        nextAttrs.presentacion = product.presentacion;
      if (product.principio_activo && !nextAttrs.principio_activo) {
        nextAttrs.principio_activo = product.principio_activo;
      }
      const nextPharmacyItemType = resolvePharmacyItemType({
        pharmacyItemType: product.pharmacyItemType,
        laboratorio: product.laboratorio,
        principio_activo: product.principio_activo,
        attributes: nextAttrs,
      });

      setItemType(nextType);
      setServiceKind(nextServiceKind);
      setComponentsPricing(nextComponentsPricing);
      setComboPricingMode(nextComboPricingMode);
      setLaborPrice(nextLaborPrice);
      setShowBelowCostConfirm(false);
      setPharmacyItemType(nextPharmacyItemType);
      setShowSupplySwitchConfirm(false);
      pharmacyTypeTouchedRef.current = true;
      setName(nextName);
      setDescription(nextDesc);
      setImageUrl(product.imageUrl || "");
      setBarcode(nextBarcode);
      setSku(nextSku);
      setCategoryId(nextCatId);
      setSupplierId(nextSuppId);
      setUnit(nextUnit);
      setPrice(nextPrice);
      setPriceOverridden(Boolean(product.priceOverridden));
      setCost(nextCost);
      setMarkupPct(nextMarkup);
      setTaxable(nextTaxable);
      setListPrice(nextListPrice);
      setWholesaleEnabledLocal(hasWp);
      setWholesalePrice(nextWp);
      setWholesaleMinQty(nextWmq);
      setAllowDiscount(nextAllowDiscount);
      setPromoEnabled(hasPromoPct);
      setPromoDiscountPct(nextPromoPct);
      setTrackStock(nextTrackStock);
      setStock(nextStock);
      setStockAdjustmentReason("");
      setMinStock(nextMinStock);
      setMaxStock(nextMaxStock);
      setTracksBatches(nextTracksBatches);
      setInitialLotNumber("");
      setInitialExpiryDate("");
      setSendToKitchen(nextSendToKitchen);
      setIsActive(nextIsActive);
      setAttributes(nextAttrs);
      setWarrantyUseCategory(nextWarrantyUseCategory);
      setWarrantyEnabled(nextWarrantyEnabled);
      setWarrantyDuration(nextWarrantyDuration);
      setWarrantyUnit(nextWarrantyUnit);
      setWarrantyTerms(nextWarrantyTerms);
      setWarrantyRequiresSerial(nextWarrantyRequiresSerial);
      setKardexTypeFilter("");
      setKardexError(null);
      setOpenSections({
        basic: true,
        pricing: true,
        inventory: nextType !== "SERVICE",
        presentations: false,
        variants: false,
        batches: Boolean(businessTracksBatches && nextTracksBatches),
        kardex: false,
        warranty: Boolean(warrantiesEnabled && hasProductWarrantyOverride),
        operation: Boolean(isRestaurant),
      });

      initialSnapshotRef.current = buildFormSnapshot({
        itemType: nextType,
        name: nextName,
        description: nextDesc,
        imageUrl: product.imageUrl || "",
        barcode: nextBarcode,
        sku: nextSku,
        categoryId: nextCatId,
        supplierId: nextSuppId,
        unit: nextUnit,
        price: nextPrice,
        cost: nextCost,
        markupPct: nextMarkup,
        taxable: nextTaxable,
        listPrice: nextListPrice,
        wholesaleEnabledLocal: hasWp,
        wholesalePrice: nextWp,
        wholesaleMinQty: nextWmq,
        allowDiscount: nextAllowDiscount,
        promoEnabled: hasPromoPct,
        promoDiscountPct: nextPromoPct,
        trackStock: nextTrackStock,
        stock: nextStock,
        minStock: nextMinStock,
        maxStock: nextMaxStock,
        tracksBatches: nextTracksBatches,
        initialLotNumber: "",
        initialExpiryDate: "",
        singleBatchNumber: "",
        singleBatchExpiry: "",
        sendToKitchen: nextSendToKitchen,
        isActive: nextIsActive,
        attributes: nextAttrs,
        pharmacyItemType: nextPharmacyItemType,
        serviceKind: nextServiceKind,
        componentsPricing: nextComponentsPricing,
        comboPricingMode: nextComboPricingMode,
        laborPrice: nextLaborPrice,
        ...(warrantiesEnabled
          ? {
              warrantyUseCategory: nextWarrantyUseCategory,
              warrantyEnabled: nextWarrantyEnabled,
              warrantyDuration: nextWarrantyDuration,
              warrantyUnit: nextWarrantyUnit,
              warrantyTerms: nextWarrantyTerms,
              warrantyRequiresSerial: nextWarrantyRequiresSerial,
            }
          : {}),
      });

      if (businessTracksBatches && nextTracksBatches && product.id) {
        loadBatches(product.id);
      } else {
        setBatches([]);
        setBatchesStockBalance(null);
        setSingleBatchId(null);
        setSingleBatchNumber("");
        setSingleBatchExpiry("");
        setOriginalSingleBatch(null);
      }

      if (product.id && nextType !== "SERVICE") {
        loadKardex(product.id, "");
      } else {
        setKardexMovements([]);
        setKardexTotal(0);
      }

      setSelectedCandidateId("");
      setCandidateQty("1");
      setComponentError(null);

      if (product.components && Array.isArray(product.components)) {
        setRecipeComponents(
          product.components.map((c: any) => ({
            productId: c.productId,
            name: c.productName || c.name || "Insumo",
            unit: c.unit || "UND",
            currentStock: Number(c.currentStock ?? 0),
            quantity: Number(c.quantity),
            price: c.price != null ? Number(c.price) : undefined,
            cost:
              c.cost !== undefined
                ? c.cost != null
                  ? Number(c.cost)
                  : null
                : undefined,
          })),
        );
      } else {
        setRecipeComponents([]);
      }

      if (
        product.id &&
        nextType === "SERVICE" &&
        !(product.components && product.components.length > 0)
      ) {
        getPosProductComponents(product.id)
          .then((list) => {
            setRecipeComponents(
              list.map((c: any) => ({
                productId: c.productId,
                name: c.productName || c.name || "Insumo",
                unit: c.unit || "UND",
                currentStock: Number(c.currentStock ?? 0),
                quantity: Number(c.quantity),
                price: c.price != null ? Number(c.price) : undefined,
                cost:
                  c.cost !== undefined
                    ? c.cost != null
                      ? Number(c.cost)
                      : null
                    : undefined,
              })),
            );
          })
          .catch(() => {});
      }

      if (product.isVariantParent) {
        setIsLoadingVariants(true);
        getPosVariants(product.id, business?.id)
          .then((serverVars) => {
            setVariantsDraft(
              hydrateVariantsDraftFromExisting(
                product.variantAxes,
                serverVars,
                Number(product.price || 0),
                product.cost != null ? Number(product.cost) : null,
              ),
            );
          })
          .catch(() => {
            setVariantsDraft({
              enabled: true,
              samePrice: true,
              sameCost: true,
              selectedAxisKeys: Array.isArray(product.variantAxes)
                ? product.variantAxes
                : [],
              axisValues: {},
              valuePriceDeltas: {},
              rows: {},
            });
          })
          .finally(() => setIsLoadingVariants(false));
      } else {
        setVariantsDraft({
          enabled: false,
          samePrice: true,
          sameCost: true,
          selectedAxisKeys: [],
          axisValues: {},
          valuePriceDeltas: {},
          rows: {},
        });
      }
    } else {
      const defaultCatId = categories[0]?.id || "";
      const defaultCat =
        categories.find((c) => c.id === defaultCatId) || categories[0];
      const nextPharmacyItemType: PharmacyItemType =
        defaultCat?.isMedicineCategory === false ? "SUPPLY" : "MEDICINE";
      const defaultTrackStock = !isRestaurant;
      const defaultTracksBatches = Boolean(canManageBatches && isPharmacy);

      setVariantsDraft({
        enabled: false,
        samePrice: true,
        sameCost: true,
        selectedAxisKeys: [],
        axisValues: {},
        valuePriceDeltas: {},
        rows: {},
      });

      setItemType("PRODUCT");
      setServiceKind("SERVICE");
      setComponentsPricing("INCLUDED");
      setComboPricingMode("FIXED");
      setLaborPrice("");
      setShowBelowCostConfirm(false);
      setPharmacyItemType(nextPharmacyItemType);
      setShowSupplySwitchConfirm(false);
      pharmacyTypeTouchedRef.current = false;

      const hasDraft = Boolean(initialDraft);
      const cleanInitialSku = String(initialSku || "").trim();
      const rawInitCost =
        initialCost !== undefined &&
        initialCost !== null &&
        String(initialCost).trim() !== ""
          ? Number(String(initialCost).replace(",", "."))
          : NaN;
      const hasValidInitCost = Number.isFinite(rawInitCost) && rawInitCost > 0;
      const preloadedCostStr = hasValidInitCost
        ? formatPreloadedCostInput(rawInitCost)
        : "";
      const preloadedMarkupStr =
        hasValidInitCost && defaultMarkupPct !== null
          ? String(defaultMarkupPct)
          : "";

      const defaultMeasure =
        initialUnit !== undefined
          ? resolveInvoiceInitialMeasure(initialUnit, saleUnits.baseUnits)
          : resolveInitialMeasure(null, saleUnits.baseUnits);

      const initNameVal =
        hasDraft && initialDraft?.name !== undefined
          ? initialDraft.name
          : initialName || "";
      const initBarcodeVal =
        hasDraft && initialDraft?.barcode !== undefined
          ? initialDraft.barcode
          : initialBarcode || "";
      const initSkuVal =
        hasDraft && initialDraft?.sku !== undefined
          ? initialDraft.sku
          : cleanInitialSku;
      const initCategoryVal =
        hasDraft && initialDraft?.categoryId !== undefined
          ? initialDraft.categoryId
          : defaultCatId;
      const initUnitVal =
        hasDraft && initialDraft?.unit !== undefined
          ? initialDraft.unit
          : defaultMeasure.unitCode;
      const initBaseUnitVal =
        hasDraft && initialDraft?.baseUnitName !== undefined
          ? initialDraft.baseUnitName
          : defaultMeasure.baseUnitName;
      // 421b: Al reabrir el borrador, usar el costo actual de la línea salvo que se haya escrito a mano.
      const costWasEditedManually =
        hasDraft && Boolean(initialDraft?.costEditedManually);
      const priceWasEditedManually =
        hasDraft && Boolean(initialDraft?.priceEditedManually);

      costEditedManuallyRef.current = costWasEditedManually;
      priceEditedManuallyRef.current = priceWasEditedManually;
      initialCostEditedRef.current = costWasEditedManually;
      initialPriceEditedRef.current = priceWasEditedManually;

      const initCostVal =
        costWasEditedManually && initialDraft?.cost !== undefined
          ? initialDraft.cost
          : preloadedCostStr;

      const parsedResolvedCost =
        initCostVal.trim() !== ""
          ? Number(initCostVal.replace(",", "."))
          : NaN;
      const numericResolvedCost =
        Number.isFinite(parsedResolvedCost) && parsedResolvedCost > 0
          ? parsedResolvedCost
          : null;

      let initMarkupVal: string;
      let initPriceVal: string;

      if (priceWasEditedManually && initialDraft?.price !== undefined) {
        // Precio escrito a mano: conservarlo y recalcular el margen contra el costo vigente
        initPriceVal = initialDraft.price;
        const parsedManualPrice =
          initPriceVal.trim() !== ""
            ? Number(initPriceVal.replace(",", "."))
            : NaN;
        const numericManualPrice = Number.isFinite(parsedManualPrice)
          ? parsedManualPrice
          : null;
        if (
          numericResolvedCost !== null &&
          numericManualPrice !== null &&
          numericManualPrice >= 0
        ) {
          const computedMarkup =
            Math.round(
              ((numericManualPrice - numericResolvedCost) /
                numericResolvedCost) *
                10000,
            ) / 100;
          initMarkupVal = computedMarkup >= 0 ? String(computedMarkup) : "";
        } else {
          initMarkupVal =
            hasDraft && initialDraft?.markupPct !== undefined
              ? initialDraft.markupPct
              : preloadedMarkupStr;
        }
      } else {
        // Precio no escrito a mano: calcular con el margen del borrador (o el del negocio) y el costo vigente
        initMarkupVal =
          hasDraft && initialDraft?.markupPct !== undefined
            ? initialDraft.markupPct
            : preloadedMarkupStr;
        const parsedResolvedMarkup =
          initMarkupVal.trim() !== ""
            ? Number(initMarkupVal.replace(",", "."))
            : NaN;
        const numericResolvedMarkup =
          Number.isFinite(parsedResolvedMarkup) && parsedResolvedMarkup >= 0
            ? parsedResolvedMarkup
            : defaultMarkupPct;
        const computedResolvedPrice = computeSuggestedPrice(
          numericResolvedCost,
          numericResolvedMarkup,
        );
        initPriceVal =
          computedResolvedPrice !== null
            ? formatSuggestedPriceInput(computedResolvedPrice)
            : "";
      }

      setName(initNameVal);
      setDescription("");
      setImageUrl("");
      setBarcode(initBarcodeVal);
      setSku(initSkuVal);
      setCategoryId(initCategoryVal);
      setSupplierId("");
      setUnit(initUnitVal);
      setBaseUnitName(initBaseUnitVal);
      setIsCustomMeasure(false);
      setMeasureTouched(false);
      setPrice(initPriceVal);
      setPriceOverridden(false);
      setCost(initCostVal);
      setMarkupPct(initMarkupVal);
      setTaxable(false);
      setListPrice("");
      setWholesaleEnabledLocal(false);
      setWholesalePrice("");
      setWholesaleMinQty("");
      setAllowDiscount(true);
      setPromoEnabled(false);
      setPromoDiscountPct("");
      setTrackStock(defaultTrackStock);
      setStock("0");
      setStockAdjustmentReason("");
      setMinStock("5");
      setMaxStock("");
      setTracksBatches(defaultTracksBatches);
      setInitialLotNumber("");
      setInitialExpiryDate("");
      setSendToKitchen(true);
      setIsActive(true);
      setAttributes({});
      setWarrantyUseCategory(true);
      setWarrantyEnabled(false);
      setWarrantyDuration("");
      setWarrantyUnit("MONTHS");
      setWarrantyTerms("");
      setWarrantyRequiresSerial(false);
      setBatches([]);
      setBatchesStockBalance(null);
      setSingleBatchId(null);
      setSingleBatchNumber("");
      setSingleBatchExpiry("");
      setOriginalSingleBatch(null);
      setKardexMovements([]);
      setKardexTotal(0);
      setKardexError(null);
      setKardexTypeFilter("");
      setRecipeComponents([]);
      setSelectedCandidateId("");
      setCandidateQty("1");
      setComponentError(null);
      setSaleFormRows([]);
      setSaleFormsError(null);
      setIsLoadingSaleForms(false);
      setCreatedProductId(null);
      setOpenSections({
        basic: true,
        pricing: true,
        inventory: true,
        presentations: false,
        variants: false,
        batches: defaultTracksBatches,
        kardex: false,
        warranty: false,
        operation: Boolean(isRestaurant),
      });

      initialSnapshotRef.current = buildFormSnapshot({
        itemType: "PRODUCT",
        name: initNameVal,
        description: "",
        imageUrl: "",
        barcode: initBarcodeVal,
        sku: initSkuVal,
        categoryId: initCategoryVal,
        supplierId: "",
        unit: initUnitVal,
        price: initPriceVal,
        cost: initCostVal,
        markupPct: initMarkupVal,
        taxable: false,
        listPrice: "",
        wholesaleEnabledLocal: false,
        wholesalePrice: "",
        wholesaleMinQty: "",
        allowDiscount: true,
        promoEnabled: false,
        promoDiscountPct: "",
        trackStock: defaultTrackStock,
        stock: "0",
        minStock: "5",
        maxStock: "",
        tracksBatches: defaultTracksBatches,
        initialLotNumber: "",
        initialExpiryDate: "",
        singleBatchNumber: "",
        singleBatchExpiry: "",
        sendToKitchen: true,
        isActive: true,
        attributes: {},
        pharmacyItemType: nextPharmacyItemType,
        serviceKind: "SERVICE",
        componentsPricing: "INCLUDED",
        comboPricingMode: "FIXED",
        laborPrice: "",
        ...(warrantiesEnabled
          ? {
              warrantyUseCategory: true,
              warrantyEnabled: false,
              warrantyDuration: "",
              warrantyUnit: "MONTHS",
              warrantyTerms: "",
              warrantyRequiresSerial: false,
            }
          : {}),
      });
    }
  }, [
    isOpen,
    product,
    categories,
    businessTracksBatches,
    canManageBatches,
    isPharmacy,
    isRestaurant,
    initialName,
    initialBarcode,
    initialSku,
    initialCost,
    initialUnit,
    initialDraft,
    defaultMarkupPct,
    loadBatches,
    buildFormSnapshot,
  ]);

  // Reload batches if user toggles tracksBatches ON when editing existing product
  useEffect(() => {
    if (
      isOpen &&
      product?.id &&
      canManageBatches &&
      tracksBatches &&
      batches.length === 0 &&
      !isLoadingBatches
    ) {
      loadBatches(product.id);
    }
  }, [isOpen, product?.id, canManageBatches, tracksBatches]);

  const parsedCostValue = useMemo(() => parseCostInput(cost), [cost]);
  const numericCost =
    typeof parsedCostValue === "number" ? parsedCostValue : null;
  const numericPrice = useMemo(() => {
    if (!price.trim()) return null;
    const n = Number(price.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }, [price]);

  const effectiveMarkupPct = useMemo(() => {
    if (markupPct.trim() !== "") {
      const m = Number(markupPct.replace(",", "."));
      return Number.isFinite(m) && m >= 0 ? m : null;
    }
    return defaultMarkupPct;
  }, [markupPct, defaultMarkupPct]);

  const suggestedPrice = useMemo(
    () => computeSuggestedPrice(numericCost, effectiveMarkupPct),
    [numericCost, effectiveMarkupPct],
  );

  const profitSummary = useMemo(
    () => computeProfitSummary(numericPrice, numericCost, unit, currency),
    [numericPrice, numericCost, unit, currency],
  );

  // Candidatos elegibles para componentes de Servicio / Combo
  const stockedCandidates = useMemo(() => {
    if (!isService) return [];
    return catalogCandidates.filter((p) => {
      if (!p) return false;
      if (p.trackStock === false || p.type === "SERVICE" || p.isService)
        return false;
      if (p.isActive === false) return false;
      if (product?.id && p.id === product.id) return false;
      if (p.isRecipe) return false;
      if (recipeComponents.some((c) => c.productId === p.id)) return false;
      return true;
    });
  }, [catalogCandidates, isService, product?.id, recipeComponents]);

  const handleAddComponent = () => {
    setComponentError(null);
    if (!selectedCandidateId) {
      setComponentError("Seleccioná un insumo o producto de la lista.");
      return;
    }
    const candidate = catalogCandidates.find(
      (p) => p.id === selectedCandidateId,
    );
    if (!candidate) return;

    const isCandUnd = (candidate.unit || "UND") === "UND";
    const numQty = parseFloat(candidateQty);
    if (isNaN(numQty) || numQty <= 0) {
      setComponentError("Ingresá una cantidad mayor a 0.");
      return;
    }
    if (isCandUnd && !Number.isInteger(numQty)) {
      setComponentError(
        `"${candidate.name}" se maneja en unidades (UND); la cantidad debe ser entera.`,
      );
      return;
    }

    const cleanQty = isCandUnd
      ? parseInt(candidateQty, 10)
      : Number(numQty.toFixed(3));
    setRecipeComponents((prev) => [
      ...prev,
      {
        productId: candidate.id,
        name: candidate.name,
        unit: candidate.unit || "UND",
        currentStock: Number(candidate.stock ?? 0),
        quantity: cleanQty,
        price: Number(candidate.price || 0),
        cost: candidate.cost != null ? Number(candidate.cost) : null,
      },
    ]);
    setSelectedCandidateId("");
    setCandidateQty("1");
    setShowBelowCostConfirm(false);
    if (fieldErrors.recipeComponents) {
      setFieldErrors((p) => ({ ...p, recipeComponents: "" }));
    }
  };

  const handleRemoveComponent = (prodId: string) => {
    setRecipeComponents((prev) => prev.filter((c) => c.productId !== prodId));
  };

  const handleUpdateComponentQty = (prodId: string, val: string) => {
    setRecipeComponents((prev) =>
      prev.map((c) => {
        if (c.productId !== prodId) return c;
        const isCandUnd = (c.unit || "UND") === "UND";
        const num = parseFloat(val);
        if (isNaN(num)) return { ...c, quantity: 0 };
        const clean = isCandUnd
          ? Math.max(0, parseInt(val, 10) || 0)
          : Math.max(0, Number(num.toFixed(3)));
        return { ...c, quantity: clean };
      }),
    );
  };

  const recipeTotals = useMemo(() => {
    if (!isService || recipeComponents.length === 0) {
      return {
        hasComponents: false,
        totalCost: 0,
        hasAnyCost: false,
        totalRetailPrice: 0,
      };
    }

    let totalCost = 0;
    let hasAnyCost = false;
    let totalRetailPrice = 0;

    for (const comp of recipeComponents) {
      const catMatch = catalogCandidates.find((p) => p.id === comp.productId);
      const unitCost =
        comp.cost !== undefined
          ? comp.cost
          : catMatch?.cost != null
            ? Number(catMatch.cost)
            : null;
      const unitPrice =
        comp.price !== undefined
          ? Number(comp.price)
          : catMatch
            ? Number(catMatch.price || 0)
            : 0;
      const qty = Number(comp.quantity || 0);
      totalRetailPrice += qty * unitPrice;
      if (
        unitCost !== null &&
        unitCost !== undefined &&
        !isNaN(Number(unitCost))
      ) {
        hasAnyCost = true;
        totalCost += qty * Number(unitCost);
      }
    }

    return {
      hasComponents: true,
      totalCost: Math.round(totalCost * 100) / 100,
      hasAnyCost,
      totalRetailPrice: Math.round(totalRetailPrice * 100) / 100,
    };
  }, [isService, recipeComponents, catalogCandidates]);

  const serviceComboSummary = useMemo<ServiceComboSummaryView>(() => {
    const canSeeCost = !isReadOnly;
    const round2 = (n: number) => Math.round(n * 100) / 100;

    // Determinar si estamos mostrando sin cambios el registro que vino del API
    const loadedKind = product ? resolveCatalogItemKind(product) : "PRODUCT";
    const loadedCompsSig = Array.isArray(product?.components)
      ? product!.components
          .map((c) => `${c.productId}:${Number(c.quantity)}`)
          .join("|")
      : "";
    const currentCompsSig = recipeComponents
      .map((c) => `${c.productId}:${Number(c.quantity)}`)
      .join("|");

    const matchesServerService =
      Boolean(product) &&
      loadedKind !== "PRODUCT" &&
      loadedKind === serviceKind &&
      loadedCompsSig === currentCompsSig &&
      (serviceKind === "SERVICE"
        ? (product?.componentsPricing === "CHARGED" ? "CHARGED" : "INCLUDED") ===
            componentsPricing &&
          Number(laborPrice.replace(",", ".")) ===
            Number(product?.laborPrice ?? product?.price ?? 0)
        : (product?.comboPricingMode === "SUM" ? "SUM" : "FIXED") ===
            comboPricingMode &&
          (comboPricingMode === "SUM" ||
            Number(price.replace(",", ".")) ===
              Number(product?.customerPrice ?? product?.price ?? 0)));

    if (matchesServerService && product) {
      const hasServerCost =
        canSeeCost &&
        product.componentsCost !== undefined &&
        product.componentsCost !== null;
      const serverPrice =
        product.customerPrice !== undefined && product.customerPrice !== null
          ? Number(product.customerPrice)
          : product.price !== undefined && product.price !== null
            ? Number(product.price)
            : null;
      const serverCompSum =
        product.componentsPriceSum !== undefined &&
        product.componentsPriceSum !== null
          ? Number(product.componentsPriceSum)
          : recipeTotals.totalRetailPrice;

      return {
        customerPrice: serverPrice,
        componentsPriceSum: serverCompSum,
        componentsCost: hasServerCost ? Number(product.componentsCost) : null,
        estimatedProfit:
          hasServerCost &&
          product.estimatedProfit !== undefined &&
          product.estimatedProfit !== null
            ? Number(product.estimatedProfit)
            : null,
        belowCost: hasServerCost ? Boolean(product.belowCost) : false,
        showCostData: hasServerCost,
        isEstimate: false,
      };
    }

    // Estimación local mientras el usuario edita antes de guardar
    const estCost =
      canSeeCost && recipeTotals.hasComponents && recipeTotals.hasAnyCost
        ? recipeTotals.totalCost
        : null;

    let estCustomerPrice: number | null = null;
    if (serviceKind === "SERVICE") {
      const laborNum =
        laborPrice.trim() !== ""
          ? Number(laborPrice.replace(",", "."))
          : NaN;
      if (Number.isFinite(laborNum) && laborNum >= 0) {
        estCustomerPrice =
          componentsPricing === "CHARGED"
            ? round2(laborNum + recipeTotals.totalRetailPrice)
            : round2(laborNum);
      }
    } else {
      if (comboPricingMode === "SUM") {
        estCustomerPrice =
          recipeComponents.length > 0 ? recipeTotals.totalRetailPrice : null;
      } else {
        const fixedNum =
          price.trim() !== "" ? Number(price.replace(",", ".")) : NaN;
        if (Number.isFinite(fixedNum) && fixedNum >= 0) {
          estCustomerPrice = round2(fixedNum);
        }
      }
    }

    const estProfit =
      estCustomerPrice !== null && estCost !== null
        ? round2(estCustomerPrice - estCost)
        : null;
    const estBelowCost =
      estCustomerPrice !== null && estCost !== null && estCustomerPrice < estCost;

    return {
      customerPrice: estCustomerPrice,
      componentsPriceSum: recipeTotals.totalRetailPrice,
      componentsCost: estCost,
      estimatedProfit: estProfit,
      belowCost: estBelowCost,
      showCostData: canSeeCost && recipeTotals.hasComponents && recipeTotals.hasAnyCost,
      isEstimate: true,
    };
  }, [
    isReadOnly,
    product,
    recipeComponents,
    recipeTotals,
    serviceKind,
    componentsPricing,
    comboPricingMode,
    laborPrice,
    price,
  ]);

  const currentSnapshot = buildFormSnapshot({
    itemType,
    name,
    description,
    imageUrl,
    barcode,
    sku,
    categoryId,
    supplierId,
    unit,
    price,
    cost,
    markupPct,
    taxable,
    listPrice,
    wholesaleEnabledLocal,
    wholesalePrice,
    wholesaleMinQty,
    allowDiscount,
    promoEnabled,
    promoDiscountPct,
    trackStock,
    stock,
    minStock,
    maxStock,
    tracksBatches,
    initialLotNumber,
    initialExpiryDate,
    singleBatchNumber: "",
    singleBatchExpiry: "",
    sendToKitchen,
    isActive,
    attributes,
    pharmacyItemType,
    serviceKind,
    componentsPricing,
    comboPricingMode,
    laborPrice,
    ...(warrantiesEnabled
      ? {
          warrantyUseCategory,
          warrantyEnabled,
          warrantyDuration,
          warrantyUnit,
          warrantyTerms,
          warrantyRequiresSerial,
        }
      : {}),
  });

  // Account for singleBatch initial snapshot load asynchronously
  const singleBatchDirty = Boolean(
    originalSingleBatch &&
    (singleBatchNumber !== originalSingleBatch.number ||
      singleBatchExpiry !== originalSingleBatch.expiry),
  );

  const isDirty =
    Boolean(initialSnapshotRef.current) &&
    (currentSnapshot !== initialSnapshotRef.current || singleBatchDirty);

  const exactNameMatch = useMemo(() => {
    if (product || !availableProducts || availableProducts.length === 0) return null;
    const norm = name.trim().toLowerCase().replace(/\s+/g, " ");
    if (!norm) return null;
    return (
      availableProducts.find(
        (p) =>
          p.isActive !== false &&
          p.type !== "SERVICE" &&
          String(p.name || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ") === norm,
      ) || null
    );
  }, [product, availableProducts, name]);

  const handleRequestClose = () => {
    if (isSubmitting) return;
    if (!product && onSaveDraftOnClose) {
      const manualFlagsChanged =
        costEditedManuallyRef.current !== initialCostEditedRef.current ||
        priceEditedManuallyRef.current !== initialPriceEditedRef.current;
      if (isDirty || manualFlagsChanged) {
        onSaveDraftOnClose({
          name,
          barcode,
          sku,
          cost,
          markupPct,
          price,
          categoryId,
          unit,
          baseUnitName,
          costEditedManually: costEditedManuallyRef.current,
          priceEditedManually: priceEditedManuallyRef.current,
        });
      }
      onClose();
      return;
    }
    if (!isReadOnly && isDirty && !showDiscardConfirm) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAttributeChange = (
    key: string,
    value: any,
    optionId?: string,
  ) => {
    setAttributes((prev) => {
      const next = { ...prev, [key]: value };
      if (optionId !== undefined) {
        next[`${key}_id`] = optionId;
      } else {
        delete next[`${key}_id`];
      }
      return next;
    });
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const handleTracksBatchesToggle = (checked: boolean) => {
    if (isReadOnly) return;
    setPendingEnableBatchesConfirm(false);
    setPendingDisableBatchesConfirm(false);

    if (checked && !tracksBatches) {
      const currentStockNum = parseFloat(stock) || (product?.stock ?? 0);
      if (product && currentStockNum > 0 && !confirmedInitialBatch) {
        setPendingEnableBatchesConfirm(true);
        return;
      }
      setTracksBatches(true);
      setOpenSections((prev) => ({ ...prev, batches: true }));
      return;
    }

    if (!checked && tracksBatches && product) {
      const activeCount = batches.filter((b) => Number(b.quantity) > 0).length;
      if (activeCount > 0 && !confirmedDisableBatches) {
        setPendingDisableBatchesConfirm(true);
        return;
      }
    }

    setTracksBatches(checked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSave(false, false);
  };

  const executeSave = async (
    skipSupplyConfirm: boolean,
    skipBelowCostConfirm = false,
  ) => {
    if (isReadOnly || isSubmitting) return;

    setError(null);
    setFieldErrors({});
    setShowSupplySwitchConfirm(false);
    setShowBelowCostConfirm(false);

    const nextFieldErrors: Record<string, string> = {};

    if (!name.trim() || name.trim().length < 2) {
      nextFieldErrors.name = "El nombre debe tener al menos 2 caracteres.";
    }
    if (!categoryId) {
      nextFieldErrors.categoryId = "Seleccioná una categoría.";
    }

    const numPrice = Number(price.replace(",", "."));
    const numLaborPrice = Number(laborPrice.replace(",", "."));

    if (!isService) {
      if (parsedCostValue === "invalid") {
        nextFieldErrors.cost = "El costo no puede ser negativo.";
      }

      if (!price.trim() || !Number.isFinite(numPrice) || numPrice < 0) {
        nextFieldErrors.price =
          "Ingresá un precio de venta válido (mayor o igual a 0).";
      }

      if (markupPct.trim() !== "") {
        const m = Number(markupPct.replace(",", "."));
        if (!Number.isFinite(m) || m < 0 || m > 1000) {
          nextFieldErrors.markupPct = "El margen debe estar entre 0% y 1000%.";
        }
      }
    } else if (isPureService) {
      if (
        !laborPrice.trim() ||
        !Number.isFinite(numLaborPrice) ||
        numLaborPrice < 0
      ) {
        nextFieldErrors.laborPrice =
          "Ingresá un precio de mano de obra válido (mayor o igual a 0).";
      }
    } else if (isCombo) {
      if (recipeComponents.length === 0) {
        nextFieldErrors.recipeComponents =
          "Un combo debe tener al menos un producto componente.";
      }
      if (comboPricingMode === "FIXED") {
        if (!price.trim() || !Number.isFinite(numPrice) || numPrice < 0) {
          nextFieldErrors.price =
            "Ingresá un precio fijo válido para el combo (mayor o igual a 0).";
        }
      }
    }

    const effectiveReferencePrice = !isService
      ? numPrice
      : (serviceComboSummary.customerPrice ?? 0);

    if (
      isWholesaleActive &&
      (!isService || hasExistingWholesaleOnService) &&
      wholesaleEnabledLocal
    ) {
      const wpNum = Number(wholesalePrice.replace(",", "."));
      const wmqNum = Number(wholesaleMinQty.replace(",", "."));
      if (!wholesalePrice.trim() || !Number.isFinite(wpNum) || wpNum <= 0) {
        nextFieldErrors.wholesalePrice =
          "Ingresá un precio por mayor mayor a 0.";
      } else if (
        Number.isFinite(effectiveReferencePrice) &&
        effectiveReferencePrice > 0 &&
        wpNum >= effectiveReferencePrice
      ) {
        nextFieldErrors.wholesalePrice =
          "El precio por mayor debe ser menor al precio de venta normal.";
      }
      if (!wholesaleMinQty.trim() || !Number.isFinite(wmqNum) || wmqNum < 2) {
        nextFieldErrors.wholesaleMinQty =
          "La cantidad mínima por mayor debe ser al menos 2.";
      }
    }

    const hasActiveListPrice =
      !isService &&
      useListPrice &&
      listPrice.trim() !== "" &&
      Number(listPrice.replace(",", ".")) >
        (Number.isFinite(numPrice) ? numPrice : 0);

    if (promoEnabled && !hasActiveListPrice) {
      const pctNum = Number(promoDiscountPct.replace(",", "."));
      if (
        !promoDiscountPct.trim() ||
        !Number.isFinite(pctNum) ||
        pctNum <= 0 ||
        pctNum >= 100
      ) {
        nextFieldErrors.promoDiscountPct =
          "El descuento promocional debe ser mayor a 0% y menor a 100%.";
      }
    }

    // Validación de campos de farmacia (paridad con backend 233a, 304a y 373a)
    if (isPharmacy && !isService) {
      const validation = validateProductForIndustry(
        "farmacia",
        itemType,
        {
          name: name.trim(),
          listPrice,
          cost,
          price,
          stock,
          minStock,
          supplierId,
          attributes,
        },
        { useListPrice, pharmacyItemType },
      );
      if (!validation.isValid) {
        Object.assign(nextFieldErrors, validation.errors);
      }
    }

    // Validación de campos custom requeridos
    const exemptSupplyClinicalFields =
      isPharmacy && !isService && pharmacyItemType === "SUPPLY";
    for (const f of activeCustomFields) {
      if (
        exemptSupplyClinicalFields &&
        (PHARMACY_CLINICAL_FIELD_KEYS as readonly string[]).includes(
          f.key.toLowerCase(),
        )
      ) {
        continue;
      }
      if (f.required) {
        const val = normalizeDynamicAttributeValue(attributes[f.key]).trim();
        if (!val) {
          nextFieldErrors[f.key] = `El campo "${f.label}" es obligatorio.`;
        }
      }
    }

    // Validación de lote único inline cuando edita
    if (
      product &&
      canManageBatches &&
      tracksBatches &&
      singleBatchId &&
      !singleBatchNumber.trim()
    ) {
      nextFieldErrors.singleBatchNumber =
        "El número de lote no puede estar vacío.";
    }

    if (isService && recipeComponents.length > 0) {
      const invalidComp = recipeComponents.find(
        (c) => !c.quantity || Number(c.quantity) <= 0,
      );
      if (invalidComp) {
        nextFieldErrors.recipeComponents = `El insumo "${invalidComp.name}" debe tener una cantidad mayor a 0.`;
      }
    }

    if (!isService && variantsDraft.enabled) {
      if (variantsDraft.selectedAxisKeys.length === 0) {
        nextFieldErrors.variants =
          "Seleccioná al menos una opción para las variantes (por ejemplo: Talla o Color).";
      } else {
        const emptyAxis = variantsDraft.selectedAxisKeys.find(
          (k) =>
            !variantsDraft.axisValues[k] ||
            variantsDraft.axisValues[k].length === 0,
        );
        if (emptyAxis) {
          const axisField = productFields.find((f) => f.key === emptyAxis);
          nextFieldErrors.variants = `Agregá al menos un valor para "${axisField?.label || emptyAxis}".`;
        }
      }

      if (!nextFieldErrors.variants) {
        const total = countTotalCombinations(
          variantsDraft.selectedAxisKeys,
          variantsDraft.axisValues,
        );
        if (total === 0) {
          nextFieldErrors.variants =
            "Tenés que definir al menos una combinación de variante.";
        } else if (total > MAX_VARIANTS) {
          nextFieldErrors.variants = `Demasiadas variantes (${total}). El máximo permitido es ${MAX_VARIANTS}.`;
        } else {
          const combos = buildCombinations(
            variantsDraft.selectedAxisKeys,
            variantsDraft.axisValues,
          );
          const hasAnyChecked = combos.some((c) =>
            isComboChecked(variantsDraft, c.comboKey),
          );
          if (!hasAnyChecked) {
            nextFieldErrors.variants =
              "Tenés que seleccionar al menos una combinación de variante.";
          }
        }
      }
    }

    // Validar formas de venta inline antes de guardar el producto (paridad Desktop)
    let hasSaleFormsValidationError = false;
    if (!isService && !variantsDraft.enabled) {
      const nonBlankForms = saleFormRows.filter((r) => !isBlankSaleFormRow(r));
      if (nonBlankForms.length > 0) {
        const formsCheck = validateSaleFormRows(saleFormRows);
        setSaleFormRows(formsCheck.rows);
        setSaleFormsError(formsCheck.error);
        if (formsCheck.error) {
          hasSaleFormsValidationError = true;
        }
      } else {
        setSaleFormsError(null);
      }
    }

    // 358c / 374c: validar garantía del producto antes de llamar al API
    if (warrantiesEnabled && !warrantyUseCategory && warrantyEnabled) {
      const wValidation = validateWarrantyDuration(
        warrantyDuration,
        warrantyUnit,
      );
      if (wValidation.durationError) {
        nextFieldErrors.warrantyDuration = wValidation.durationError;
      }
      if (wValidation.unitError) {
        nextFieldErrors.warrantyUnit = wValidation.unitError;
      }
    }

    if (
      Object.keys(nextFieldErrors).length > 0 ||
      hasSaleFormsValidationError
    ) {
      setFieldErrors(nextFieldErrors);
      setOpenSections((prev) => ({
        basic: true,
        pricing: true,
        inventory: !isService,
        presentations: hasSaleFormsValidationError ? true : prev.presentations,
        variants: false,
        batches: Boolean(canManageBatches && tracksBatches),
        kardex: prev.kardex,
        warranty:
          Boolean(nextFieldErrors.warrantyDuration || nextFieldErrors.warrantyUnit) ||
          prev.warranty,
        operation: Boolean(isRestaurant),
      }));
      setError(
        hasSaleFormsValidationError && Object.keys(nextFieldErrors).length === 0
          ? "Revisá las formas de venta marcadas antes de guardar."
          : "Revisá los campos marcados antes de guardar.",
      );
      errorBannerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
      return;
    }

    // 373c: pedir confirmación antes de pasar a insumo si tenía principio activo o receta
    if (
      isPharmacy &&
      !isService &&
      pharmacyItemType === "SUPPLY" &&
      !skipSupplyConfirm
    ) {
      const origAttrs =
        product?.attributes && typeof product.attributes === "object"
          ? product.attributes
          : {};
      const hadActiveIngredient = Boolean(
        normalizeDynamicAttributeValue(attributes.principio_activo).trim() ||
          normalizeDynamicAttributeValue(
            origAttrs.principio_activo ?? product?.principio_activo,
          ).trim(),
      );
      const hadPrescription = Boolean(
        attributes.requiere_receta === true ||
          attributes.requiere_receta === "true" ||
          origAttrs.requiere_receta === true ||
          origAttrs.requiere_receta === "true",
      );
      if (hadActiveIngredient || hadPrescription) {
        setShowSupplySwitchConfirm(true);
        return;
      }
    }

    // 380c: pedir confirmación al guardar un combo o servicio por debajo del costo
    if (
      isService &&
      !skipBelowCostConfirm &&
      !isReadOnly &&
      serviceComboSummary.showCostData &&
      serviceComboSummary.belowCost
    ) {
      setShowBelowCostConfirm(true);
      return;
    }

    // 304c: con el interruptor apagado no se manda listPrice (ni null), para conservar el valor guardado.
    const numListPrice = !useListPrice
      ? undefined
      : listPrice.trim() !== ""
        ? Number(listPrice.replace(",", "."))
        : product
          ? null
          : undefined;

    const numMarkupPct =
      markupPct.trim() !== ""
        ? Number(markupPct.replace(",", "."))
        : product
          ? null
          : undefined;

    const parsedWp =
      isWholesaleActive &&
      (!isService || hasExistingWholesaleOnService) &&
      wholesaleEnabledLocal &&
      wholesalePrice.trim() !== ""
        ? Number(wholesalePrice.replace(",", "."))
        : product
          ? null
          : undefined;
    const parsedWmq =
      isWholesaleActive &&
      (!isService || hasExistingWholesaleOnService) &&
      wholesaleEnabledLocal &&
      wholesaleMinQty.trim() !== ""
        ? Number(wholesaleMinQty.replace(",", "."))
        : product
          ? null
          : undefined;

    const parsedPromoPct =
      promoEnabled && !hasActiveListPrice && promoDiscountPct.trim() !== ""
        ? Math.round(Number(promoDiscountPct.replace(",", ".")) * 100) / 100
        : product
          ? null
          : undefined;

    const matchedBaseForSubmit = !isCustomMeasure
      ? saleUnits.baseUnits.find(
          (u) =>
            u.name.trim().toLowerCase() ===
            (baseUnitName || "").trim().toLowerCase(),
        )
      : null;
    const allowsDecimals = matchedBaseForSubmit
      ? Boolean(matchedBaseForSubmit.allowsDecimals)
      : Boolean(selectedUnitObj?.allowsDecimals);
    const parseStockNum = (val: string) => {
      const n = Number(val.replace(",", ".")) || 0;
      return allowsDecimals ? Number(n.toFixed(3)) : Math.round(n);
    };

    const parsedStock = !isService && trackStock ? parseStockNum(stock) : 0;
    const parsedMinStock =
      !isService && trackStock ? parseStockNum(minStock) : undefined;
    const parsedMaxStock =
      !isService && trackStock && maxStock.trim() !== ""
        ? parseStockNum(maxStock)
        : undefined;

    const isPharmacyProduct = isPharmacy && !isService;
    const cleanedAttributes: Record<string, any> = { ...attributes };

    const payload: Record<string, any> = {
      name: name.trim(),
      description: description.trim() || undefined,
      imageUrl: imageUrl.trim() || null,
      type: itemType,
      categoryId,
      supplierId: supplierId || undefined,
      barcode: !isService ? barcode.trim() || undefined : undefined,
      sku: !isService ? sku.trim() || undefined : undefined,
      unit: isService ? "UND" : unit,
      ...(baseUnitName.trim()
        ? { baseUnitName: baseUnitName.trim() }
        : product?.baseUnitName
          ? { baseUnitName: null }
          : {}),
      taxable,
      allowDiscount,
      promoDiscountPct: parsedPromoPct,
      trackStock: isService ? false : trackStock,
      minStock: parsedMinStock,
      maxStock: parsedMaxStock,
      sendToKitchen: isRestaurant && !isService ? sendToKitchen : true,
      isActive,
      attributes: cleanedAttributes,
    };

    if (!isService) {
      payload.price = numPrice;
      payload.cost =
        typeof parsedCostValue === "number"
          ? parsedCostValue
          : product
            ? null
            : undefined;
      payload.markupPct = numMarkupPct;
      payload.listPrice = numListPrice;
    } else if (isPureService) {
      // 380a: en SERVICE el API calcula price y cost; no enviar price, cost, markupPct ni comboPricingMode
      payload.serviceKind = "SERVICE";
      payload.componentsPricing = componentsPricing;
      payload.laborPrice = numLaborPrice;
      payload.components = recipeComponents.map((c) => ({
        productId: c.productId,
        quantity: Number(c.quantity),
      }));
    } else if (isCombo) {
      // 380a: en COMBO el API calcula cost (y price en modo SUM); no enviar cost, markupPct ni laborPrice
      payload.serviceKind = "COMBO";
      payload.comboPricingMode = comboPricingMode;
      if (comboPricingMode === "FIXED") {
        payload.price = numPrice;
      }
      payload.components = recipeComponents.map((c) => ({
        productId: c.productId,
        quantity: Number(c.quantity),
      }));
    }

    if (!product) {
      payload.stock = parsedStock;
      if (canManageBatches && trackStock && tracksBatches) {
        payload.tracksBatches = true;
        if (parsedStock > 0) {
          if (initialLotNumber.trim())
            payload.initialLotNumber = initialLotNumber.trim();
          if (initialExpiryDate) payload.initialExpiryDate = initialExpiryDate;
        }
      }
    } else {
      // No sobrescribir stock directamente cuando tiene lotes activos para preservar SUM(ProductBatch.quantity)
      if (!isService && trackStock && !tracksBatches) {
        payload.stock = parsedStock;
        if (
          parsedStock !== Number(product.stock ?? 0) &&
          stockAdjustmentReason.trim()
        ) {
          payload.stockAdjustmentReason = stockAdjustmentReason.trim();
        }
      }
      if (canManageBatches && trackStock) {
        payload.tracksBatches = tracksBatches;
        if (confirmedInitialBatch || confirmedDisableBatches) {
          payload.confirm = true;
        }
      }
    }

    if (!isService && variantsDraft.enabled) {
      payload.isVariantParent = true;
      payload.stock = 0;
      payload.trackStock = false;
      payload.barcode = undefined;
      payload.sku = undefined;
    }

    if (isWholesaleActive && (!isService || hasExistingWholesaleOnService)) {
      payload.wholesalePrice = parsedWp;
      payload.wholesaleMinQty = parsedWmq;
      payload.wholesale_price = parsedWp;
      payload.wholesale_min_qty = parsedWmq;
    }

    if (isPharmacyProduct) {
      payload.pharmacyItemType = pharmacyItemType;
      payload.laboratorio =
        normalizeDynamicAttributeValue(cleanedAttributes.laboratorio) ||
        undefined;
      payload.presentacion =
        normalizeDynamicAttributeValue(cleanedAttributes.presentacion) ||
        undefined;
      if (pharmacyItemType === "SUPPLY") {
        cleanedAttributes.principio_activo = "";
        cleanedAttributes.requiere_receta = false;
      } else {
        payload.principio_activo =
          normalizeDynamicAttributeValue(cleanedAttributes.principio_activo) ||
          undefined;
      }
    }

    // 358c: solo enviar los 5 campos de garantía cuando el módulo está activo
    if (warrantiesEnabled) {
      if (warrantyUseCategory) {
        payload.warrantyEnabled = null;
        payload.warrantyDuration = null;
        payload.warrantyUnit = null;
        payload.warrantyTerms = null;
        payload.warrantyRequiresSerial = null;
      } else if (warrantyEnabled) {
        payload.warrantyEnabled = true;
        payload.warrantyDuration = Number(warrantyDuration.trim());
        payload.warrantyUnit = warrantyUnit;
        payload.warrantyTerms = warrantyTerms.trim() || null;
        payload.warrantyRequiresSerial = warrantyRequiresSerial;
      } else {
        payload.warrantyEnabled = false;
        payload.warrantyDuration = null;
        payload.warrantyUnit = null;
        payload.warrantyTerms = null;
        payload.warrantyRequiresSerial = false;
      }
    }

    const canUseSharedPriceOverride =
      !isService || (isCombo && comboPricingMode === "FIXED");
    const targetProductId = product?.id || createdProductId;
    if (isSharedCatalogContext && canUseSharedPriceOverride && targetProductId) {
      payload.priceOverridden = priceOverridden;
      const wasOverridden = Boolean(product?.priceOverridden);
      const priceUnchanged =
        product?.price != null &&
        Math.round(Number(product.price) * 100) === Math.round(numPrice * 100);
      if (wasOverridden && !priceOverridden && priceUnchanged) {
        delete payload.price;
      }
    } else if (
      isSharedCatalogContext &&
      canUseSharedPriceOverride &&
      !targetProductId &&
      priceOverridden
    ) {
      payload.priceOverridden = true;
    }

    setIsSubmitting(true);
    try {
      const collectedWarnings: SharedCatalogWarning[] = [];
      let savedProduct: PosProductItem;
      if (targetProductId) {
        savedProduct = await updatePosProduct(targetProductId, payload);
        if (Array.isArray(savedProduct?.sharedCatalogWarnings)) {
          collectedWarnings.push(...savedProduct.sharedCatalogWarnings);
        }
        if (
          product &&
          canManageBatches &&
          tracksBatches &&
          singleBatchId &&
          originalSingleBatch
        ) {
          if (
            singleBatchNumber.trim() !== originalSingleBatch.number ||
            singleBatchExpiry !== originalSingleBatch.expiry
          ) {
            await updatePosBatch(singleBatchId, {
              batchNumber: singleBatchNumber.trim(),
              expiryDate: singleBatchExpiry ? singleBatchExpiry : null,
            });
          }
        }
      } else {
        savedProduct = await createPosProduct(payload);
        if (Array.isArray(savedProduct?.sharedCatalogWarnings)) {
          collectedWarnings.push(...savedProduct.sharedCatalogWarnings);
        }
      }

      // Sincronizar formas de venta inline (crear nuevas y actualizar las que cambiaron, paridad Desktop)
      if (!isService && !variantsDraft.enabled) {
        const nonBlankForms = saleFormRows.filter(
          (r) => !isBlankSaleFormRow(r),
        );
        if (nonBlankForms.length > 0) {
          const syncResult = await syncSaleFormRows(
            savedProduct.id,
            saleFormRows,
            business?.id,
            isSharedCatalogContext,
          );
          if (syncResult.warnings.length > 0) {
            collectedWarnings.push(...syncResult.warnings);
          }
          setSaleFormRows(syncResult.rows);
          if (syncResult.failures > 0) {
            if (!product) setCreatedProductId(savedProduct.id);
            setSaleFormsError(
              `${syncResult.failures} forma(s) de venta no se pudieron guardar. Revisá los mensajes en rojo y tocá Guardar de nuevo.`,
            );
            setOpenSections((prev) => ({ ...prev, presentations: true }));
            setError(
              `El producto se guardó, pero ${syncResult.failures} forma(s) de venta tuvieron error. Corregilas y tocá Guardar de nuevo.`,
            );
            errorBannerRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
            });
            return;
          }
        }
      }

      // 380c: Servicio y Combo ya guardan components en POST/PUT; Producto (incl. recetas) mantiene flujo actual
      if (!isService && product?.isRecipe) {
        await setPosProductComponents(savedProduct.id, []);
      }

      if (!isService && variantsDraft.enabled) {
        // 1. Crear opciones en ProductFields de tipo LIST que no existan
        for (const axisKey of variantsDraft.selectedAxisKeys) {
          const field = productFields.find(
            (f) => f.key.toLowerCase() === axisKey.toLowerCase(),
          );
          if (field && field.dataType === "LIST") {
            const existingLabels = extractFieldOptionLabels(field).map((l) =>
              l.trim().toLowerCase(),
            );
            const curValues = variantsDraft.axisValues[axisKey] || [];
            for (const val of curValues) {
              if (
                val.trim() &&
                !existingLabels.includes(val.trim().toLowerCase())
              ) {
                try {
                  await createPosProductFieldOption(
                    field.id,
                    { label: val.trim() },
                    business?.id,
                  );
                } catch {
                  // Si ya existe o falla opción, continuar
                }
              }
            }
          }
        }

        // 2. Generar combinaciones en backend
        const activeAxes = variantsDraft.selectedAxisKeys.map((key) => ({
          key,
          values: variantsDraft.axisValues[key] || [],
        }));
        await generatePosVariants(
          savedProduct.id,
          { axes: activeAxes },
          business?.id,
        );

        // 3. Traer variantes del servidor para obtener sus IDs
        const serverVariants = await getPosVariants(
          savedProduct.id,
          business?.id,
        );
        const byComboKey = new Map(
          serverVariants.map((v) => [
            makeCanonicalComboKey(v.variantValues),
            v,
          ]),
        );

        const combos = buildCombinations(
          variantsDraft.selectedAxisKeys,
          variantsDraft.axisValues,
        ).slice(0, MAX_VARIANTS);

        const nextRows: Record<string, DraftVariantRow> = {
          ...variantsDraft.rows,
        };
        let partialFailures = 0;

        for (const combo of combos) {
          const serverVar = byComboKey.get(combo.comboKey);
          if (!serverVar) continue;

          const currentRow: DraftVariantRow = nextRows[combo.comboKey] || {
            comboKey: combo.comboKey,
            label: combo.label,
            variantValues: combo.variantValues,
            priceText: String(numPrice),
            costText:
              typeof parsedCostValue === "number"
                ? String(parsedCostValue)
                : "",
            barcode: "",
            sku: "",
            initialStockText: "",
            isActive: true,
            excluded: false,
          };

          if (currentRow.savedOk) continue;

          const desiredActive = !currentRow.excluded && currentRow.isActive;

          let desiredPrice = numPrice;
          if (!variantsDraft.samePrice && currentRow.priceText) {
            const parsedRowPrice = Number(
              currentRow.priceText.replace(",", ".").trim(),
            );
            if (Number.isFinite(parsedRowPrice) && parsedRowPrice >= 0) {
              desiredPrice = parsedRowPrice;
            }
          } else {
            let deltaSum = 0;
            if (Array.isArray(serverVar.variantValues)) {
              for (const vv of serverVar.variantValues) {
                const d =
                  variantsDraft.valuePriceDeltas[`${vv.key}::${vv.value}`] ??
                  variantsDraft.valuePriceDeltas[vv.value];
                if (typeof d === "number" && Number.isFinite(d)) {
                  deltaSum += d;
                }
              }
            }
            desiredPrice = Math.max(
              0,
              Math.round((numPrice + deltaSum) * 100) / 100,
            );
          }

          let desiredCost: number | null | undefined =
            typeof parsedCostValue === "number" ? parsedCostValue : null;
          if (!variantsDraft.sameCost && currentRow.costText !== undefined) {
            const parsedRowCost = currentRow.costText.trim()
              ? Number(currentRow.costText.replace(",", ".").trim())
              : null;
            if (
              parsedRowCost === null ||
              (Number.isFinite(parsedRowCost) && parsedRowCost >= 0)
            ) {
              desiredCost = parsedRowCost;
            }
          }

          const desiredBarcode = currentRow.barcode?.trim() || null;
          const desiredSku = currentRow.sku?.trim() || null;

          try {
            await updatePosVariant(
              savedProduct.id,
              serverVar.id,
              {
                price: desiredPrice,
                cost: desiredCost,
                barcode: desiredBarcode,
                sku: desiredSku,
                isActive: desiredActive,
              },
              business?.id,
            );

            if (!currentRow.existingId && desiredActive) {
              const initStock = Number(
                (currentRow.initialStockText || "").replace(",", ".").trim(),
              );
              if (Number.isFinite(initStock) && initStock > 0) {
                try {
                  await createPosInventoryAdjustment(
                    {
                      productId: serverVar.id,
                      type: "CORRECTION",
                      qtyDelta: initStock,
                      reason: "Stock inicial",
                    },
                    undefined,
                    business?.id,
                  );
                } catch (adjErr) {
                  console.error("Error setting initial variant stock:", adjErr);
                }
              }
            }

            nextRows[combo.comboKey] = {
              ...currentRow,
              existingId: serverVar.id,
              savedOk: true,
              error: undefined,
            };
          } catch (varErr: any) {
            partialFailures++;
            const errMsg = extractApiErrorMessage(
              varErr,
              "Error al actualizar variante",
            );
            nextRows[combo.comboKey] = {
              ...currentRow,
              existingId: serverVar.id,
              savedOk: false,
              error: errMsg,
            };
          }
        }

        setVariantsDraft((prev) => ({ ...prev, rows: nextRows }));

        if (partialFailures > 0) {
          setError(
            `Se guardó el producto, pero ${partialFailures} variante(s) tuvieron error. Corregilas abajo y tocá Guardar de nuevo.`,
          );
          setOpenSections((prev) => ({ ...prev, pricing: true }));
          errorBannerRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
          return;
        }
      }

      if (collectedWarnings.length > 0) {
        onSharedCatalogWarnings?.(collectedWarnings);
        const firstMsg =
          collectedWarnings[0]?.message ||
          "Hubo avisos al replicar en otras sucursales.";
        toast(
          collectedWarnings.length === 1
            ? `Guardado con aviso: ${firstMsg}`
            : `Guardado con ${collectedWarnings.length} avisos de réplica: ${firstMsg}`,
          { icon: "⚠️", duration: 6000 },
        );
      }

      if (!product) {
        onProductCreated?.(savedProduct);
      }

      onSaved();
      onClose();
    } catch (err: any) {
      const msg = extractApiErrorMessage(
        err,
        "No se pudo guardar el producto.",
      );
      if (
        err?.response?.status === 422 ||
        err?.response?.data?.code ===
          "BATCH_PRODUCT_DIRECT_STOCK_EDIT_FORBIDDEN"
      ) {
        setFieldErrors((prev) => ({ ...prev, stock: msg }));
        setOpenSections((prev) => ({ ...prev, inventory: true }));
      }
      if (
        err?.response?.data?.code === "PRODUCT_REQUIRED_FIELDS" &&
        Array.isArray(err?.response?.data?.fields)
      ) {
        const aliasMap: Record<string, string> = {
          laboratory: "laboratorio",
          laboratorio: "laboratorio",
          activeingredient: "principio_activo",
          active_ingredient: "principio_activo",
          principio_activo: "principio_activo",
          presentation: "presentacion",
          presentacion: "presentacion",
          list_price: "listPrice",
          listprice: "listPrice",
          min_stock: "minStock",
          minstock: "minStock",
          supplier_id: "supplierId",
          supplierid: "supplierId",
          currentstock: "stock",
          stock: "stock",
          cost: "cost",
          price: "price",
          name: "name",
        };
        const apiFieldErrors: Record<string, string> = {};
        for (const rawField of err.response.data.fields) {
          if (typeof rawField !== "string" || !rawField.trim()) continue;
          const lower = rawField.trim().toLowerCase();
          const matchedField = productFields.find(
            (pf) => pf.key.toLowerCase() === lower,
          );
          const mappedKey =
            matchedField?.key || aliasMap[lower] || rawField.trim();
          apiFieldErrors[mappedKey] = "Campo obligatorio.";
        }
        if (Object.keys(apiFieldErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...apiFieldErrors }));
          setOpenSections((prev) => ({
            ...prev,
            basic: true,
            pricing: true,
            inventory: !isService,
          }));
        }
      }
      if (
        warrantiesEnabled &&
        !warrantyUseCategory &&
        warrantyEnabled &&
        err?.response?.status === 400 &&
        /garant|plazo|d[ií]as|meses|a[ñn]os/i.test(msg)
      ) {
        setFieldErrors((prev) => ({ ...prev, warrantyDuration: msg }));
        setOpenSections((prev) => ({ ...prev, warranty: true }));
      }
      if (
        err?.response?.data?.code === "COMBO_REQUIRES_COMPONENTS" ||
        err?.response?.data?.code === "RECIPE_COMPONENT_NOT_STOCKED" ||
        err?.response?.data?.code === "RECIPE_NESTED_NOT_ALLOWED"
      ) {
        setFieldErrors((prev) => ({ ...prev, recipeComponents: msg }));
      }
      setError(msg);
      errorBannerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const selectedCustomUnitName =
    units
      .find((u) => u.code.toUpperCase() === (unit || "").toUpperCase())
      ?.name?.trim() || "";
  const matchedSelectedBaseUnit = !isCustomMeasure
    ? saleUnits.baseUnits.find(
        (u) =>
          u.name.trim().toLowerCase() ===
          (baseUnitName || "").trim().toLowerCase(),
      ) || null
    : null;
  const knownBuiltInUnits = [
    "UND",
    "LB",
    "KG",
    "LT",
    "ML",
    "GAL",
    "MT",
    "ROLLO",
    "DOC",
    "PAR",
    "CAJA",
  ];
  const rawMeasureName =
    baseUnitName.trim() ||
    (knownBuiltInUnits.includes((unit || "UND").toUpperCase())
      ? getBaseUnitDisplayName({ baseUnitName: "", unit })
      : selectedCustomUnitName ||
        getBaseUnitDisplayName({ baseUnitName: "", unit }));
  const measureLabels = getMeasureLabels(
    rawMeasureName,
    saleUnits.baseUnits,
    saleUnits.formSuggestions,
  );
  const measureDisplay = measureLabels.display;
  const measureSingular = measureLabels.singular;
  const measurePlural = measureLabels.plural;
  const measureAllowsDecimals = matchedSelectedBaseUnit
    ? Boolean(matchedSelectedBaseUnit.allowsDecimals)
    : Boolean(selectedUnitObj?.allowsDecimals);
  const activeSaleFormRows = saleFormRows.filter((r) => !isBlankSaleFormRow(r));
  const namedSaleFormRows = saleFormRows.filter(
    (r) => r.name.trim().length > 0,
  );
  const activePresentationsCount = activeSaleFormRows.length;
  const closedFormsSummary =
    namedSaleFormRows.length === 0
      ? "(opcional)"
      : `${namedSaleFormRows.length} ${namedSaleFormRows.length === 1 ? "forma" : "formas"}: ${namedSaleFormRows
          .map((r) => r.name.trim())
          .join(", ")}`;
  const equivalenceForms = activeSaleFormRows
    .map((r) => ({
      name: r.name.trim(),
      factor: parseFloat((r.factorText || "").replace(",", ".").trim()),
    }))
    .filter(
      (f) => f.name.length > 0 && Number.isFinite(f.factor) && f.factor > 0,
    );
  const applicableFormSuggestions = saleUnits.formSuggestions.filter(
    (s) =>
      !s.forBaseUnit ||
      s.forBaseUnit.trim().toLowerCase() ===
        measureDisplay.trim().toLowerCase(),
  );
  const dynamicPresentationTitle = buildDynamicSaleFormsTitle(
    applicableFormSuggestions,
  );
  const showMeasureChangeWarning =
    Boolean(product) &&
    measureTouched &&
    (Number(product?.stock || 0) !== 0 || activePresentationsCount > 0);
  const showBatchesSection = canManageBatches && !isService && trackStock;
  const batchesWithoutDateCount = batches.filter(
    (b) => !b.expiryDate && b.quantity > 0,
  ).length;

  return (
    <>
      <div
        className={`fixed inset-0 ${
          lockInitialStockZero ? "z-[55]" : "z-50"
        } bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
      >
        <div className="relative bg-nx-surface w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl lg:max-w-3xl sm:rounded-2xl shadow-2xl border border-nx-border flex flex-col overflow-hidden">
          {/* Header fijo */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-nx-border flex items-center justify-between bg-nx-surface shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <Package size={20} weight="duotone" />
              </div>
              <div className="min-w-0">
                <h2
                  id="product-modal-title"
                  className="text-sm sm:text-base font-bold text-nx-ink truncate"
                >
                  {isReadOnly
                    ? "Detalle de producto"
                    : product
                      ? isCombo
                        ? "Editar combo"
                        : isService
                          ? "Editar servicio"
                          : "Editar producto"
                      : isCombo
                        ? "Nuevo combo"
                        : isService
                          ? "Nuevo servicio"
                          : "Nuevo producto"}
                </h2>
                <p className="text-xs text-nx-ink-2 truncate">
                  {isReadOnly
                    ? "Vista de solo lectura según tu rol"
                    : isPharmacy
                      ? "Ficha farmacéutica y control FEFO"
                      : "Completá la información del catálogo"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestClose}
              className="w-11 h-11 flex items-center justify-center rounded-xl text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors shrink-0"
              aria-label="Cerrar formulario"
            >
              <X size={20} weight="bold" />
            </button>
          </div>

          {/* Guardia de cambios sin guardar inline */}
          {showDiscardConfirm && (
            <div className="px-4 sm:px-6 py-3 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200 shrink-0">
              <span className="font-semibold">
                Tenés cambios sin guardar. ¿Querés descartarlos y cerrar?
              </span>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/60"
                >
                  Seguir editando
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          {/* Confirmación al pasar a insumo con principio activo o receta (373c) */}
          {showSupplySwitchConfirm && (
            <div className="px-4 sm:px-6 py-3 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200 shrink-0">
              <span className="font-semibold">
                Al pasarlo a insumo se quita el principio activo y la receta.
                ¿Seguís?
              </span>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowSupplySwitchConfirm(false)}
                  className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void executeSave(true)}
                  disabled={isSubmitting}
                  className="min-h-[36px] px-3 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50"
                >
                  Sí, guardar como insumo
                </button>
              </div>
            </div>
          )}

          {/* Confirmación al guardar combo o servicio por debajo del costo (380c) */}
          {showBelowCostConfirm && (
            <div className="px-4 sm:px-6 py-3 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200 shrink-0">
              <span className="font-semibold">
                {isCombo
                  ? "El precio del combo es menor que lo que te cuestan los productos. ¿Seguro que querés guardarlo así?"
                  : "El precio al cliente es menor que lo que te cuestan los insumos. ¿Seguro que querés guardarlo así?"}
              </span>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowBelowCostConfirm(false)}
                  className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void executeSave(true, true)}
                  disabled={isSubmitting}
                  className="min-h-[36px] px-3 rounded-lg bg-purple-600 text-white font-semibold hover:bg-purple-700 disabled:opacity-50"
                >
                  Sí, guardar igual
                </button>
              </div>
            </div>
          )}

          {/* Body con scroll + Footer fijo */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 flex flex-col min-h-0"
          >
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {isReadOnly && (
                <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 rounded-xl flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <Info
                    size={18}
                    className="shrink-0 text-blue-700 dark:text-blue-300 mt-0.5"
                  />
                  <span>
                    Solo un Encargado o Administrador puede crear o modificar
                    productos y lotes.
                  </span>
                </div>
              )}

              {isSharedCatalogContext && (
                <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 rounded-xl flex items-start gap-2.5 text-xs text-sky-950 dark:text-sky-200">
                  <Info
                    size={18}
                    className="shrink-0 text-sky-700 dark:text-sky-300 mt-0.5"
                  />
                  <span>
                    Los cambios en nombre, categoría, código y formas de venta
                    se aplican en todas las sucursales del grupo. La existencia
                    y el costo son solo de esta sucursal.
                  </span>
                </div>
              )}

              {hasComponents && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <Info
                    size={18}
                    className="shrink-0 text-amber-700 dark:text-amber-300 mt-0.5"
                  />
                  <div>
                    <p className="font-semibold">
                      Este servicio/producto incluye receta de insumos.
                    </p>
                    <p className="text-amber-800 dark:text-amber-200 mt-0.5">
                      Los componentes de receta se gestionan desde NEXOL POS de
                      escritorio.
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div
                  ref={errorBannerRef}
                  className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2 text-xs text-red-800 dark:text-red-200"
                >
                  <WarningCircle
                    size={18}
                    className="shrink-0 text-red-600 dark:text-red-300 mt-0.5"
                  />
                  <span>{error}</span>
                </div>
              )}

              {/* SECCIÓN 1: DATOS BÁSICOS */}
              <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection("basic")}
                  className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between text-left border-b border-nx-border"
                >
                  <span className="text-xs font-bold text-nx-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Package
                      size={15}
                      className="text-purple-700 dark:text-purple-300"
                    />
                    <span>Datos básicos</span>
                  </span>
                  {openSections.basic ? (
                    <CaretUp size={16} className="text-nx-ink-2" />
                  ) : (
                    <CaretDown size={16} className="text-nx-ink-2" />
                  )}
                </button>

                {openSections.basic && (
                  <div className="p-4 space-y-3.5">
                    {/* Foto del producto (Ticket 294) */}
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink mb-1.5">
                        Foto del producto
                      </label>
                      <div className="flex items-center gap-3">
                        {imageUrl ? (
                          <div className="relative group shrink-0">
                            <img
                              src={imageUrl}
                              alt="Foto del producto"
                              className="w-20 h-20 rounded-2xl object-cover border border-nx-border-strong shadow-2xs bg-nx-surface-2"
                            />
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => setImageUrl("")}
                                className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xs hover:bg-red-700 transition-colors"
                                title="Quitar foto"
                              >
                                <X size={14} weight="bold" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="w-20 h-20 rounded-2xl bg-nx-surface-2 border-2 border-dashed border-nx-border-strong flex flex-col items-center justify-center text-nx-ink-3 shrink-0">
                            <Camera size={26} />
                            <span className="text-xs font-medium mt-0.5">
                              Sin foto
                            </span>
                          </div>
                        )}

                        {!isReadOnly && (
                          <div className="space-y-1">
                            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer transition-colors shadow-2xs">
                              <Camera
                                size={16}
                                className="text-purple-700 dark:text-purple-300"
                              />
                              <span>
                                {imageUrl ? "Cambiar foto" : "Subir foto"}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                disabled={isUploadingImage}
                                onChange={handleImageFileSelect}
                              />
                            </label>
                            <p className="text-xs text-nx-ink-3">
                              JPG, PNG o WebP. Se optimiza en el navegador antes
                              de subir.
                            </p>
                            {isUploadingImage && (
                              <p className="text-xs text-purple-700 dark:text-purple-300 font-semibold animate-pulse">
                                Optimizando y subiendo foto...
                              </p>
                            )}
                            {imageError && (
                              <p className="text-xs text-red-600 dark:text-red-300 font-medium">
                                {imageError}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Tipo Producto | Servicio | Combo (380c) */}
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink mb-1.5">
                        Tipo en catálogo
                      </label>
                      <div
                        className="grid grid-cols-3 rounded-xl border border-nx-border-strong p-1 bg-nx-surface-2 gap-1"
                        role="group"
                        aria-label="Tipo en catálogo"
                      >
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => {
                            setItemType("PRODUCT");
                            setTrackStock(!isRestaurant);
                            setShowBelowCostConfirm(false);
                          }}
                          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                            !isService
                              ? "bg-nx-surface text-purple-700 dark:text-purple-300 shadow-2xs border border-purple-200 dark:border-purple-800/60"
                              : "text-nx-ink-2 hover:bg-nx-surface-2"
                          }`}
                        >
                          Producto
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => {
                            setItemType("SERVICE");
                            setServiceKind("SERVICE");
                            setTrackStock(false);
                            setShowBelowCostConfirm(false);
                            setFieldErrors((p) => ({
                              ...p,
                              price: "",
                              recipeComponents: "",
                            }));
                          }}
                          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                            isPureService
                              ? "bg-nx-surface text-purple-700 dark:text-purple-300 shadow-2xs border border-purple-200 dark:border-purple-800/60"
                              : "text-nx-ink-2 hover:bg-nx-surface-2"
                          }`}
                        >
                          Servicio
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => {
                            setItemType("SERVICE");
                            setServiceKind("COMBO");
                            setTrackStock(false);
                            setShowBelowCostConfirm(false);
                            setFieldErrors((p) => ({
                              ...p,
                              laborPrice: "",
                            }));
                          }}
                          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                            isCombo
                              ? "bg-nx-surface text-purple-700 dark:text-purple-300 shadow-2xs border border-purple-200 dark:border-purple-800/60"
                              : "text-nx-ink-2 hover:bg-nx-surface-2"
                          }`}
                        >
                          Combo
                        </button>
                      </div>
                      {isPureService && (
                        <p className="mt-1.5 text-xs text-nx-ink-2">
                          Mano de obra. Puede gastar productos del inventario.
                        </p>
                      )}
                      {isCombo && (
                        <p className="mt-1.5 text-xs text-nx-ink-2">
                          Varios productos vendidos juntos a un precio.
                        </p>
                      )}
                    </div>

                    {/* Nombre */}
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink mb-1">
                        Nombre{" "}
                        <span className="text-red-600 dark:text-red-300">
                          *
                        </span>
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (fieldErrors.name)
                            setFieldErrors((p) => ({ ...p, name: "" }));
                        }}
                        placeholder={
                          isService
                            ? placeholders.serviceName
                            : placeholders.productName
                        }
                        className={`w-full h-11 px-3 rounded-xl border text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                          fieldErrors.name
                            ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                            : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                        }`}
                      />
                      {fieldErrors.name && (
                        <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                          {fieldErrors.name}
                        </p>
                      )}
                      {exactNameMatch && (
                        <div
                          data-testid="product-modal-exact-name-warning"
                          className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold">
                              Ya existe un producto con este nombre exacto
                            </p>
                            <p className="text-amber-900/90 dark:text-amber-200/90 break-words">
                              {exactNameMatch.name}
                              {exactNameMatch.sku ? ` · SKU: ${exactNameMatch.sku}` : ""}
                            </p>
                          </div>
                          {onSelectExistingProduct && (
                            <button
                              type="button"
                              data-testid="product-modal-load-existing-btn"
                              onClick={() => onSelectExistingProduct(exactNameMatch)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                            >
                              Cargar este producto
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Descripción */}
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink mb-1">
                        Descripción (opcional)
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={
                          isRestaurant
                            ? "Ingredientes, acompañamientos o notas del platillo…"
                            : "Detalles del producto"
                        }
                        className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2 resize-none"
                      />
                    </div>

                    {/* Categoría + Proveedor */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-nx-ink">
                            Categoría{" "}
                            <span className="text-red-600 dark:text-red-300">
                              *
                            </span>
                          </label>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => setIsCategoriesModalOpen(true)}
                              className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <Plus size={12} weight="bold" />
                              <span>Nueva</span>
                            </button>
                          )}
                        </div>
                        <select
                          disabled={isReadOnly}
                          value={categoryId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setCategoryId(nextId);
                            if (fieldErrors.categoryId) {
                              setFieldErrors((p) => ({ ...p, categoryId: "" }));
                            }
                            if (
                              !product &&
                              isPharmacy &&
                              !pharmacyTypeTouchedRef.current
                            ) {
                              const selectedCat = localCategories.find(
                                (c) => c.id === nextId,
                              );
                              if (selectedCat) {
                                setPharmacyItemType(
                                  selectedCat.isMedicineCategory === false
                                    ? "SUPPLY"
                                    : "MEDICINE",
                                );
                              }
                            }
                          }}
                          className={`w-full h-11 px-3 rounded-xl border text-xs text-nx-ink bg-nx-surface focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                            fieldErrors.categoryId
                              ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                              : "border-nx-border-strong focus:border-purple-600"
                          }`}
                        >
                          <option value="">Seleccioná categoría...</option>
                          {localCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        {fieldErrors.categoryId && (
                          <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                            {fieldErrors.categoryId}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <label className="block text-xs font-semibold text-nx-ink">
                            Proveedor{" "}
                            {isPharmacy && !isService && (
                              <span className="text-red-600 dark:text-red-300">
                                *
                              </span>
                            )}
                          </label>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => setIsSupplierModalOpen(true)}
                              className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
                            >
                              <Plus size={12} weight="bold" />
                              <span>Nuevo proveedor</span>
                            </button>
                          )}
                        </div>
                        <select
                          disabled={isReadOnly}
                          value={supplierId}
                          onChange={(e) => {
                            setSupplierId(e.target.value);
                            if (fieldErrors.supplierId) {
                              setFieldErrors((p) => ({ ...p, supplierId: "" }));
                            }
                          }}
                          className={`w-full h-11 px-3 rounded-xl border text-xs text-nx-ink bg-nx-surface focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                            fieldErrors.supplierId
                              ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                              : "border-nx-border-strong focus:border-purple-600"
                          }`}
                        >
                          <option value="">Sin proveedor asignado</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        {fieldErrors.supplierId && (
                          <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                            {fieldErrors.supplierId}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Código de barras (opcional; el SKU es interno y se genera automáticamente) */}
                    {!isService && !variantsDraft.enabled && (
                      <div>
                        <label className="block text-xs font-semibold text-nx-ink mb-1">
                          Código de barras{" "}
                          <span className="font-normal text-nx-ink-3">
                            Opcional
                          </span>
                        </label>
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <input
                            ref={barcodeInputRef}
                            type="text"
                            disabled={isReadOnly}
                            value={barcode}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.preventDefault();
                            }}
                            onChange={(e) => {
                              setBarcode(e.target.value);
                              if (barcodeDuplicateWarning) setBarcodeDuplicateWarning(null);
                            }}
                            placeholder="Escaneá o escribí el código..."
                            className="flex-1 min-w-[160px] h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2"
                          />
                          {!isReadOnly && (
                            <div className="flex items-center gap-2 shrink-0">
                              <BarcodeScanButton
                                title="Escanear código de barras"
                                testId="product-barcode-scan-btn"
                                onDetected={handleScanProductBarcode}
                                onManualEntry={() => barcodeInputRef.current?.focus()}
                              />
                              <button
                                type="button"
                                disabled={isGeneratingBarcode}
                                onClick={async () => {
                                  if (
                                    barcode.trim() &&
                                    !window.confirm(
                                      "Este producto ya tiene un código de barras. ¿Querés reemplazarlo por uno nuevo?",
                                    )
                                  ) {
                                    return;
                                  }
                                  setIsGeneratingBarcode(true);
                                  try {
                                    const res = await generateNextPosBarcode();
                                    setBarcode(res.barcode);
                                    setBarcodeDuplicateWarning(null);
                                    toast.success(
                                      `Código ${res.barcode} generado.`,
                                    );
                                  } catch (err: any) {
                                    toast.error(
                                      err?.response?.data?.message ||
                                        err?.message ||
                                        "No se pudo generar el código de barras.",
                                    );
                                  } finally {
                                    setIsGeneratingBarcode(false);
                                  }
                                }}
                                className="h-11 px-3 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-purple-800 dark:text-purple-200 text-xs font-semibold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                {isGeneratingBarcode ? (
                                  <CircleNotch
                                    size={15}
                                    className="animate-spin"
                                  />
                                ) : (
                                  <Barcode size={16} weight="bold" />
                                )}
                                <span>Generar código</span>
                              </button>
                            </div>
                          )}
                        </div>
                        {barcodeDuplicateWarning && (
                          <div
                            role="alert"
                            data-testid="product-barcode-duplicate-warning"
                            className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200 font-medium"
                          >
                            <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                            <span>{barcodeDuplicateWarning}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Campos del rubro y personalizados (Ticket 294 / 301b: datos comunes) */}
                    <div className="pt-3 border-t border-nx-border space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-nx-ink-2">
                          {variantsDraft.enabled
                            ? "Datos comunes del producto (no varían por opción)"
                            : isPharmacy
                              ? "Datos farmacéuticos y atributos del catálogo"
                              : "Atributos del producto"}
                        </p>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => setIsCreateFieldOpen(true)}
                            className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer"
                          >
                            <Plus size={12} weight="bold" />
                            <span>Agregar atributo</span>
                          </button>
                        )}
                      </div>
                      {isPharmacy && !isService && (
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink mb-1.5">
                            Tipo de artículo
                          </label>
                          <div className="grid grid-cols-2 rounded-xl border border-nx-border-strong p-1 bg-nx-surface-2 gap-1">
                            <button
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => {
                                pharmacyTypeTouchedRef.current = true;
                                setPharmacyItemType("MEDICINE");
                                setShowSupplySwitchConfirm(false);
                              }}
                              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                                pharmacyItemType === "MEDICINE"
                                  ? "bg-nx-surface text-purple-700 dark:text-purple-300 shadow-2xs border border-purple-200 dark:border-purple-800/60"
                                  : "text-nx-ink-2 hover:bg-nx-surface-2"
                              }`}
                            >
                              Medicamento
                            </button>
                            <button
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => {
                                pharmacyTypeTouchedRef.current = true;
                                setPharmacyItemType("SUPPLY");
                                setShowSupplySwitchConfirm(false);
                                setFieldErrors((prev) => {
                                  const next = { ...prev };
                                  for (const key of Object.keys(next)) {
                                    if (
                                      (
                                        PHARMACY_CLINICAL_FIELD_KEYS as readonly string[]
                                      ).includes(key.toLowerCase())
                                    ) {
                                      delete next[key];
                                    }
                                  }
                                  return next;
                                });
                              }}
                              className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                                pharmacyItemType === "SUPPLY"
                                  ? "bg-nx-surface text-purple-700 dark:text-purple-300 shadow-2xs border border-purple-200 dark:border-purple-800/60"
                                  : "text-nx-ink-2 hover:bg-nx-surface-2"
                              }`}
                            >
                              Insumo o artículo
                            </button>
                          </div>
                          {pharmacyItemType === "SUPPLY" && (
                            <p className="mt-1.5 text-xs text-nx-ink-3">
                              Los insumos y artículos no requieren principio
                              activo ni receta.
                            </p>
                          )}
                        </div>
                      )}
                      {activeCommonFields.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeCommonFields
                            .filter((field) => {
                              if (
                                isPharmacy &&
                                !isService &&
                                pharmacyItemType === "SUPPLY" &&
                                (
                                  PHARMACY_SUPPLY_HIDDEN_FIELD_KEYS as readonly string[]
                                ).includes(field.key.toLowerCase())
                              ) {
                                return false;
                              }
                              return true;
                            })
                            .map((field) => {
                              const lowerKey = field.key.toLowerCase();
                              const isPharmacySupply =
                                isPharmacy &&
                                !isService &&
                                pharmacyItemType === "SUPPLY";
                              const isClinicalKey = (
                                PHARMACY_CLINICAL_FIELD_KEYS as readonly string[]
                              ).includes(lowerKey);
                              const isRequiredByIndustry =
                                isPharmacy &&
                                !isService &&
                                !isPharmacySupply &&
                                [
                                  "laboratorio",
                                  "presentacion",
                                  "principio_activo",
                                ].includes(lowerKey);
                              const isReq =
                                isPharmacySupply && isClinicalKey
                                  ? false
                                  : Boolean(
                                      field.required || isRequiredByIndustry,
                                    );
                              const displayLabel =
                                isPharmacySupply && lowerKey === "laboratorio"
                                  ? "Marca o fabricante"
                                  : field.label;
                              const valStr = normalizeDynamicAttributeValue(
                                attributes[field.key],
                              );
                              const errMsg = fieldErrors[field.key];

                              if (field.dataType === "LIST") {
                                return (
                                  <div key={field.id} className="sm:col-span-1">
                                    <label className="block text-xs font-semibold text-nx-ink mb-1">
                                      {displayLabel}{" "}
                                      {isReq && (
                                        <span className="text-red-600 dark:text-red-300">
                                          *
                                        </span>
                                      )}
                                    </label>
                                    <ListFieldSelect
                                      field={
                                        displayLabel !== field.label
                                          ? { ...field, label: displayLabel }
                                          : field
                                      }
                                      value={valStr}
                                      disabled={isReadOnly}
                                      hasError={Boolean(errMsg)}
                                      businessId={business?.id}
                                      onChange={(label, optionId) =>
                                        handleAttributeChange(
                                          field.key,
                                          label,
                                          optionId,
                                        )
                                      }
                                    />
                                    {errMsg && (
                                      <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                        {errMsg}
                                      </p>
                                    )}
                                  </div>
                                );
                              }

                              if (field.dataType === "BOOLEAN") {
                                const checked = Boolean(attributes[field.key]);
                                return (
                                  <div
                                    key={field.id}
                                    className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50"
                                  >
                                    <span className="text-xs font-semibold text-nx-ink">
                                      {displayLabel}
                                    </span>
                                    <input
                                      type="checkbox"
                                      disabled={isReadOnly}
                                      checked={checked}
                                      onChange={(e) =>
                                        handleAttributeChange(
                                          field.key,
                                          e.target.checked,
                                        )
                                      }
                                      className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong"
                                    />
                                  </div>
                                );
                              }

                              return (
                                <div key={field.id}>
                                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                                    {displayLabel}{" "}
                                    {isReq && (
                                      <span className="text-red-600 dark:text-red-300">
                                        *
                                      </span>
                                    )}
                                  </label>
                                  <input
                                    type={
                                      field.dataType === "NUMBER"
                                        ? "number"
                                        : field.dataType === "DATE"
                                          ? "date"
                                          : "text"
                                    }
                                    step={
                                      field.dataType === "NUMBER"
                                        ? "any"
                                        : undefined
                                    }
                                    disabled={isReadOnly}
                                    value={valStr}
                                    onChange={(e) =>
                                      handleAttributeChange(
                                        field.key,
                                        field.dataType === "NUMBER" &&
                                          e.target.value !== ""
                                          ? Number(e.target.value)
                                          : e.target.value,
                                      )
                                    }
                                    className={`w-full h-11 px-3 rounded-xl border text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                                      errMsg
                                        ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                                        : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                                    }`}
                                  />
                                  {errMsg && (
                                    <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                      {errMsg}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* MEDIDA DE VENTA Y CONTEO (dinámica por rubro, paridad Desktop, solo PRODUCTO) */}
              {!isService && (
                <section className="rounded-2xl border border-nx-border-strong bg-nx-surface p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-nx-ink">
                      ¿En qué medida lo vendés y contás?{" "}
                      <span className="text-red-600 dark:text-red-300">*</span>
                    </label>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setIsCreateUnitOpen(true)}
                        className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer shrink-0"
                      >
                        <Plus size={12} weight="bold" />
                        <span>Crear unidad</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {saleUnits.baseUnits.map((opt) => {
                      const active =
                        !isCustomMeasure &&
                        (baseUnitName || "").trim().toLowerCase() ===
                          opt.name.trim().toLowerCase();
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => {
                            setIsCustomMeasure(false);
                            setMeasureTouched(true);
                            setUnit(opt.unitOfMeasure || "UND");
                            setBaseUnitName(opt.name);
                          }}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                            active
                              ? "bg-purple-700 text-white border-purple-700 shadow-xs"
                              : "bg-nx-surface text-nx-ink border-nx-border-strong hover:border-purple-300 hover:bg-purple-50/40 dark:hover:bg-purple-950/60"
                          }`}
                        >
                          {opt.name}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => {
                        const matchesKnown = saleUnits.baseUnits.some(
                          (u) =>
                            u.name.trim().toLowerCase() ===
                            (baseUnitName || "").trim().toLowerCase(),
                        );
                        setIsCustomMeasure(true);
                        setMeasureTouched(true);
                        if (matchesKnown) {
                          setBaseUnitName("");
                        }
                      }}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                        isCustomMeasure
                          ? "bg-purple-700 text-white border-purple-700 shadow-xs"
                          : "bg-nx-surface text-nx-ink border-nx-border-strong hover:border-purple-300 hover:bg-purple-50/40 dark:hover:bg-purple-950/60"
                      }`}
                    >
                      Otra
                    </button>
                  </div>

                  {isCustomMeasure && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                          Unidad base
                        </label>
                        <select
                          disabled={isReadOnly}
                          value={unit}
                          onChange={(e) => {
                            setMeasureTouched(true);
                            setUnit(e.target.value);
                          }}
                          className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2"
                        >
                          {allAvailableUnits.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                          Nombre personalizado{" "}
                          <span className="font-normal text-nx-ink-3">
                            Opcional
                          </span>
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={baseUnitName}
                          onChange={(e) => {
                            setMeasureTouched(true);
                            setBaseUnitName(e.target.value);
                          }}
                          placeholder={placeholders.customMeasure}
                          className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2"
                        />
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-nx-ink-2">
                    {measureAllowsDecimals
                      ? `${measureDisplay} · se puede vender con decimales, por ejemplo 2.5 ${measurePlural}`
                      : `${measureDisplay} · se vende en cantidades enteras`}
                  </p>

                  {showMeasureChangeWarning && (
                    <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <WarningCircle
                        size={15}
                        weight="fill"
                        className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                      />
                      <span>
                        Cambiar la medida no convierte automáticamente la
                        existencia ni las formas de venta actuales.
                      </span>
                    </div>
                  )}
                </section>
              )}

              {/* SECCIÓN 2: PRECIOS Y MÁRGENES (solo PRODUCTO) o FLUJO SERVICIO / COMBO (380c) */}
              {!isService ? (
              <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection("pricing")}
                  className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between text-left border-b border-nx-border cursor-pointer"
                >
                  <span className="text-xs font-bold text-nx-ink flex items-center gap-1.5">
                    <CurrencyDollar
                      size={15}
                      className="text-purple-700 dark:text-purple-300"
                    />
                    <span>
                      {isService
                        ? "Precios y márgenes"
                        : `Precio por ${measureSingular}`}
                    </span>
                  </span>
                  {openSections.pricing ? (
                    <CaretUp size={16} className="text-nx-ink-2" />
                  ) : (
                    <CaretDown size={16} className="text-nx-ink-2" />
                  )}
                </button>

                {openSections.pricing && (
                  <div className="p-4 space-y-3.5">
                    {useListPrice && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-nx-ink">
                            Precio de etiqueta / lista{" "}
                            {isPharmacy && !isService && (
                              <span className="text-red-600 dark:text-red-300">
                                *
                              </span>
                            )}
                          </label>
                          {!isReadOnly &&
                            listPrice.trim() !== "" &&
                            !price.trim() && (
                              <button
                                type="button"
                                onClick={() => {
                                  priceEditedManuallyRef.current = true;
                                  setPrice(listPrice);
                                }}
                                className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline"
                              >
                                Usar como precio de venta
                              </button>
                            )}
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={isReadOnly}
                          value={listPrice}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            setListPrice(e.target.value);
                            if (fieldErrors.listPrice) {
                              setFieldErrors((p) => ({ ...p, listPrice: "" }));
                            }
                          }}
                          placeholder="0.00"
                          className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                            fieldErrors.listPrice
                              ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                              : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                          }`}
                        />
                        {fieldErrors.listPrice && (
                          <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                            {fieldErrors.listPrice}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {!isReadOnly && (
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink mb-1">
                            {isService
                              ? "Costo"
                              : `Costo por ${measureSingular}`}{" "}
                            {isPharmacy && !isService && (
                              <span className="text-red-600 dark:text-red-300">
                                *
                              </span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            disabled={isReadOnly}
                            value={cost}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              costEditedManuallyRef.current = true;
                              setCost(e.target.value);
                              if (fieldErrors.cost)
                                setFieldErrors((p) => ({ ...p, cost: "" }));
                            }}
                            placeholder="0.00"
                            className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                              fieldErrors.cost
                                ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                                : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                            }`}
                          />
                          {fieldErrors.cost && (
                            <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                              {fieldErrors.cost}
                            </p>
                          )}
                        </div>
                      )}

                      {!isReadOnly && (
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink mb-1">
                            Margen sobre costo (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="1000"
                            disabled={isReadOnly}
                            value={markupPct}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              setMarkupPct(e.target.value);
                              if (fieldErrors.markupPct) {
                                setFieldErrors((p) => ({
                                  ...p,
                                  markupPct: "",
                                }));
                              }
                            }}
                            placeholder={
                              defaultMarkupPct !== null
                                ? `${defaultMarkupPct}% (negocio)`
                                : "Opcional"
                            }
                            className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                              fieldErrors.markupPct
                                ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                                : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                            }`}
                          />
                          {fieldErrors.markupPct && (
                            <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                              {fieldErrors.markupPct}
                            </p>
                          )}
                        </div>
                      )}

                      <div
                        className={
                          isReadOnly ? "sm:col-span-3" : "sm:col-span-1"
                        }
                      >
                        <label className="block text-xs font-semibold text-nx-ink mb-1">
                          {isService
                            ? "Precio de venta"
                            : `Precio de venta por ${measureSingular}`}{" "}
                          <span className="text-red-600 dark:text-red-300">
                            *
                          </span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={isReadOnly}
                          value={price}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            priceEditedManuallyRef.current = true;
                            setPrice(e.target.value);
                            if (fieldErrors.price)
                              setFieldErrors((p) => ({ ...p, price: "" }));
                          }}
                          placeholder="0.00"
                          className={`w-full h-11 px-3 rounded-xl border text-xs font-mono font-bold text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                            fieldErrors.price
                              ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                              : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                          }`}
                        />
                        {fieldErrors.price && (
                          <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                            {fieldErrors.price}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Casilla de precio propio (solo en catálogo compartido) */}
                    {isSharedCatalogContext && (
                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/40 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={priceOverridden}
                          onChange={(e) => setPriceOverridden(e.target.checked)}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 disabled:opacity-60"
                        />
                        <div className="min-w-0 text-xs">
                          <span className="font-semibold text-nx-ink block">
                            Usar precio propio en esta sucursal
                          </span>
                          <span className="text-nx-ink-2 block mt-0.5">
                            {priceOverridden
                              ? "El precio de esta sucursal es propio y no cambia cuando se edite el producto en otras sucursales."
                              : "Al guardar, este precio se copia a las sucursales que no tengan precio propio."}
                          </span>
                        </div>
                      </label>
                    )}

                    {/* Precio sugerido según margen (redondeo a córdobas enteros / medias córdobas < 5, 393d) */}
                    {!isReadOnly && suggestedPrice !== null && (
                      <div
                        data-testid="product-modal-suggested-price"
                        className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-purple-950 dark:text-purple-200">
                          Sugerido ({effectiveMarkupPct}%):{" "}
                          <strong className="font-mono">
                            {formatCurrency(suggestedPrice, currency)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          data-testid="product-modal-apply-suggested-btn"
                          onClick={() => {
                            priceEditedManuallyRef.current = false;
                            setPrice(formatSuggestedPriceInput(suggestedPrice));
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold transition-colors cursor-pointer"
                        >
                          Usar sugerido
                        </button>
                      </div>
                    )}

                    {/* Ganancia en vivo */}
                    {!isReadOnly && profitSummary && (
                      <p
                        className={`text-xs font-semibold ${
                          !profitSummary.hasCost
                            ? "text-nx-ink-2"
                            : profitSummary.isPositive
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-red-700 dark:text-red-300"
                        }`}
                      >
                        {profitSummary.text}
                      </p>
                    )}

                    {/* Aplica IVA */}
                    <label className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer">
                      <div className="pr-3">
                        <span className="text-xs font-semibold text-nx-ink block">
                          Aplica impuesto (IVA)
                        </span>
                        <span className="text-xs text-nx-ink-2">
                          {taxEnabled
                            ? `Tasa configurada del negocio: ${taxRate}%`
                            : "El IVA global del negocio está desactivado actualmente."}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        disabled={isReadOnly}
                        checked={taxable}
                        onChange={(e) => setTaxable(e.target.checked)}
                        className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                      />
                    </label>

                    {/* Venta por mayor (solo si política del negocio la habilita y no es servicio/restaurante/taller) */}
                    {isWholesaleActive && !isService && (
                      <div className="p-3.5 rounded-xl border border-purple-200/80 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/40 space-y-3">
                        <label className="flex items-center justify-between cursor-pointer">
                          <div className="pr-3">
                            <span className="text-xs font-semibold text-nx-ink block">
                              Precio por mayor
                            </span>
                            <span className="text-xs text-nx-ink-2">
                              Se aplica automáticamente al superar la cantidad
                              mínima.
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={wholesaleEnabledLocal}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setWholesaleEnabledLocal(checked);
                              if (!checked) {
                                setWholesalePrice("");
                                setWholesaleMinQty("");
                              }
                            }}
                            className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                          />
                        </label>

                        {wholesaleEnabledLocal && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div>
                              <label className="block text-xs font-semibold text-nx-ink mb-1">
                                Precio por mayor *
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                disabled={isReadOnly}
                                value={wholesalePrice}
                                onChange={(e) =>
                                  setWholesalePrice(e.target.value)
                                }
                                placeholder="Menor al precio normal"
                                className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                                  fieldErrors.wholesalePrice
                                    ? "border-red-500"
                                    : "border-nx-border-strong focus:border-purple-600"
                                }`}
                              />
                              {fieldErrors.wholesalePrice && (
                                <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                  {fieldErrors.wholesalePrice}
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-nx-ink mb-1">
                                A partir de cuántas {measurePlural} (mín. 2) *
                              </label>
                              <input
                                type="number"
                                step={measureAllowsDecimals ? "0.001" : "1"}
                                min="2"
                                disabled={isReadOnly}
                                value={wholesaleMinQty}
                                onChange={(e) =>
                                  setWholesaleMinQty(e.target.value)
                                }
                                placeholder={placeholders.wholesaleMinQty}
                                className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                                  fieldErrors.wholesaleMinQty
                                    ? "border-red-500"
                                    : "border-nx-border-strong focus:border-purple-600"
                                }`}
                              />
                              {fieldErrors.wholesaleMinQty && (
                                <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                  {fieldErrors.wholesaleMinQty}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Descuentos del producto (catálogo y punto de venta) */}
                    <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/40 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                          Descuentos del producto
                        </span>
                      </div>

                      <label className="flex items-center justify-between p-2.5 rounded-xl border border-nx-border-strong bg-nx-surface cursor-pointer">
                        <div className="pr-3">
                          <span className="text-xs font-semibold text-nx-ink block">
                            Permitir descuento manual en caja
                          </span>
                          <span className="text-xs text-nx-ink-2">
                            Si lo desactivás, no recibirá descuento por producto
                            ni descuento general de la venta.
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={allowDiscount}
                          onChange={(e) => setAllowDiscount(e.target.checked)}
                          className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                        />
                      </label>

                      {!(
                        useListPrice &&
                        listPrice.trim() !== "" &&
                        Number(listPrice.replace(",", ".")) >
                          (numericPrice ?? 0)
                      ) && (
                        <div className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 space-y-2.5">
                          <label className="flex items-center justify-between cursor-pointer">
                            <div className="pr-3">
                              <span className="text-xs font-semibold text-nx-ink block">
                                Descuento promocional fijo en catálogo (%)
                              </span>
                              <span className="text-xs text-nx-ink-2">
                                Aplica automáticamente en punto de venta. No se
                                acumula con descuentos manuales en caja.
                              </span>
                            </div>
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={promoEnabled}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setPromoEnabled(checked);
                                if (!checked) {
                                  setPromoDiscountPct("");
                                  if (fieldErrors.promoDiscountPct) {
                                    setFieldErrors((p) => ({
                                      ...p,
                                      promoDiscountPct: "",
                                    }));
                                  }
                                }
                              }}
                              className="w-5 h-5 text-emerald-600 dark:text-emerald-300 rounded border-nx-border-strong shrink-0"
                            />
                          </label>

                          {promoEnabled && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-center">
                              <div>
                                <label className="block text-xs font-semibold text-nx-ink mb-1">
                                  Porcentaje de descuento (%) *
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  max="99.99"
                                  disabled={isReadOnly}
                                  value={promoDiscountPct}
                                  onChange={(e) => {
                                    setPromoDiscountPct(e.target.value);
                                    if (fieldErrors.promoDiscountPct) {
                                      setFieldErrors((p) => ({
                                        ...p,
                                        promoDiscountPct: "",
                                      }));
                                    }
                                  }}
                                  placeholder="Ej. 10"
                                  className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                                    fieldErrors.promoDiscountPct
                                      ? "border-red-500"
                                      : "border-nx-border-strong focus:border-emerald-600"
                                  }`}
                                />
                                {fieldErrors.promoDiscountPct && (
                                  <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                    {fieldErrors.promoDiscountPct}
                                  </p>
                                )}
                              </div>

                              {numericPrice !== null &&
                                numericPrice > 0 &&
                                Number(promoDiscountPct.replace(",", ".")) >
                                  0 &&
                                Number(promoDiscountPct.replace(",", ".")) <
                                  100 && (
                                  <div className="p-2.5 rounded-xl bg-nx-surface border border-emerald-200 dark:border-emerald-800/60 text-xs">
                                    <span className="text-nx-ink-2 block">
                                      Precio final en caja:
                                    </span>
                                    <div className="flex items-baseline gap-2 mt-0.5">
                                      <span className="text-sm font-black text-emerald-800 dark:text-emerald-200 font-mono">
                                        {formatCurrency(
                                          Math.round(
                                            numericPrice *
                                              (1 -
                                                Number(
                                                  promoDiscountPct.replace(
                                                    ",",
                                                    ".",
                                                  ),
                                                ) /
                                                  100) *
                                              100,
                                          ) / 100,
                                          currency,
                                        )}
                                      </span>
                                      <span className="text-xs text-nx-ink-3 line-through font-mono">
                                        {formatCurrency(numericPrice, currency)}
                                      </span>
                                    </div>
                                  </div>
                                )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
              ) : (
                <ServiceComboSection
                  serviceKind={serviceKind}
                  currency={currency}
                  isReadOnly={isReadOnly}
                  laborPrice={laborPrice}
                  onChangeLaborPrice={(val) => {
                    setLaborPrice(val);
                    setShowBelowCostConfirm(false);
                    if (fieldErrors.laborPrice) {
                      setFieldErrors((p) => ({ ...p, laborPrice: "" }));
                    }
                  }}
                  componentsPricing={componentsPricing}
                  onChangeComponentsPricing={(mode) => {
                    setComponentsPricing(mode);
                    setShowBelowCostConfirm(false);
                  }}
                  comboPricingMode={comboPricingMode}
                  onChangeComboPricingMode={(mode) => {
                    setComboPricingMode(mode);
                    setShowBelowCostConfirm(false);
                    if (fieldErrors.price) {
                      setFieldErrors((p) => ({ ...p, price: "" }));
                    }
                  }}
                  price={price}
                  onChangePrice={(val) => {
                    setPrice(val);
                    setShowBelowCostConfirm(false);
                    if (fieldErrors.price) {
                      setFieldErrors((p) => ({ ...p, price: "" }));
                    }
                  }}
                  isSharedCatalogContext={isSharedCatalogContext}
                  priceOverridden={priceOverridden}
                  onChangePriceOverridden={setPriceOverridden}
                  components={recipeComponents}
                  stockedCandidates={stockedCandidates}
                  catalogCandidates={catalogCandidates}
                  selectedCandidateId={selectedCandidateId}
                  onChangeSelectedCandidateId={(id) => {
                    setSelectedCandidateId(id);
                    setComponentError(null);
                  }}
                  candidateQty={candidateQty}
                  onChangeCandidateQty={(val) => {
                    setCandidateQty(val);
                    setComponentError(null);
                  }}
                  onAddComponent={handleAddComponent}
                  onRemoveComponent={(prodId) => {
                    handleRemoveComponent(prodId);
                    setShowBelowCostConfirm(false);
                  }}
                  onUpdateComponentQty={(prodId, val) => {
                    handleUpdateComponentQty(prodId, val);
                    setShowBelowCostConfirm(false);
                  }}
                  componentError={componentError}
                  taxEnabled={taxEnabled}
                  taxRate={taxRate}
                  taxable={taxable}
                  onChangeTaxable={setTaxable}
                  allowDiscount={allowDiscount}
                  onChangeAllowDiscount={setAllowDiscount}
                  promoEnabled={promoEnabled}
                  onChangePromoEnabled={(checked) => {
                    setPromoEnabled(checked);
                    if (!checked) {
                      setPromoDiscountPct("");
                      if (fieldErrors.promoDiscountPct) {
                        setFieldErrors((p) => ({ ...p, promoDiscountPct: "" }));
                      }
                    }
                  }}
                  promoDiscountPct={promoDiscountPct}
                  onChangePromoDiscountPct={(val) => {
                    setPromoDiscountPct(val);
                    if (fieldErrors.promoDiscountPct) {
                      setFieldErrors((p) => ({ ...p, promoDiscountPct: "" }));
                    }
                  }}
                  showLegacyWholesale={Boolean(
                    isWholesaleActive && hasExistingWholesaleOnService,
                  )}
                  wholesaleEnabledLocal={wholesaleEnabledLocal}
                  onChangeWholesaleEnabled={(checked) => {
                    setWholesaleEnabledLocal(checked);
                    if (!checked) {
                      setWholesalePrice("");
                      setWholesaleMinQty("");
                    }
                  }}
                  wholesalePrice={wholesalePrice}
                  onChangeWholesalePrice={setWholesalePrice}
                  wholesaleMinQty={wholesaleMinQty}
                  onChangeWholesaleMinQty={setWholesaleMinQty}
                  summary={serviceComboSummary}
                  fieldErrors={fieldErrors}
                />
              )}

              {/* SECCIÓN 3: FORMAS DE VENTA (inline, antes de Inventario, paridad Desktop) */}
              {!isService &&
                (variantsDraft.enabled ? (
                  <div className="p-4 rounded-2xl border border-nx-border-strong bg-nx-surface-2/70 text-xs text-nx-ink-2 flex items-center gap-2.5">
                    <Stack size={16} className="text-nx-ink-3 shrink-0" />
                    <span>
                      <strong className="text-nx-ink">Formas de venta:</strong>{" "}
                      no podés usar formas de venta y variantes al mismo tiempo.
                      Desactivá las variantes para configurar formas de venta.
                    </span>
                  </div>
                ) : (
                  <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleSection("presentations")}
                      className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between gap-2 text-left border-b border-nx-border cursor-pointer"
                    >
                      <span className="text-xs font-bold text-nx-ink flex items-center gap-1.5 min-w-0">
                        <Stack
                          size={15}
                          className="text-purple-700 dark:text-purple-300 shrink-0"
                        />
                        <span className="truncate">
                          {dynamicPresentationTitle}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0 max-w-[260px]">
                        <span
                          className={`text-xs truncate ${
                            namedSaleFormRows.length > 0
                              ? "px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 font-semibold"
                              : "font-normal text-nx-ink-3"
                          }`}
                        >
                          {closedFormsSummary}
                        </span>
                        {openSections.presentations ? (
                          <CaretUp
                            size={16}
                            className="text-nx-ink-2 shrink-0"
                          />
                        ) : (
                          <CaretDown
                            size={16}
                            className="text-nx-ink-2 shrink-0"
                          />
                        )}
                      </div>
                    </button>

                    {openSections.presentations && (
                      <div className="p-4">
                        <ProductPresentationsSection
                          rows={saleFormRows}
                          onChange={(nextRows) => {
                            setSaleFormRows(nextRows);
                            if (saleFormsError) setSaleFormsError(null);
                          }}
                          productId={product?.id || createdProductId}
                          unit={unit}
                          baseUnitName={baseUnitName}
                          measureDisplayOverride={measureDisplay}
                          baseUnits={saleUnits.baseUnits}
                          formSuggestions={saleUnits.formSuggestions}
                          basePrice={Number(price.replace(",", ".")) || 0}
                          baseCost={
                            typeof parsedCostValue === "number"
                              ? parsedCostValue
                              : null
                          }
                          baseBarcode={barcode}
                          currency={currency}
                          isReadOnly={isReadOnly}
                          isLoading={isLoadingSaleForms}
                          isSharedCatalog={isSharedCatalogContext}
                          businessId={business?.id}
                          error={saleFormsError}
                        />
                      </div>
                    )}
                  </section>
                ))}

              {/* SECCIÓN 4: VARIANTES (después de Formas de venta y antes de Inventario) */}
              {!isService &&
                (activePresentationsCount > 0 ? (
                  <div className="p-3.5 rounded-2xl border border-nx-border-strong bg-nx-surface-2/70 text-xs text-nx-ink-2">
                    <span className="font-semibold text-nx-ink block">
                      Variantes no disponibles
                    </span>
                    <span>
                      No podés activar variantes en un producto que tiene formas
                      de venta. Eliminá o quitá las formas de venta si querés
                      usar variantes.
                    </span>
                  </div>
                ) : isLoadingVariants ? (
                  <div className="p-4 rounded-2xl border border-nx-border-strong bg-nx-surface-2 text-xs text-nx-ink-2 animate-pulse">
                    Cargando variantes del producto...
                  </div>
                ) : (
                  <div className="space-y-3">
                    <VariantsOptionsSection
                      state={variantsDraft}
                      onChange={setVariantsDraft}
                      fields={productFields}
                      isEditingExistingParent={isEditingExistingParent}
                      canToggleVariants={canToggleVariants}
                      parentPriceNum={Number(price.replace(",", ".")) || 0}
                      currency={currency}
                      onRequestCreateField={() => setIsCreateFieldOpen(true)}
                      commonAttributes={attributes}
                    />
                    {variantsDraft.enabled && (
                      <div className="rounded-2xl border border-nx-border-strong bg-nx-surface p-4">
                        <VariantsTableSection
                          state={variantsDraft}
                          onChange={setVariantsDraft}
                          isEditingExistingParent={isEditingExistingParent}
                          parentPriceNum={Number(price.replace(",", ".")) || 0}
                          parentCostNum={
                            typeof parsedCostValue === "number"
                              ? parsedCostValue
                              : null
                          }
                          currency={currency}
                          canManageCost={!isReadOnly}
                          isReadOnly={isReadOnly}
                          unit={unit}
                        />
                      </div>
                    )}
                  </div>
                ))}

              {/* SECCIÓN 5: INVENTARIO (después de Formas de venta y Variantes, dinámico por medida) */}
              {!isService && (
                <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection("inventory")}
                    className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between text-left border-b border-nx-border cursor-pointer"
                  >
                    <span className="text-xs font-bold text-nx-ink flex items-center gap-1.5">
                      <Stack
                        size={15}
                        className="text-purple-700 dark:text-purple-300"
                      />
                      <span>Inventario</span>
                    </span>
                    {openSections.inventory ? (
                      <CaretUp size={16} className="text-nx-ink-2" />
                    ) : (
                      <CaretDown size={16} className="text-nx-ink-2" />
                    )}
                  </button>

                  {openSections.inventory && (
                    <div className="p-4 space-y-3.5">
                      <label className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer">
                        <div className="pr-3">
                          <span className="text-xs font-semibold text-nx-ink block">
                            Controlar existencia
                          </span>
                          <span className="text-xs text-nx-ink-2">
                            Descuenta automáticamente al vender y alerta por
                            stock bajo.
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={trackStock}
                          onChange={(e) => setTrackStock(e.target.checked)}
                          className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                        />
                      </label>

                      {trackStock && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-xs font-semibold text-nx-ink">
                                Existencia actual{" "}
                                <span className="text-purple-700 dark:text-purple-300 font-medium">
                                  (en {measurePlural})
                                </span>{" "}
                                {isPharmacy && (
                                  <span className="text-red-600 dark:text-red-300">
                                    *
                                  </span>
                                )}
                              </label>
                              {product &&
                                !isReadOnly &&
                                onRequestStockAdjustment &&
                                !variantsDraft.enabled && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRequestStockAdjustment(product)
                                    }
                                    className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline inline-flex items-center gap-1"
                                  >
                                    <SlidersHorizontal
                                      size={12}
                                      weight="bold"
                                    />
                                    <span>Ajustar</span>
                                  </button>
                                )}
                            </div>
                            {variantsDraft.enabled ? (
                              <div className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface-2 flex items-center justify-between text-xs font-mono font-bold text-nx-ink-2">
                                <span>
                                  {Object.values(variantsDraft.rows)
                                    .filter((r) => !r.excluded && r.isActive)
                                    .reduce(
                                      (acc, r) =>
                                        acc + (Number(r.existingStock) || 0),
                                      0,
                                    )}{" "}
                                  {measurePlural}
                                </span>
                                <span className="text-nx-ink-3 font-normal">
                                  Suma de variantes
                                </span>
                              </div>
                            ) : (
                              <input
                                type="number"
                                step={measureAllowsDecimals ? "0.001" : "1"}
                                min="0"
                                disabled={
                                  isReadOnly ||
                                  Boolean(product && tracksBatches) ||
                                  Boolean(lockInitialStockZero && !product)
                                }
                                value={stock}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  setStock(e.target.value);
                                  if (fieldErrors.stock)
                                    setFieldErrors((p) => ({
                                      ...p,
                                      stock: "",
                                    }));
                                }}
                                className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                                  fieldErrors.stock
                                    ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                                    : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                                }`}
                              />
                            )}
                            {!variantsDraft.enabled &&
                              lockInitialStockZero &&
                              !product && (
                                <p className="mt-1 text-xs text-nx-ink-2">
                                  La existencia ingresará al guardar la compra.
                                </p>
                              )}
                            {!variantsDraft.enabled &&
                              product &&
                              tracksBatches && (
                                <p className="mt-1 text-xs text-nx-ink-2">
                                  Este producto controla lotes. Cambiá el stock
                                  con Compras, Ajuste de inventario o
                                  Regularizar lotes.
                                </p>
                              )}
                            {!variantsDraft.enabled &&
                              product &&
                              !isReadOnly &&
                              !tracksBatches &&
                              !isService &&
                              trackStock &&
                              Number((stock || "0").replace(",", ".")) !==
                                Number(product.stock ?? 0) && (
                                <div className="mt-2">
                                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                                    Motivo del cambio de stock{" "}
                                    <span className="font-normal text-nx-ink-2">
                                      (opcional)
                                    </span>
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={stockAdjustmentReason}
                                    onChange={(e) =>
                                      setStockAdjustmentReason(e.target.value)
                                    }
                                    placeholder="Ej. Conteo físico, corrección de ingreso..."
                                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2"
                                  />
                                </div>
                              )}
                            {fieldErrors.stock && (
                              <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                {fieldErrors.stock}
                              </p>
                            )}
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-nx-ink mb-1">
                              Existencia mínima{" "}
                              <span className="text-purple-700 dark:text-purple-300 font-medium">
                                (en {measurePlural})
                              </span>{" "}
                              {isPharmacy && (
                                <span className="text-red-600 dark:text-red-300">
                                  *
                                </span>
                              )}
                            </label>
                            <input
                              type="number"
                              step={measureAllowsDecimals ? "0.001" : "1"}
                              min="0"
                              disabled={isReadOnly}
                              value={minStock}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                setMinStock(e.target.value);
                                if (fieldErrors.minStock) {
                                  setFieldErrors((p) => ({
                                    ...p,
                                    minStock: "",
                                  }));
                                }
                              }}
                              className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 disabled:text-nx-ink-2 ${
                                fieldErrors.minStock
                                  ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                                  : "bg-nx-surface border-nx-border-strong focus:border-purple-600"
                              }`}
                            />
                            {fieldErrors.minStock && (
                              <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                {fieldErrors.minStock}
                              </p>
                            )}
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-nx-ink mb-1">
                              Existencia máxima{" "}
                              <span className="font-normal text-nx-ink-2">
                                (en {measurePlural}, opcional)
                              </span>
                            </label>
                            <input
                              type="number"
                              step={measureAllowsDecimals ? "0.001" : "1"}
                              min="0"
                              disabled={isReadOnly}
                              value={maxStock}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => setMaxStock(e.target.value)}
                              placeholder="Opcional"
                              className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2"
                            />
                          </div>
                        </div>
                      )}

                      {/* Equivalencia en vivo debajo del stock cuando hay formas de venta (306c #2) */}
                      {trackStock &&
                        !variantsDraft.enabled &&
                        (() => {
                          const eqLine = formatStockEquivalenceLine(
                            Number(stock || 0),
                            measureDisplay,
                            equivalenceForms,
                          );
                          if (!eqLine) return null;
                          return (
                            <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 text-xs text-indigo-900 dark:text-indigo-200 font-medium">
                              {eqLine}
                            </div>
                          );
                        })()}
                    </div>
                  )}
                </section>
              )}

              {/* SECCIÓN 4: LOTES Y VENCIMIENTOS (FEFO) */}
              {showBatchesSection && (
                <section className="rounded-2xl border border-purple-200/80 dark:border-purple-800/60 bg-nx-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection("batches")}
                    className="w-full px-4 py-3 bg-purple-50/70 dark:bg-purple-950/40 flex items-center justify-between text-left border-b border-purple-100 dark:border-purple-800/60"
                  >
                    <span className="text-xs font-bold text-purple-950 dark:text-purple-200 uppercase tracking-wider flex items-center gap-1.5">
                      <Tag
                        size={15}
                        className="text-purple-700 dark:text-purple-300"
                      />
                      <span>Lotes y vencimientos (FEFO)</span>
                      {product && tracksBatches && batches.length > 0 && (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-purple-200/80 text-purple-950 dark:text-purple-200 text-xs font-bold normal-case">
                          {batches.filter((b) => b.quantity > 0).length} activos
                        </span>
                      )}
                    </span>
                    {openSections.batches ? (
                      <CaretUp
                        size={16}
                        className="text-purple-800 dark:text-purple-200"
                      />
                    ) : (
                      <CaretDown
                        size={16}
                        className="text-purple-800 dark:text-purple-200"
                      />
                    )}
                  </button>

                  {openSections.batches && (
                    <div className="p-4 space-y-3.5">
                      <label className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/60 cursor-pointer">
                        <div className="pr-3">
                          <span className="text-xs font-semibold text-nx-ink block">
                            Controlar lotes y fecha de vencimiento
                          </span>
                          <span className="text-xs text-nx-ink-2">
                            Vende primero los lotes más próximos a vencer (FEFO)
                            y activa alertas.
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={tracksBatches}
                          onChange={(e) =>
                            handleTracksBatchesToggle(e.target.checked)
                          }
                          className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                        />
                      </label>

                      {/* Confirmación activar lotes con stock existente */}
                      {pendingEnableBatchesConfirm && (
                        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl space-y-2.5 text-xs text-amber-950 dark:text-amber-200">
                          <p className="font-semibold">
                            Este producto tiene{" "}
                            {formatQuantity(
                              parseFloat(stock) || product?.stock || 0,
                              unit,
                            )}
                            . Al activar el control de lotes, al guardar se
                            creará automáticamente un lote INICIAL con esa
                            existencia.
                          </p>
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingEnableBatchesConfirm(false)
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 font-semibold text-amber-950 dark:text-amber-200"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmedInitialBatch(true);
                                setTracksBatches(true);
                                setPendingEnableBatchesConfirm(false);
                              }}
                              className="min-h-[36px] px-3 rounded-lg bg-purple-600 text-white font-semibold inline-flex items-center gap-1"
                            >
                              <Check size={14} weight="bold" />
                              <span>Activar lotes</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Confirmación desactivar lotes con lotes activos */}
                      {pendingDisableBatchesConfirm && (
                        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl space-y-2.5 text-xs text-amber-950 dark:text-amber-200">
                          <p className="font-semibold">
                            El producto tiene lotes con stock activo. ¿Confirmás
                            desactivar el control de lotes?
                          </p>
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDisableBatchesConfirm(false)
                              }
                              className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 font-semibold text-amber-950 dark:text-amber-200"
                            >
                              Mantener activo
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmedDisableBatches(true);
                                setTracksBatches(false);
                                setPendingDisableBatchesConfirm(false);
                              }}
                              className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white font-semibold"
                            >
                              Desactivar lotes
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Caso CREAR producto con stock > 0 */}
                      {!product &&
                        tracksBatches &&
                        (parseFloat(stock) || 0) > 0 && (
                          <div className="p-3.5 bg-purple-50/60 dark:bg-purple-950/40 rounded-xl border border-purple-200/80 dark:border-purple-800/60 space-y-3">
                            <p className="text-xs font-semibold text-purple-950 dark:text-purple-200">
                              Lote y vencimiento del inventario inicial
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-semibold text-nx-ink mb-1">
                                  Número de lote (opcional)
                                </label>
                                <input
                                  type="text"
                                  maxLength={100}
                                  value={initialLotNumber}
                                  onChange={(e) =>
                                    setInitialLotNumber(e.target.value)
                                  }
                                  placeholder="Por defecto: INICIAL"
                                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-nx-ink mb-1">
                                  Fecha de vencimiento (opcional)
                                </label>
                                <input
                                  type="date"
                                  value={initialExpiryDate}
                                  onChange={(e) =>
                                    setInitialExpiryDate(e.target.value)
                                  }
                                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                />
                              </div>
                            </div>
                            {!initialExpiryDate && (
                              <p className="text-xs text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800/60">
                                Sin fecha no se generarán alertas de vencimiento
                                hasta que la completés luego.
                              </p>
                            )}
                          </div>
                        )}

                      {/* Caso EDITAR producto */}
                      {product && tracksBatches && (
                        <>
                          {!isLoadingBatches &&
                            !batchesError &&
                            batchesStockBalance &&
                            batchesStockBalance.difference !== 0 && (
                              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                                <div className="flex items-start gap-2">
                                  <WarningCircle
                                    size={16}
                                    weight="fill"
                                    className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                                  />
                                  <span className="font-medium">
                                    El stock del producto (
                                    {batchesStockBalance.productStock}) no
                                    coincide con sus lotes (
                                    {batchesStockBalance.batchesSum}).
                                    Diferencia: {batchesStockBalance.difference}
                                    .
                                  </span>
                                </div>
                                {canRegularizeBatches && (
                                  <button
                                    type="button"
                                    onClick={() => setIsRegularizeOpen(true)}
                                    className="min-h-[36px] px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                                  >
                                    Regularizar lotes
                                  </button>
                                )}
                              </div>
                            )}

                          {isLoadingBatches ? (
                            <div className="py-5 text-center text-xs text-nx-ink-2 flex items-center justify-center gap-2">
                              <ArrowsClockwise
                                size={16}
                                className="animate-spin text-purple-600 dark:text-purple-300"
                              />
                              <span>Cargando lotes del producto...</span>
                            </div>
                          ) : batchesError ? (
                            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl flex items-center justify-between gap-2 text-xs text-red-800 dark:text-red-200">
                              <span>{batchesError}</span>
                              <button
                                type="button"
                                onClick={() => loadBatches(product.id)}
                                className="font-semibold underline shrink-0"
                              >
                                Reintentar
                              </button>
                            </div>
                          ) : batches.length === 1 ? (
                            <div className="p-3.5 bg-purple-50/50 dark:bg-purple-950/40 rounded-xl border border-purple-200/80 dark:border-purple-800/60 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-purple-950 dark:text-purple-200">
                                  Lote único (
                                  {formatQuantity(batches[0].quantity, unit)})
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                                    getBatchStatusMeta(
                                      batches[0].status,
                                      batches[0].expiryDateYmd ??
                                        batches[0].expiryDate,
                                    ).badgeClass
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      getBatchStatusMeta(
                                        batches[0].status,
                                        batches[0].expiryDateYmd ??
                                          batches[0].expiryDate,
                                      ).dotClass
                                    }`}
                                  />
                                  {
                                    getBatchStatusMeta(
                                      batches[0].status,
                                      batches[0].expiryDateYmd ??
                                        batches[0].expiryDate,
                                    ).label
                                  }
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                                    Lote{" "}
                                    <span className="text-red-600 dark:text-red-300">
                                      *
                                    </span>
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={100}
                                    value={singleBatchNumber}
                                    onChange={(e) => {
                                      setSingleBatchNumber(e.target.value);
                                      if (fieldErrors.singleBatchNumber) {
                                        setFieldErrors((p) => ({
                                          ...p,
                                          singleBatchNumber: "",
                                        }));
                                      }
                                    }}
                                    className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                                      fieldErrors.singleBatchNumber
                                        ? "border-red-500"
                                        : "border-nx-border-strong focus:border-purple-600"
                                    }`}
                                  />
                                  {fieldErrors.singleBatchNumber && (
                                    <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                                      {fieldErrors.singleBatchNumber}
                                    </p>
                                  )}
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="block text-xs font-semibold text-nx-ink">
                                      Fecha de vencimiento
                                    </label>
                                    {singleBatchExpiry && (
                                      <button
                                        type="button"
                                        onClick={() => setSingleBatchExpiry("")}
                                        className="text-xs font-medium text-red-700 dark:text-red-300 hover:underline"
                                      >
                                        Quitar fecha
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    type="date"
                                    value={singleBatchExpiry}
                                    onChange={(e) =>
                                      setSingleBatchExpiry(e.target.value)
                                    }
                                    className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                  />
                                </div>
                              </div>

                              {batches[0].status === "VENCIDO" &&
                                batches[0].quantity > 0 &&
                                onRequestStockAdjustment && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRequestStockAdjustment(product, {
                                        initialType: "EXPIRED",
                                        initialBatchId: batches[0].id,
                                        initialBatchNumber:
                                          batches[0].batchNumber,
                                        initialQty: batches[0].quantity,
                                      })
                                    }
                                    className="min-h-[40px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800/60 text-xs font-semibold inline-flex items-center gap-1.5"
                                  >
                                    <Trash size={14} weight="bold" />
                                    <span>Dar de baja lote vencido</span>
                                  </button>
                                )}
                            </div>
                          ) : batches.length >= 2 ? (
                            <div className="space-y-2.5">
                              {batchesWithoutDateCount > 0 && (
                                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                                  <div className="flex items-center gap-2">
                                    <Clock
                                      size={16}
                                      className="shrink-0 text-amber-700 dark:text-amber-300"
                                    />
                                    <span>
                                      {batchesWithoutDateCount === 1
                                        ? "1 lote activo sin fecha."
                                        : `${batchesWithoutDateCount} lotes activos sin fecha.`}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const firstMissing = batches.find(
                                        (b) => !b.expiryDate && b.quantity > 0,
                                      );
                                      if (firstMissing) {
                                        setBatchToEdit({
                                          id: firstMissing.id,
                                          batchNumber: firstMissing.batchNumber,
                                          expiryDate: firstMissing.expiryDate,
                                          expiryDateYmd:
                                            firstMissing.expiryDateYmd ?? null,
                                          quantity: firstMissing.quantity,
                                          productName: product.name,
                                          unit,
                                        });
                                        setIsEditBatchOpen(true);
                                      }
                                    }}
                                    className="min-h-[36px] px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                                  >
                                    Completar
                                  </button>
                                </div>
                              )}

                              {/* Tarjetas responsive para 375 px y tabla en pantallas mayores */}
                              <div className="space-y-2 sm:hidden">
                                {batches.map((b) => {
                                  const meta = getBatchStatusMeta(
                                    b.status,
                                    b.expiryDateYmd ?? b.expiryDate,
                                  );
                                  const expValue =
                                    b.expiryDateYmd ?? b.expiryDate;
                                  return (
                                    <div
                                      key={b.id}
                                      className="p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/40 space-y-2 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono font-bold text-nx-ink bg-nx-surface-2 px-2 py-0.5 rounded">
                                          {b.batchNumber}
                                        </span>
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${meta.badgeClass}`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                                          />
                                          {meta.label}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between text-nx-ink-2">
                                        <span>
                                          Vence:{" "}
                                          {expValue
                                            ? formatCalendarDate(expValue)
                                            : "Sin fecha"}
                                        </span>
                                        <span className="font-bold text-nx-ink">
                                          {formatQuantity(b.quantity, unit)}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 pt-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setBatchToEdit({
                                              id: b.id,
                                              batchNumber: b.batchNumber,
                                              expiryDate: b.expiryDate,
                                              expiryDateYmd:
                                                b.expiryDateYmd ?? null,
                                              quantity: b.quantity,
                                              productName: product.name,
                                              unit,
                                            });
                                            setIsEditBatchOpen(true);
                                          }}
                                          className="flex-1 min-h-[40px] px-3 rounded-xl bg-nx-surface border border-nx-border-strong text-nx-ink font-semibold inline-flex items-center justify-center gap-1"
                                        >
                                          <PencilSimple
                                            size={14}
                                            weight="bold"
                                          />
                                          <span>Editar</span>
                                        </button>
                                        {b.status === "VENCIDO" &&
                                          b.quantity > 0 &&
                                          onRequestStockAdjustment && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onRequestStockAdjustment(
                                                  product,
                                                  {
                                                    initialType: "EXPIRED",
                                                    initialBatchId: b.id,
                                                    initialBatchNumber:
                                                      b.batchNumber,
                                                    initialQty: b.quantity,
                                                  },
                                                )
                                              }
                                              className="min-h-[40px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 font-semibold inline-flex items-center justify-center gap-1"
                                            >
                                              <Trash size={14} weight="bold" />
                                              <span>Baja</span>
                                            </button>
                                          )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="hidden sm:block rounded-xl border border-nx-border-strong overflow-hidden">
                                <table className="w-full text-left text-xs text-nx-ink-2">
                                  <thead className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                                    <tr>
                                      <th className="py-2.5 px-3">Lote</th>
                                      <th className="py-2.5 px-3">Vence</th>
                                      <th className="py-2.5 px-3 text-right">
                                        Existencia
                                      </th>
                                      <th className="py-2.5 px-3 text-center">
                                        Estado
                                      </th>
                                      <th className="py-2.5 px-3 text-right">
                                        Acciones
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-nx-border">
                                    {batches.map((b) => {
                                      const meta = getBatchStatusMeta(
                                        b.status,
                                        b.expiryDateYmd ?? b.expiryDate,
                                      );
                                      const expValue =
                                        b.expiryDateYmd ?? b.expiryDate;
                                      return (
                                        <tr
                                          key={b.id}
                                          className="hover:bg-nx-surface-2/70"
                                        >
                                          <td className="py-2 px-3 font-mono font-semibold text-nx-ink">
                                            {b.batchNumber}
                                          </td>
                                          <td className="py-2 px-3 whitespace-nowrap">
                                            {expValue
                                              ? formatCalendarDate(expValue)
                                              : "Sin fecha"}
                                          </td>
                                          <td className="py-2 px-3 text-right font-semibold text-nx-ink tabular-nums">
                                            {formatQuantity(b.quantity, unit)}
                                          </td>
                                          <td className="py-2 px-3 text-center whitespace-nowrap">
                                            <span
                                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${meta.badgeClass}`}
                                            >
                                              <span
                                                className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                                              />
                                              {meta.label}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setBatchToEdit({
                                                    id: b.id,
                                                    batchNumber: b.batchNumber,
                                                    expiryDate: b.expiryDate,
                                                    expiryDateYmd:
                                                      b.expiryDateYmd ?? null,
                                                    quantity: b.quantity,
                                                    productName: product.name,
                                                    unit,
                                                  });
                                                  setIsEditBatchOpen(true);
                                                }}
                                                className="px-2 py-1 rounded-lg bg-nx-surface-2 hover:bg-nx-border text-nx-ink font-semibold inline-flex items-center gap-1"
                                              >
                                                <PencilSimple
                                                  size={13}
                                                  weight="bold"
                                                />
                                                <span>Editar</span>
                                              </button>
                                              {b.status === "VENCIDO" &&
                                                b.quantity > 0 &&
                                                onRequestStockAdjustment && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onRequestStockAdjustment(
                                                        product,
                                                        {
                                                          initialType:
                                                            "EXPIRED",
                                                          initialBatchId: b.id,
                                                          initialBatchNumber:
                                                            b.batchNumber,
                                                          initialQty:
                                                            b.quantity,
                                                        },
                                                      )
                                                    }
                                                    className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800/60 font-semibold"
                                                  >
                                                    Baja
                                                  </button>
                                                )}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ) : (parseFloat(stock) || (product?.stock ?? 0)) >
                            0 ? (
                            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-900 dark:text-amber-200">
                              <p className="font-semibold">
                                Sin lote asignado todavía
                              </p>
                              <p className="mt-0.5 text-amber-800 dark:text-amber-200">
                                Al guardar cambios se generará un lote INICIAL
                                con la existencia actual para que puedas editar
                                su código y vencimiento.
                              </p>
                            </div>
                          ) : (
                            <div className="p-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink-2 text-center">
                              Sin lotes registrados (existencia en 0). Los lotes
                              nuevos se agregan desde Compras en NEXOL POS de
                              escritorio o por Ajuste de existencia.
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* SECCIÓN 5: KÁRDEX Y TRAZABILIDAD DE MOVIMIENTOS DE INVENTARIO (Ticket 344c) */}
              {product?.id && !isService && (
                <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection("kardex")}
                    className="w-full px-4 py-3 bg-nx-surface-2/80 flex items-center justify-between text-left border-b border-nx-border"
                  >
                    <span className="text-xs font-bold text-nx-ink flex items-center gap-1.5">
                      <Clock
                        size={15}
                        className="text-purple-700 dark:text-purple-300"
                      />
                      <span>
                        Kárdex y trazabilidad de movimientos de inventario
                      </span>
                      {!isLoadingKardex && (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-nx-border-strong/80 text-nx-ink text-xs font-semibold">
                          {kardexTotal}
                        </span>
                      )}
                    </span>
                    {openSections.kardex ? (
                      <CaretUp size={16} className="text-nx-ink-2" />
                    ) : (
                      <CaretDown size={16} className="text-nx-ink-2" />
                    )}
                  </button>

                  {openSections.kardex && (
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          value={kardexTypeFilter}
                          onChange={(e) => {
                            const next = e.target.value;
                            setKardexTypeFilter(next);
                            loadKardex(product.id, next);
                          }}
                          aria-label="Filtrar movimientos por tipo"
                          className="h-9 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 disabled:text-nx-ink-2"
                        >
                          <option value="">Todos los movimientos</option>
                          <option value="COMPRA">Compra</option>
                          <option value="CORRECCION_COMPRA">
                            Corrección de compra
                          </option>
                          <option value="VENTA">Venta</option>
                          <option value="AJUSTE">Ajuste</option>
                          <option value="DEVOLUCION">Devolución</option>
                          <option value="PERDIDA">Pérdida</option>
                          <option value="TRASLADO">Traslado</option>
                          <option value="INITIAL">Stock inicial</option>
                          <option value="REGULARIZACION">Regularización</option>
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            loadKardex(product.id, kardexTypeFilter)
                          }
                          disabled={isLoadingKardex}
                          className="h-9 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <ArrowsClockwise
                            size={14}
                            className={isLoadingKardex ? "animate-spin" : ""}
                          />
                          <span>Actualizar</span>
                        </button>
                      </div>

                      {isLoadingKardex ? (
                        <div className="py-6 text-center text-xs text-nx-ink-2 flex items-center justify-center gap-2">
                          <ArrowsClockwise
                            size={16}
                            className="animate-spin text-purple-600 dark:text-purple-300"
                          />
                          <span>Cargando movimientos...</span>
                        </div>
                      ) : kardexError ? (
                        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2">
                          <span>{kardexError}</span>
                          <button
                            type="button"
                            onClick={() =>
                              loadKardex(product.id, kardexTypeFilter)
                            }
                            className="font-semibold underline shrink-0"
                          >
                            Reintentar
                          </button>
                        </div>
                      ) : kardexMovements.length === 0 ? (
                        <div className="p-4 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2 text-center">
                          Sin movimientos registrados para este producto.
                        </div>
                      ) : (
                        <div className="rounded-xl border border-nx-border-strong overflow-x-auto">
                          <table className="w-full text-left text-xs text-nx-ink-2">
                            <thead className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                              <tr>
                                <th className="py-2.5 px-3">Tipo</th>
                                <th className="py-2.5 px-3">Concepto</th>
                                <th className="py-2.5 px-3 text-right">
                                  Cantidad
                                </th>
                                <th className="py-2.5 px-3 text-right">
                                  Antes → después
                                </th>
                                <th className="py-2.5 px-3">Lote</th>
                                <th className="py-2.5 px-3">Usuario</th>
                                <th className="py-2.5 px-3">Fecha</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-nx-border">
                              {kardexMovements.map((m) => {
                                const typeMeta = getKardexMovementMeta(
                                  m.type,
                                  m.typeLabel,
                                );
                                const batchNum =
                                  m.batch?.batchNumber ||
                                  (m.batchId
                                    ? batches.find((b) => b.id === m.batchId)
                                        ?.batchNumber
                                    : null) ||
                                  "—";
                                const qtyNum = Number(m.quantity ?? 0);
                                return (
                                  <tr
                                    key={m.id}
                                    className="hover:bg-nx-surface-2/70"
                                  >
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${typeMeta.badgeClass}`}
                                      >
                                        {typeMeta.label}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 min-w-[160px] text-nx-ink">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span>{m.concept || "—"}</span>
                                        {String(m.type || "").toUpperCase() ===
                                          "TRASLADO" &&
                                          m.reference && (
                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800/60 text-xs font-mono font-semibold">
                                              {m.reference}
                                            </span>
                                          )}
                                      </div>
                                      {String(m.type || "").toUpperCase() !==
                                        "TRASLADO" &&
                                        m.reference && (
                                          <div className="text-xs text-nx-ink-2 font-mono">
                                            Ref: {m.reference}
                                          </div>
                                        )}
                                    </td>
                                    <td
                                      className={`py-2 px-3 text-right font-mono font-semibold whitespace-nowrap ${
                                        qtyNum > 0
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : qtyNum < 0
                                            ? "text-red-700 dark:text-red-300"
                                            : "text-nx-ink-2"
                                      }`}
                                    >
                                      {qtyNum > 0 ? `+${qtyNum}` : qtyNum}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono whitespace-nowrap text-nx-ink">
                                      {m.stockBefore} → {m.stockAfter}
                                    </td>
                                    <td className="py-2 px-3 font-mono whitespace-nowrap text-nx-ink-2">
                                      {batchNum}
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap text-nx-ink-2">
                                      {m.user?.name || "Sistema"}
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap text-nx-ink-2">
                                      {formatManaguaDateTime(m.createdAt)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* SECCIÓN 4B: GARANTÍA (358c, solo si el módulo Garantías está activo) */}
              {warrantiesEnabled && (
                <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection("warranty")}
                    className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between text-left border-b border-nx-border"
                  >
                    <span className="text-xs font-bold text-nx-ink uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck
                        size={15}
                        className="text-purple-700 dark:text-purple-300"
                      />
                      <span>Garantía</span>
                      {warrantyUseCategory ? (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-nx-surface border border-nx-border-strong text-nx-ink-2 text-xs font-medium normal-case">
                          {inheritedWarrantySummary.enabled &&
                          inheritedWarrantySummary.duration &&
                          inheritedWarrantySummary.unit
                            ? `Categoría: ${formatWarrantyDurationLabel(
                                inheritedWarrantySummary.duration,
                                inheritedWarrantySummary.unit,
                                inheritedWarrantySummary.durationLabel,
                              )}`
                            : "Sin garantía"}
                        </span>
                      ) : warrantyEnabled && warrantyDuration && warrantyUnit ? (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60 text-xs font-medium normal-case">
                          Propia:{" "}
                          {formatWarrantyDurationLabel(
                            warrantyDuration,
                            warrantyUnit,
                            !product?.effectiveWarranty?.inherited &&
                              product?.warrantyDuration === Number(warrantyDuration) &&
                              product?.warrantyUnit === warrantyUnit
                              ? product?.effectiveWarranty?.durationLabel
                              : null,
                          )}
                        </span>
                      ) : (
                        <span className="ml-1 px-2 py-0.5 rounded-full bg-nx-surface border border-nx-border-strong text-nx-ink-2 text-xs font-medium normal-case">
                          Sin garantía
                        </span>
                      )}
                    </span>
                    {openSections.warranty ? (
                      <CaretUp size={16} className="text-nx-ink-2" />
                    ) : (
                      <CaretDown size={16} className="text-nx-ink-2" />
                    )}
                  </button>

                  {openSections.warranty && (
                    <div className="p-4 space-y-3.5">
                      <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer">
                        <div className="space-y-0.5">
                          <span className="text-xs font-semibold text-nx-ink block">
                            Usar la de la categoría
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            {inheritedWarrantySummary.enabled &&
                            inheritedWarrantySummary.duration &&
                            inheritedWarrantySummary.unit ? (
                              <>
                                Hereda{" "}
                                {selectedCategoryObj?.name
                                  ? `de ${selectedCategoryObj.name}: `
                                  : ": "}
                                <strong>
                                  {formatWarrantyDurationLabel(
                                    inheritedWarrantySummary.duration,
                                    inheritedWarrantySummary.unit,
                                    inheritedWarrantySummary.durationLabel,
                                  )}
                                </strong>
                                {inheritedWarrantySummary.requiresSerial
                                  ? " · Pide número de serie"
                                  : ""}
                                {inheritedWarrantySummary.terms
                                  ? ` · ${inheritedWarrantySummary.terms}`
                                  : ""}
                              </>
                            ) : (
                              <>
                                {selectedCategoryObj?.name
                                  ? `${selectedCategoryObj.name}: `
                                  : ""}
                                Sin garantía
                              </>
                            )}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={warrantyUseCategory}
                          onChange={(e) =>
                            handleToggleWarrantyUseCategory(e.target.checked)
                          }
                          className="w-5 h-5 mt-0.5 text-purple-600 rounded border-nx-border-strong shrink-0"
                        />
                      </label>

                      {!warrantyUseCategory && (
                        <div className="space-y-3 pt-1">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <span className="text-xs font-semibold text-nx-ink block">
                                Activar garantía para este producto
                              </span>
                              <span className="text-xs text-nx-ink-2">
                                Sobrescribe la configuración de su categoría.
                              </span>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                aria-label="Activar garantía en producto"
                                disabled={isReadOnly}
                                checked={warrantyEnabled}
                                onChange={(e) => {
                                  setWarrantyEnabled(e.target.checked);
                                  setFieldErrors((prev) => ({
                                    ...prev,
                                    warrantyDuration: "",
                                    warrantyUnit: "",
                                  }));
                                }}
                                className="sr-only peer"
                              />
                              <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600" />
                            </label>
                          </div>

                          {warrantyEnabled && (
                            <div className="space-y-3">
                              <WarrantyDurationFields
                                idPrefix="prod"
                                resetKey={`${product?.id || "__NEW__"}-${warrantyUseCategory ? "cat" : "own"}`}
                                duration={warrantyDuration}
                                unit={warrantyUnit}
                                disabled={isReadOnly}
                                durationError={fieldErrors.warrantyDuration}
                                unitError={fieldErrors.warrantyUnit}
                                onChangeDuration={(val) => {
                                  setWarrantyDuration(val);
                                  if (fieldErrors.warrantyDuration) {
                                    setFieldErrors((p) => ({
                                      ...p,
                                      warrantyDuration: "",
                                    }));
                                  }
                                }}
                                onChangeUnit={(val) => {
                                  setWarrantyUnit(val);
                                  if (
                                    fieldErrors.warrantyUnit ||
                                    fieldErrors.warrantyDuration
                                  ) {
                                    setFieldErrors((p) => ({
                                      ...p,
                                      warrantyUnit: "",
                                      warrantyDuration: "",
                                    }));
                                  }
                                }}
                              />

                              <div>
                                <label
                                  htmlFor="prod-warranty-terms"
                                  className="block text-xs font-semibold text-nx-ink mb-1"
                                >
                                  Condiciones{" "}
                                  <span className="font-normal text-nx-ink-2">
                                    (opcional)
                                  </span>
                                </label>
                                <textarea
                                  id="prod-warranty-terms"
                                  rows={2}
                                  disabled={isReadOnly}
                                  value={warrantyTerms}
                                  onChange={(e) =>
                                    setWarrantyTerms(e.target.value)
                                  }
                                  placeholder="Ej. Cubre defectos de fábrica. Presentar comprobante original."
                                  className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2 resize-y"
                                />
                              </div>

                              <label className="flex items-center gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  disabled={isReadOnly}
                                  checked={warrantyRequiresSerial}
                                  onChange={(e) =>
                                    setWarrantyRequiresSerial(e.target.checked)
                                  }
                                  className="w-4 h-4 text-purple-600 rounded border-nx-border-strong"
                                />
                                <span className="text-xs font-medium text-nx-ink">
                                  Pedir número de serie al vender
                                </span>
                              </label>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* SECCIÓN 5: OPERACIÓN Y ESTADO */}
              {(isRestaurant && !isService) || product ? (
                <section className="rounded-2xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection("operation")}
                    className="w-full px-4 py-3 bg-nx-surface-2/70 flex items-center justify-between text-left border-b border-nx-border"
                  >
                    <span className="text-xs font-bold text-nx-ink uppercase tracking-wider flex items-center gap-1.5">
                      <ChefHat
                        size={15}
                        className="text-purple-700 dark:text-purple-300"
                      />
                      <span>Operación y estado</span>
                    </span>
                    {openSections.operation ? (
                      <CaretUp size={16} className="text-nx-ink-2" />
                    ) : (
                      <CaretDown size={16} className="text-nx-ink-2" />
                    )}
                  </button>

                  {openSections.operation && (
                    <div className="p-4 space-y-3">
                      {isRestaurant && !isService && (
                        <label className="flex items-center justify-between p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/40 cursor-pointer">
                          <div className="pr-3">
                            <span className="text-xs font-semibold text-amber-950 dark:text-amber-200 block">
                              Se prepara en cocina
                            </span>
                            <span className="text-xs text-amber-800 dark:text-amber-200">
                              Envía este producto a la comanda cuando se ordena
                              en Salón. Desmarcalo para bebidas listas.
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={sendToKitchen}
                            onChange={(e) => setSendToKitchen(e.target.checked)}
                            className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                          />
                        </label>
                      )}

                      {product && (
                        <label className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer">
                          <div className="pr-3">
                            <span className="text-xs font-semibold text-nx-ink block">
                              Producto activo en el catálogo
                            </span>
                            <span className="text-xs text-nx-ink-2">
                              Si lo desactivás, no aparecerá disponible en
                              ventas.
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={isActive}
                            onChange={(e) => setIsActive(e.target.checked)}
                            className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </section>
              ) : null}
            </div>

            {/* Footer sticky */}
            <div className="shrink-0 px-4 sm:px-6 py-3 bg-nx-surface-2 border-t border-nx-border-strong flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleRequestClose}
                disabled={isSubmitting}
                className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 transition-colors"
              >
                {isReadOnly ? "Cerrar" : "Cancelar"}
              </button>
              {!isReadOnly && (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
                >
                  <FloppyDisk size={16} weight="bold" />
                  <span>
                    {isSubmitting
                      ? "Guardando..."
                      : createdProductId
                        ? "Reintentar guardado"
                        : product
                          ? "Guardar cambios"
                          : "Crear producto"}
                  </span>
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      <EditBatchModal
        isOpen={isEditBatchOpen}
        batch={batchToEdit}
        onClose={() => {
          setIsEditBatchOpen(false);
          setBatchToEdit(null);
        }}
        onSuccess={() => {
          if (product?.id) {
            loadBatches(product.id);
            loadKardex(product.id, kardexTypeFilter);
          }
          onSaved();
        }}
      />

      <RegularizeBatchesModal
        isOpen={isOpen && isRegularizeOpen}
        productId={product?.id || null}
        productName={product?.name || name || "Producto"}
        unit={unit}
        onClose={() => setIsRegularizeOpen(false)}
        onSuccess={(res) => {
          setIsRegularizeOpen(false);
          if (res?.product?.stock !== undefined) {
            setStock(String(res.product.stock));
          }
          if (product?.id) {
            loadBatches(product.id);
            loadKardex(product.id, kardexTypeFilter);
          }
          onSaved();
        }}
      />

      <CategoriesModal
        isOpen={isOpen && isCategoriesModalOpen}
        warrantiesEnabled={warrantiesEnabled}
        isPharmacy={isPharmacy}
        onClose={() => setIsCategoriesModalOpen(false)}
        onCategoryCreated={(created) => {
          setLocalCategories((prev) =>
            [created, ...prev.filter((c) => c.id !== created.id)].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
          setCategoryId(created.id);
          if (
            !product &&
            isPharmacy &&
            !pharmacyTypeTouchedRef.current
          ) {
            setPharmacyItemType(
              created.isMedicineCategory === false ? "SUPPLY" : "MEDICINE",
            );
          }
          if (fieldErrors.categoryId) {
            setFieldErrors((p) => ({ ...p, categoryId: "" }));
          }
          setIsCategoriesModalOpen(false);
          onCategoriesChanged?.();
        }}
        onCategoriesChanged={() => {
          getPosCategories()
            .then((d) => setLocalCategories(Array.isArray(d) ? d : []))
            .catch(() => {});
          onCategoriesChanged?.();
        }}
      />

      <SupplierModal
        isOpen={isOpen && isSupplierModalOpen}
        existingSuppliers={suppliers}
        onClose={() => setIsSupplierModalOpen(false)}
        onSaved={(created) => {
          setSuppliers((prev) =>
            [created, ...prev.filter((s) => s.id !== created.id)].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
          setSupplierId(created.id);
          if (fieldErrors.supplierId) {
            setFieldErrors((p) => ({ ...p, supplierId: "" }));
          }
          setIsSupplierModalOpen(false);
          getPosSuppliers()
            .then((d) => setSuppliers(Array.isArray(d) ? d : []))
            .catch(() => {});
        }}
        onSelectExisting={(existing) => {
          setSupplierId(existing.id);
          if (fieldErrors.supplierId) {
            setFieldErrors((p) => ({ ...p, supplierId: "" }));
          }
          setIsSupplierModalOpen(false);
        }}
      />

      <CreateUnitModal
        isOpen={isOpen && isCreateUnitOpen}
        onClose={() => setIsCreateUnitOpen(false)}
        businessId={business?.id}
        onCreated={(newUnit) => {
          setUnits((prev) => [
            newUnit,
            ...prev.filter((u) => u.id !== newUnit.id),
          ]);
          setUnit(newUnit.code);
          setMeasureTouched(true);
          const matchedPreset = saleUnits.baseUnits.find(
            (u) => u.unitOfMeasure.toUpperCase() === newUnit.code.toUpperCase(),
          );
          if (matchedPreset) {
            setBaseUnitName(matchedPreset.name);
            setIsCustomMeasure(false);
          } else {
            setBaseUnitName(newUnit.name || "");
            setIsCustomMeasure(true);
          }
          setIsCreateUnitOpen(false);
        }}
      />

      <CreateFieldModal
        isOpen={isOpen && isCreateFieldOpen}
        onClose={() => setIsCreateFieldOpen(false)}
        businessId={business?.id}
        onCreated={() => {
          getPosProductFields(business?.id)
            .then((fields) =>
              setProductFields(Array.isArray(fields) ? fields : []),
            )
            .catch(() => {});
          setIsCreateFieldOpen(false);
        }}
      />
    </>
  );
};
