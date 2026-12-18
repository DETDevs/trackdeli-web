import React, { useState, useMemo, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ArrowRight,
  ArrowLeft,
  MagnifyingGlass,
  CircleNotch,
  Plus,
  Trash,
  Buildings,
  LockSimple,
} from "@phosphor-icons/react";
import apiClient from "../../lib/apiClient";
import toast from "react-hot-toast";
import { Modal } from "../ui/Modal";
import { useBusinesses, useCreateBusiness } from "../../hooks/useBusinesses";
import { type CobrosVertical } from "../../hooks/useBusinessProducts";
import { extractCobrosApiError } from "../../hooks/useCobrosUnits";
import { useIndustries } from "../../hooks/useIndustries";
import {
  ORGANIZATIONS_KEY,
  useOrganization,
  useOrganizations,
} from "../../hooks/useOrganizations";
import { useSuperAdminUsers } from "../../hooks/useSuperAdminUsers";
import {
  useCommercialPricingConfig,
  type CommercialSaleModality,
  type CommercialPaymentType,
  type CommercialEquipmentType,
  SALE_MODALITY_LABELS,
} from "../../hooks/useCommercial";

const SHORT_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function formatShortDate(input: Date | string): string {
  let d: Date;
  if (typeof input === "string") {
    const [y, m, day] = input.split("-").map(Number);
    if (!y || !m || !day) return input;
    d = new Date(y, m - 1, day, 12, 0, 0);
  } else {
    d = input;
  }
  return `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d;
}

function addDays(from: Date, days: number): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

function formatTrialEnd(daysRaw: string): string | null {
  const days = parseInt(daysRaw, 10);
  if (!Number.isInteger(days) || days < 1 || days > 30) return null;
  return formatShortDate(addDays(new Date(), days));
}

const PAYMENT_METHODS: Array<{ value: string; label: string }> = [
  { value: "TRANSFERENCIA", label: "Transferencia bancaria" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "PAYPAL", label: "PayPal" },
  { value: "BINANCE", label: "Binance" },
  { value: "OTRO", label: "Otro" },
];

const COBROS_VERTICAL_OPTIONS: Array<{ value: CobrosVertical; label: string }> = [
  { value: "COLEGIO", label: "Colegio" },
  { value: "AGUA", label: "Comité de agua" },
  { value: "GENERICO", label: "Genérico" },
];

function getCobrosWizardVerticalLabel(vertical: CobrosVertical): string {
  return (
    COBROS_VERTICAL_OPTIONS.find((opt) => opt.value === vertical)?.label ||
    "Colegio"
  );
}

export interface CreatedBusinessSummary {
  businessId?: string;
  businessName: string;
  email: string;
  password?: string;
  organization?: {
    id: string;
    name: string;
    industryId?: string | null;
    sharedCatalogEnabled?: boolean;
    created?: boolean;
  } | null;
  catalogSync?: {
    mode: string;
    sourceBusinessId?: string | null;
    synced: boolean;
    categoriesCopied: number;
    productsCopied: number;
    presentationsCopied: number;
  } | null;
  warnings?: string[];
}

interface CreateBusinessWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (summary: CreatedBusinessSummary) => void;
  initialOrganizationId?: string | null;
  initialSourceBusinessId?: string | null;
}

interface EquipmentPieceItem {
  id: string;
  equipmentType: CommercialEquipmentType;
  name: string;
  selected: boolean;
  price?: number;
  serialNumber?: string;
  brand?: string;
  model?: string;
}

interface WizardCobrosUnitDraft {
  id: string;
  name: string;
  verticalType: CobrosVertical;
  receiptPrefix: string;
  studentPrefix: string;
}

const DEFAULT_COMBO_PIECES: Array<{
  equipmentType: CommercialEquipmentType;
  name: string;
}> = [
  { equipmentType: "COMPUTADORA", name: "Computadora con Windows" },
  { equipmentType: "MONITOR", name: 'Monitor 19" o superior' },
  { equipmentType: "TECLADO", name: "Teclado y mouse USB" },
  { equipmentType: "IMPRESORA_TERMICA", name: "Impresora térmica 80 mm" },
  { equipmentType: "GAVETA_DINERO", name: "Gaveta de dinero" },
  { equipmentType: "LECTOR_BARRA", name: "Lector de código de barras USB" },
  { equipmentType: "OTRO", name: "Rollos de papel térmico" },
];

export const CreateBusinessWizardModal: React.FC<
  CreateBusinessWizardModalProps
> = ({
  isOpen,
  onClose,
  onSuccess,
  initialOrganizationId = null,
  initialSourceBusinessId = null,
}) => {
  const queryClient = useQueryClient();
  const createMutation = useCreateBusiness();
  const { data: industries = [] } = useIndustries();
  const { data: organizations = [] } = useOrganizations();
  const { data: allBusinesses = [] } = useBusinesses();
  const { data: allUsers = [] } = useSuperAdminUsers();
  const { data: pricingConfig } = useCommercialPricingConfig();
  const activeIndustries = useMemo(
    () => industries.filter((i) => i.isActive),
    [industries],
  );

  // Paso actual (1 a 5)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // ── Paso 1: Negocio y sucursales (345b) ──
  const [name, setName] = useState("");
  const [branchMode, setBranchMode] = useState<
    "SINGLE" | "NEW_GROUP" | "EXISTING_GROUP"
  >("SINGLE");
  const [groupName, setGroupName] = useState("");
  const [showCustomGroupName, setShowCustomGroupName] = useState(false);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [selectedSourceBusinessId, setSelectedSourceBusinessId] = useState("");
  const [parentSearch, setParentSearch] = useState("");
  const [isParentDropdownOpen, setIsParentDropdownOpen] = useState(false);
  const [ownerUserId, setOwnerUserId] = useState("");
  const [industryId, setIndustryId] = useState("");
  const [industrySearch, setIndustrySearch] = useState("");
  const [isIndustryDropdownOpen, setIsIndustryDropdownOpen] = useState(false);
  const [posVertical, setPosVertical] = useState<"RESTAURANTE" | "RETAIL">(
    "RESTAURANTE",
  );
  const [salonProfile, setSalonProfile] = useState<"RESTAURANTE" | "TALLER">(
    "RESTAURANTE",
  );
  const [showAdvancedProfile, setShowAdvancedProfile] = useState(false);

  // ── Paso 2: Catálogo de sucursal (345b) y productos contratados ──
  const [productsMode, setProductsMode] = useState<
    "SHARED" | "COPY_ONCE" | "EMPTY"
  >("SHARED");
  const [copySourceBusinessId, setCopySourceBusinessId] = useState("");
  const [enableSharedCatalog, setEnableSharedCatalog] = useState(true);
  const [hasPOS, setHasPOS] = useState(true);
  const [posMonthlyFee, setPosMonthlyFee] = useState("45");
  const [hasCarteraCobro, setHasCarteraCobro] = useState(false);
  const [carteraMonthlyFee, setCarteraMonthlyFee] = useState("30");
  const [carteraTrialEnabled, setCarteraTrialEnabled] = useState(false);
  const [carteraTrialDays, setCarteraTrialDays] = useState("7");
  const [hasDelivery, setHasDelivery] = useState(false);
  const [deliveryMonthlyFee, setDeliveryMonthlyFee] = useState("35");
  const [deliveryTrialEnabled, setDeliveryTrialEnabled] = useState(false);
  const [deliveryTrialDays, setDeliveryTrialDays] = useState("7");
  const [hasCitas, setHasCitas] = useState(false);
  const [citasMonthlyFee, setCitasMonthlyFee] = useState("25");
  const [citasTrialEnabled, setCitasTrialEnabled] = useState(false);
  const [citasTrialDays, setCitasTrialDays] = useState("7");
  const [hasPreventa, setHasPreventa] = useState(false);
  const [preventaMonthlyFee, setPreventaMonthlyFee] = useState("30");
  const [maxRouteSellers, setMaxRouteSellers] = useState("4");
  const [preventaBillingMode, setPreventaBillingMode] = useState<
    "OWN_PERIOD" | "WITH_MEMBERSHIP"
  >("OWN_PERIOD");
  const [preventaTrialEnabled, setPreventaTrialEnabled] = useState(false);
  const [preventaTrialDays, setPreventaTrialDays] = useState("7");
  const [hasCobros, setHasCobros] = useState(false);
  const [cobrosVertical, setCobrosVertical] =
    useState<CobrosVertical>("COLEGIO");
  const [cobrosMonthlyFee, setCobrosMonthlyFee] = useState("");
  const [cobrosOfflineLoginEnabled, setCobrosOfflineLoginEnabled] =
    useState(true);
  const [cobrosMaxOfflineDays, setCobrosMaxOfflineDays] = useState("3");
  const [cobrosMultiUnitEnabled, setCobrosMultiUnitEnabled] = useState(false);
  const [cobrosInitialUnits, setCobrosInitialUnits] = useState<
    WizardCobrosUnitDraft[]
  >([]);

  const lastAppliedIndustryIdRef = useRef<string | null>(null);
  const lastAppliedIndustryWasCobrosRef = useRef<boolean>(false);

  // Opciones
  const [tracksBatches, setTracksBatches] = useState(false);
  const [useListPrice, setUseListPrice] = useState(false);

  // ── Paso 3: Forma de venta (302a/302b) ──
  const [saleModality, setSaleModality] =
    useState<CommercialSaleModality>("MEMBRESIA_MENSUAL");

  // Sub-opciones de Membresía mensual
  const [startType, setStartType] = useState<"TRIAL" | "PAID">("TRIAL");
  const [trialUnit, setTrialUnit] = useState<"HOURS" | "DAYS">("HOURS");
  const trialHoursPreset = 24;
  const trialDaysPreset = 15;
  const [customTrialDuration, setCustomTrialDuration] = useState("");

  // Pago inicial membresía
  const [initialPaidAmount, setInitialPaidAmount] = useState("45");
  const [initialPaymentMethod, setInitialPaymentMethod] =
    useState("TRANSFERENCIA");
  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);
  const [initialPaidAt, setInitialPaidAt] = useState(todayIso);
  const [initialProofFile, setInitialProofFile] = useState<File | null>(null);

  // Sub-opciones de Pago Único / Combo
  const [commercialTotalPrice, setCommercialTotalPrice] = useState("800");
  const [commercialCurrency, setCommercialCurrency] = useState<"USD" | "NIO">(
    "USD",
  );
  const [commercialPaymentType, setCommercialPaymentType] =
    useState<CommercialPaymentType>("CONTADO");
  const [commercialDownPayment, setCommercialDownPayment] = useState("400");
  const [commercialInstallmentsCount, setCommercialInstallmentsCount] =
    useState<number>(4);

  // Pago recibido hoy para acuerdo comercial
  const [commercialPaidTodayAmount, setCommercialPaidTodayAmount] =
    useState("800");
  const [commercialPaymentMethod, setCommercialPaymentMethod] =
    useState("TRANSFERENCIA");
  const [commercialPaidAt, setCommercialPaidAt] = useState(todayIso);
  const [commercialReferenceNumber, setCommercialReferenceNumber] =
    useState("");

  // Equipos entregados
  const [comboPieces, setComboPieces] = useState<EquipmentPieceItem[]>(
    DEFAULT_COMBO_PIECES.map((p, idx) => ({
      id: `piece-${idx}`,
      equipmentType: p.equipmentType,
      name: p.name,
      selected: true,
      serialNumber: "",
    })),
  );

  // Piezas en combo parcial
  const [partialPieces, setPartialPieces] = useState<EquipmentPieceItem[]>([
    {
      id: "part-1",
      equipmentType: "COMPUTADORA",
      name: "Computadora",
      selected: true,
      price: 280,
      serialNumber: "",
    },
    {
      id: "part-2",
      equipmentType: "IMPRESORA_TERMICA",
      name: "Impresora térmica 80 mm",
      selected: true,
      price: 140,
      serialNumber: "",
    },
    {
      id: "part-3",
      equipmentType: "GAVETA_DINERO",
      name: "Gaveta de dinero",
      selected: true,
      price: 70,
      serialNumber: "",
    },
  ]);

  // Mantenimiento comercial
  const [maintenanceFreeMonths, setMaintenanceFreeMonths] =
    useState<number>(12);
  const [maintenanceMonthlyNio, setMaintenanceMonthlyNio] =
    useState<number>(555);
  const [showEditMaintenance, setShowEditMaintenance] = useState(false);

  // ── Paso 4: Equipos y accesos ──
  const [maxDevices, setMaxDevices] = useState("1");
  const [isUnlimitedDevices, setIsUnlimitedDevices] = useState(false);
  const [maxMobileDevices, setMaxMobileDevices] = useState("0");
  const [webAdminEnabled, setWebAdminEnabled] = useState(true);
  const [webBillingEnabled, setWebBillingEnabled] = useState(false);
  const [maxWebDevices, setMaxWebDevices] = useState("2");
  const [isUnlimitedWebDevices, setIsUnlimitedWebDevices] = useState(false);
  const [webBillingMonthlyUsd, setWebBillingMonthlyUsd] = useState("");

  // ── Paso 5: Encargado y confirmación ──
  const [encargadoMode, setEncargadoMode] = useState<
    "NEW" | "EXISTING" | "OWNERS_ONLY"
  >("NEW");
  const [selectedManagerUserId, setSelectedManagerUserId] = useState("");
  const [encargadoName, setEncargadoName] = useState("");
  const [encargadoEmail, setEncargadoEmail] = useState("");
  const [encargadoPassword, setEncargadoPassword] = useState("");

  // Errores de validación
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Detalle del grupo seleccionado (para sucursales origen, dueños y encargados existentes)
  const isExistingGroupMode = branchMode === "EXISTING_GROUP";
  const selectedOrganization = useMemo(
    () =>
      isExistingGroupMode && selectedOrganizationId
        ? organizations.find((o) => o.id === selectedOrganizationId) || null
        : null,
    [isExistingGroupMode, selectedOrganizationId, organizations],
  );
  const { data: selectedOrgDetail } = useOrganization(
    isOpen && isExistingGroupMode && selectedOrganizationId
      ? selectedOrganizationId
      : null,
  );
  const selectedStandaloneBusiness = useMemo(
    () =>
      isExistingGroupMode && !selectedOrganizationId && selectedSourceBusinessId
        ? allBusinesses.find((b) => b.id === selectedSourceBusinessId) || null
        : null,
    [isExistingGroupMode, selectedOrganizationId, selectedSourceBusinessId, allBusinesses],
  );
  const isConvertingSingleBusiness = Boolean(selectedStandaloneBusiness);

  const lockedIndustryId =
    selectedOrgDetail?.industryId ||
    selectedOrgDetail?.industry?.id ||
    selectedOrganization?.industry?.id ||
    selectedStandaloneBusiness?.industry?.id ||
    null;
  const isIndustryLockedByOrg = Boolean(isExistingGroupMode && lockedIndustryId);

  const targetSharedCatalogEnabled = Boolean(
    selectedOrgDetail?.sharedCatalogEnabled ??
      selectedOrganization?.sharedCatalogEnabled ??
      false,
  );

  // Negocios independientes y grupos disponibles para "Es una sucursal de un negocio existente"
  // Si ya hay un rubro seleccionado (y no fijado aún por un target), filtra estrictamente por ese rubro
  const filteredParentTargets = useMemo(() => {
    const q = parentSearch.trim().toLowerCase();
    const filterByIndustryId = !isIndustryLockedByOrg && industryId ? industryId : null;

    const items: Array<{
      kind: "ORG" | "BUSINESS";
      id: string;
      name: string;
      industryId: string | null;
      industryName: string | null;
      branchCount?: number;
      sharedCatalogEnabled?: boolean;
    }> = [];

    for (const org of organizations) {
      const orgIndId = org.industry?.id || null;
      if (filterByIndustryId && orgIndId && orgIndId !== filterByIndustryId) continue;
      if (filterByIndustryId && !orgIndId) continue;
      if (
        q &&
        !org.name.toLowerCase().includes(q) &&
        !(org.industry?.name || "").toLowerCase().includes(q)
      ) {
        continue;
      }
      items.push({
        kind: "ORG",
        id: org.id,
        name: org.name,
        industryId: orgIndId,
        industryName: org.industry?.name || null,
        branchCount: org.businessCount ?? 0,
        sharedCatalogEnabled: Boolean(org.sharedCatalogEnabled),
      });
    }

    for (const biz of allBusinesses) {
      if (biz.organizationId) continue;
      if (!biz.isActive) continue;
      const bizIndId = biz.industry?.id || null;
      if (!bizIndId) continue;
      if (filterByIndustryId && bizIndId !== filterByIndustryId) continue;
      if (
        q &&
        !biz.name.toLowerCase().includes(q) &&
        !(biz.industry?.name || "").toLowerCase().includes(q)
      ) {
        continue;
      }
      items.push({
        kind: "BUSINESS",
        id: biz.id,
        name: biz.name,
        industryId: bizIndId,
        industryName: biz.industry?.name || null,
      });
    }

    return items;
  }, [
    organizations,
    allBusinesses,
    parentSearch,
    industryId,
    isIndustryLockedByOrg,
  ]);

  // Sucursales disponibles para "Copiar productos una sola vez"
  const copySourceBranches = useMemo(() => {
    if (selectedOrgDetail?.businesses && selectedOrgDetail.businesses.length > 0) {
      return selectedOrgDetail.businesses.map((b) => ({ id: b.id, name: b.name }));
    }
    if (selectedStandaloneBusiness) {
      return [{ id: selectedStandaloneBusiness.id, name: selectedStandaloneBusiness.name }];
    }
    return [];
  }, [selectedOrgDetail?.businesses, selectedStandaloneBusiness]);

  // Encargados activos del grupo o negocio origen (para managerMode = 'EXISTING')
  const eligibleGroupManagers = useMemo(() => {
    const branchIds = new Set<string>();
    if (selectedOrgDetail?.businesses) {
      for (const b of selectedOrgDetail.businesses) branchIds.add(b.id);
    }
    if (selectedStandaloneBusiness) {
      branchIds.add(selectedStandaloneBusiness.id);
    }
    if (branchIds.size === 0) return [];
    return allUsers.filter(
      (u) =>
        u.isActive &&
        u.role === "ENCARGADO" &&
        Boolean(u.businessId && branchIds.has(u.businessId)),
    );
  }, [allUsers, selectedOrgDetail?.businesses, selectedStandaloneBusiness]);

  // Usuarios activos del negocio único (para elegir dueño del grupo al convertirlo)
  const eligibleSingleBusinessOwners = useMemo(() => {
    if (!selectedStandaloneBusiness) return [];
    const usersOfBiz = allUsers.filter(
      (u) => u.isActive && u.businessId === selectedStandaloneBusiness.id,
    );
    const encargados = usersOfBiz.filter((u) => u.role === "ENCARGADO");
    return encargados.length > 0 ? encargados : usersOfBiz;
  }, [allUsers, selectedStandaloneBusiness]);

  // Reiniciar el asistente cada vez que se abre
  useEffect(() => {
    if (!isOpen) return;
    setCurrentStep(1);
    setName("");
    const preselectedOrgId = initialOrganizationId || "";
    const preselectedSourceId = !preselectedOrgId ? initialSourceBusinessId || "" : "";
    setBranchMode(
      preselectedOrgId || preselectedSourceId ? "EXISTING_GROUP" : "SINGLE",
    );
    setGroupName("");
    setShowCustomGroupName(false);
    setSelectedOrganizationId(preselectedOrgId);
    setSelectedSourceBusinessId(preselectedSourceId);
    setParentSearch("");
    setIsParentDropdownOpen(false);
    setOwnerUserId("");
    setProductsMode("SHARED");
    setCopySourceBusinessId(preselectedSourceId);
    setEnableSharedCatalog(true);
    setIndustryId("");
    setIndustrySearch("");
    setIsIndustryDropdownOpen(false);
    setHasPOS(true);
    setPosMonthlyFee("45");
    setHasCarteraCobro(false);
    setCarteraMonthlyFee("30");
    setCarteraTrialEnabled(false);
    setCarteraTrialDays("7");
    setHasDelivery(false);
    setDeliveryMonthlyFee("35");
    setDeliveryTrialEnabled(false);
    setDeliveryTrialDays("7");
    setHasCitas(false);
    setCitasMonthlyFee("25");
    setCitasTrialEnabled(false);
    setCitasTrialDays("7");
    setHasPreventa(false);
    setPreventaMonthlyFee("30");
    setMaxRouteSellers("4");
    setPreventaBillingMode("OWN_PERIOD");
    setPreventaTrialEnabled(false);
    setPreventaTrialDays("7");
    setHasCobros(false);
    setCobrosVertical("COLEGIO");
    setCobrosMonthlyFee("");
    setCobrosOfflineLoginEnabled(true);
    setCobrosMaxOfflineDays("3");
    setCobrosMultiUnitEnabled(false);
    setCobrosInitialUnits([]);
    lastAppliedIndustryIdRef.current = null;
    lastAppliedIndustryWasCobrosRef.current = false;
    setSaleModality("MEMBRESIA_MENSUAL");
    setStartType("TRIAL");
    setEncargadoMode("NEW");
    setSelectedManagerUserId("");
    setEncargadoName("");
    setEncargadoEmail("");
    setEncargadoPassword("");
    setErrors({});
  }, [isOpen, initialOrganizationId, initialSourceBusinessId]);

  // Sincronizar rubro fijado por el grupo o negocio padre
  useEffect(() => {
    if (isExistingGroupMode && lockedIndustryId) {
      setIndustryId(lockedIndustryId);
      setIsIndustryDropdownOpen(false);
      setIndustrySearch("");
      setErrors((prev) =>
        prev.industryId ? { ...prev, industryId: "" } : prev,
      );
    }
  }, [isExistingGroupMode, lockedIndustryId]);

  // Auto-seleccionar sucursal origen al usar COPY_ONCE y dueño por defecto al convertir negocio único
  useEffect(() => {
    if (productsMode === "COPY_ONCE" && copySourceBranches.length > 0) {
      if (!copySourceBranches.some((b) => b.id === copySourceBusinessId)) {
        setCopySourceBusinessId(copySourceBranches[0].id);
      }
    }
  }, [productsMode, copySourceBranches, copySourceBusinessId]);

  useEffect(() => {
    if (isConvertingSingleBusiness && eligibleSingleBusinessOwners.length > 0) {
      if (!eligibleSingleBusinessOwners.some((u) => u.id === ownerUserId)) {
        setOwnerUserId(eligibleSingleBusinessOwners[0].id);
      }
    }
  }, [isConvertingSingleBusiness, eligibleSingleBusinessOwners, ownerUserId]);

  useEffect(() => {
    if (encargadoMode === "EXISTING" && eligibleGroupManagers.length > 0) {
      if (!eligibleGroupManagers.some((u) => u.id === selectedManagerUserId)) {
        setSelectedManagerUserId(eligibleGroupManagers[0].id);
      }
    }
  }, [encargadoMode, eligibleGroupManagers, selectedManagerUserId]);

  // Rubro seleccionado
  const selectedIndustry = useMemo(
    () => industries.find((i) => i.id === industryId) || null,
    [industries, industryId],
  );
  const isCobrosIndustry = selectedIndustry?.defaultProduct === "COBROS";
  const isCobrosWithoutPos = hasCobros && !hasPOS;

  const filteredIndustries = useMemo(() => {
    if (!industrySearch.trim()) return activeIndustries;
    const term = industrySearch.toLowerCase();
    return activeIndustries.filter((i) => i.name.toLowerCase().includes(term));
  }, [activeIndustries, industrySearch]);

  // Actualizar valores sugeridos al seleccionar rubro o cargar pricing config
  useEffect(() => {
    if (!selectedIndustry) return;
    if (lastAppliedIndustryIdRef.current === selectedIndustry.id) return;

    const prevWasCobros = lastAppliedIndustryWasCobrosRef.current;
    const nextIsCobros = selectedIndustry.defaultProduct === "COBROS";
    lastAppliedIndustryIdRef.current = selectedIndustry.id;
    lastAppliedIndustryWasCobrosRef.current = nextIsCobros;

    if (nextIsCobros) {
      setHasCobros(true);
      setHasPOS(false);
      setTracksBatches(false);
      setUseListPrice(false);
      setShowAdvancedProfile(false);
      return;
    }

    if (prevWasCobros) {
      setHasPOS(true);
      setHasCobros(false);
    }

    if (selectedIndustry.posVertical) {
      setPosVertical(selectedIndustry.posVertical);
    }
    const isTaller =
      selectedIndustry.code === "taller" ||
      selectedIndustry.name.toLowerCase().includes("taller");
    setSalonProfile(isTaller ? "TALLER" : "RESTAURANTE");
    if (
      selectedIndustry.tracksBatches ||
      selectedIndustry.code === "farmacia"
    ) {
      setTracksBatches(true);
    }
    if (selectedIndustry.code === "farmacia") {
      setUseListPrice(true);
    }
  }, [selectedIndustry]);

  // Sincronizar precios sugeridos de pricing config
  useEffect(() => {
    if (pricingConfig) {
      if (saleModality === "PAGO_UNICO_SISTEMA") {
        setCommercialTotalPrice(
          String(pricingConfig.soloSistemaPriceUsd ?? 380),
        );
      } else if (saleModality === "COMBO_COMPLETO") {
        setCommercialTotalPrice(
          String(pricingConfig.comboCompletoPriceUsd ?? 800),
        );
      }
      if (pricingConfig.maintenanceMonthlyNio) {
        setMaintenanceMonthlyNio(pricingConfig.maintenanceMonthlyNio);
      }
      if (pricingConfig.maintenanceFreeMonths) {
        setMaintenanceFreeMonths(pricingConfig.maintenanceFreeMonths);
      }
    }
  }, [pricingConfig, saleModality]);

  // Recalcular total mensual de membresía (excluye productos en prueba o con fecha propia)
  const totalMonthlyFee = useMemo(() => {
    let sum = 0;
    if (hasPOS) sum += Number(posMonthlyFee) || 0;
    if (hasCarteraCobro && !carteraTrialEnabled)
      sum += Number(carteraMonthlyFee) || 0;
    if (hasDelivery && !deliveryTrialEnabled)
      sum += Number(deliveryMonthlyFee) || 0;
    if (hasCitas && !citasTrialEnabled) sum += Number(citasMonthlyFee) || 0;
    if (
      hasPreventa &&
      !preventaTrialEnabled &&
      preventaBillingMode === "WITH_MEMBERSHIP"
    ) {
      sum += Number(preventaMonthlyFee) || 0;
    }
    if (hasCobros && cobrosMonthlyFee.trim() !== "") {
      sum += Number(cobrosMonthlyFee) || 0;
    }
    return sum;
  }, [
    hasPOS,
    posMonthlyFee,
    hasCarteraCobro,
    carteraMonthlyFee,
    carteraTrialEnabled,
    hasDelivery,
    deliveryMonthlyFee,
    deliveryTrialEnabled,
    hasCitas,
    citasMonthlyFee,
    citasTrialEnabled,
    hasPreventa,
    preventaMonthlyFee,
    preventaBillingMode,
    preventaTrialEnabled,
    hasCobros,
    cobrosMonthlyFee,
  ]);

  // Sincronizar pago inicial membresía con la tarifa mensual
  useEffect(() => {
    if (saleModality === "MEMBRESIA_MENSUAL" && totalMonthlyFee > 0) {
      setInitialPaidAmount(totalMonthlyFee.toFixed(2));
    }
  }, [totalMonthlyFee, saleModality]);

  // Sincronizar prima al cambiar precio total en crédito
  useEffect(() => {
    if (commercialPaymentType === "CREDITO") {
      const tot = Number(commercialTotalPrice) || 0;
      const downPct = pricingConfig?.defaultCreditDownPaymentPct ?? 50;
      const down = Math.round(tot * (downPct / 100) * 100) / 100;
      setCommercialDownPayment(String(down));
      setCommercialPaidTodayAmount(String(down));
    } else {
      setCommercialPaidTodayAmount(commercialTotalPrice);
    }
  }, [commercialTotalPrice, commercialPaymentType, pricingConfig]);

  // Sincronizar precio en combo parcial con la suma de piezas
  const partialPiecesSum = useMemo(() => {
    return partialPieces
      .filter((p) => p.selected)
      .reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  }, [partialPieces]);

  useEffect(() => {
    if (saleModality === "COMBO_PARCIAL") {
      setCommercialTotalPrice(String(partialPiecesSum));
    }
  }, [saleModality, partialPiecesSum]);

  // Calendario de cuotas calculado
  const installmentSchedule = useMemo(() => {
    if (commercialPaymentType !== "CREDITO") return [];
    const tot = Number(commercialTotalPrice) || 0;
    const down = Number(commercialDownPayment) || 0;
    const financed = Math.max(0, tot - down);
    const count = commercialInstallmentsCount || 1;
    const totalCents = Math.round(financed * 100);
    const baseCents = Math.floor(totalCents / count);
    const remainder = totalCents - baseCents * count;

    const schedule = [];
    const today = new Date();
    for (let k = 1; k <= count; k++) {
      const instCents = k === count ? baseCents + remainder : baseCents;
      const dueDate = addMonths(today, k);
      schedule.push({
        number: k,
        dueDateStr: formatShortDate(dueDate),
        amount: (instCents / 100).toFixed(2),
      });
    }
    return schedule;
  }, [
    commercialPaymentType,
    commercialTotalPrice,
    commercialDownPayment,
    commercialInstallmentsCount,
  ]);

  // Fecha en que inicia el cobro de mantenimiento (mes 13)
  const maintenanceStartDateStr = useMemo(() => {
    const today = new Date();
    const startDate = addMonths(today, maintenanceFreeMonths);
    return formatShortDate(startDate);
  }, [maintenanceFreeMonths]);

  // Duración efectiva de la prueba
  const effectiveTrialHours = useMemo(() => {
    if (trialUnit === "HOURS") {
      const v = customTrialDuration.trim()
        ? parseInt(customTrialDuration, 10)
        : trialHoursPreset;
      return v > 0 ? v : 24;
    } else {
      const d = customTrialDuration.trim()
        ? parseInt(customTrialDuration, 10)
        : trialDaysPreset;
      return (d > 0 ? d : 15) * 24;
    }
  }, [trialUnit, customTrialDuration, trialHoursPreset, trialDaysPreset]);

  // Validación de pasos
  const validateStep = (step: number): boolean => {
    const newErrors: Record<string, string> = {};

    if (step === 1) {
      if (!name.trim()) newErrors.name = "Ingresá el nombre del negocio.";
      if (isExistingGroupMode && !selectedOrganizationId && !selectedSourceBusinessId) {
        newErrors.organizationId =
          "Elegí el negocio o grupo al que pertenece esta sucursal.";
      }
      if (!industryId) newErrors.industryId = "Seleccioná el tipo de negocio.";
    }

    if (step === 2) {
      if (
        isExistingGroupMode &&
        !isCobrosWithoutPos &&
        productsMode === "COPY_ONCE" &&
        !copySourceBusinessId &&
        !selectedSourceBusinessId
      ) {
        newErrors.copySourceBusinessId =
          "Elegí de qué sucursal querés copiar los productos.";
      }
      if (
        !hasPOS &&
        !hasCarteraCobro &&
        !hasCitas &&
        !hasDelivery &&
        !hasPreventa &&
        !hasCobros
      ) {
        newErrors.products = "Marcá al menos un producto para el negocio.";
      }
      if (
        hasCobros &&
        cobrosMonthlyFee.trim() !== "" &&
        (Number.isNaN(Number(cobrosMonthlyFee)) || Number(cobrosMonthlyFee) < 0)
      ) {
        newErrors.cobrosMonthlyFee =
          "Ingresá una tarifa válida para NEXOL Cobros.";
      }
      if (hasCobros && cobrosMultiUnitEnabled) {
        if (cobrosInitialUnits.length < 2) {
          newErrors.cobrosInitialUnits =
            "Agregá al menos 2 unidades de cobro o desactivá la opción de múltiples unidades.";
        } else {
          const seenPrefixes = new Set<string>();
          for (let idx = 0; idx < cobrosInitialUnits.length; idx++) {
            const u = cobrosInitialUnits[idx];
            if (!u.name.trim()) {
              newErrors.cobrosInitialUnits = `Ingresá el nombre de la unidad ${idx + 1}.`;
              break;
            }
            const pref = u.receiptPrefix.trim().toUpperCase();
            if (!/^[A-Z0-9-]{1,10}$/.test(pref)) {
              newErrors.cobrosInitialUnits = `El prefijo de recibo de «${u.name.trim()}» debe tener entre 1 y 10 caracteres (letras, números o guion).`;
              break;
            }
            if (seenPrefixes.has(pref)) {
              newErrors.cobrosInitialUnits = `El prefijo de recibo «${pref}» está repetido. Cada unidad debe tener un prefijo distinto.`;
              break;
            }
            seenPrefixes.add(pref);
            const sp = u.studentPrefix.trim().toUpperCase();
            if (sp && !/^[A-Z0-9-]{1,10}$/.test(sp)) {
              newErrors.cobrosInitialUnits = `El prefijo de código de «${u.name.trim()}» debe tener entre 1 y 10 caracteres (letras, números o guion).`;
              break;
            }
          }
        }
      }
      if (hasPOS && (posMonthlyFee === "" || Number(posMonthlyFee) < 0)) {
        newErrors.posMonthlyFee = "Ingresá una tarifa válida para POS.";
      }
      if (
        hasCarteraCobro &&
        (carteraMonthlyFee === "" || Number(carteraMonthlyFee) < 0)
      ) {
        newErrors.carteraMonthlyFee =
          "Ingresá una tarifa válida para Finanzas.";
      }
      if (hasCarteraCobro && carteraTrialEnabled) {
        const d = parseInt(carteraTrialDays, 10);
        if (!Number.isInteger(d) || d < 1 || d > 30) {
          newErrors.carteraTrialDays =
            "Los días de prueba de Finanzas deben estar entre 1 y 30.";
        }
      }
      if (hasDelivery && deliveryTrialEnabled) {
        const d = parseInt(deliveryTrialDays, 10);
        if (!Number.isInteger(d) || d < 1 || d > 30) {
          newErrors.deliveryTrialDays =
            "Los días de prueba de Delivery deben estar entre 1 y 30.";
        }
      }
      if (hasCitas && citasTrialEnabled) {
        const d = parseInt(citasTrialDays, 10);
        if (!Number.isInteger(d) || d < 1 || d > 30) {
          newErrors.citasTrialDays =
            "Los días de prueba de Citas deben estar entre 1 y 30.";
        }
      }
      if (hasPreventa) {
        if (preventaMonthlyFee === "" || Number(preventaMonthlyFee) < 0) {
          newErrors.preventaMonthlyFee =
            "Ingresá una tarifa válida para Preventa.";
        }
        const sellers = parseInt(maxRouteSellers, 10);
        if (!Number.isInteger(sellers) || sellers < 1 || sellers > 4) {
          newErrors.maxRouteSellers =
            "El cupo de vendedores debe estar entre 1 y 4.";
        }
        if (preventaTrialEnabled) {
          const d = parseInt(preventaTrialDays, 10);
          if (!Number.isInteger(d) || d < 1 || d > 30) {
            newErrors.preventaTrialDays =
              "Los días de prueba de Preventa deben estar entre 1 y 30.";
          }
        }
      }
    }

    if (step === 3) {
      if (saleModality === "MEMBRESIA_MENSUAL") {
        if (startType === "PAID") {
          const amt = Number(initialPaidAmount);
          if (isNaN(amt) || amt <= 0) {
            newErrors.initialPaidAmount = "Ingresá un monto mayor a 0.";
          }
          if (!initialPaidAt) {
            newErrors.initialPaidAt = "Indicá la fecha del pago recibido.";
          }
        }
      } else {
        const tot = Number(commercialTotalPrice);
        if (isNaN(tot) || tot <= 0) {
          newErrors.commercialTotalPrice = "Ingresá un precio total mayor a 0.";
        }
        if (commercialPaymentType === "CREDITO") {
          const down = Number(commercialDownPayment);
          if (isNaN(down) || down < 0 || down >= tot) {
            newErrors.commercialDownPayment =
              "La prima debe ser menor al total y mayor a 0.";
          }
        }
        const paidToday = Number(commercialPaidTodayAmount);
        if (isNaN(paidToday) || paidToday <= 0) {
          newErrors.commercialPaidTodayAmount =
            "Ingresá el monto recibido hoy (mayor a 0).";
        }
      }
    }

    if (step === 4) {
      if (!isUnlimitedDevices) {
        const dev = parseInt(maxDevices, 10);
        if (isNaN(dev) || dev < 1)
          newErrors.maxDevices = "Ingresá al menos 1 computadora autorizada.";
      }
      if (!isCobrosWithoutPos && webBillingEnabled && !webAdminEnabled) {
        newErrors.webBilling =
          "La facturación web requiere que el acceso a la web admin esté habilitado.";
      }
      if (hasCobros && cobrosOfflineLoginEnabled) {
        const offDays = parseInt(cobrosMaxOfflineDays, 10);
        if (!Number.isInteger(offDays) || offDays < 1 || offDays > 30) {
          newErrors.cobrosMaxOfflineDays =
            "Los días máximos sin conexión deben estar entre 1 y 30.";
        }
      }
    }

    if (step === 5) {
      const needsNewEncargado = !isExistingGroupMode || encargadoMode === "NEW";
      if (needsNewEncargado) {
        if (!encargadoName.trim())
          newErrors.encargadoName = "Ingresá el nombre del encargado.";
        if (!encargadoEmail.trim()) {
          newErrors.encargadoEmail = "Ingresá el correo del encargado.";
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(encargadoEmail.trim())) {
          newErrors.encargadoEmail = "Ingresá un correo electrónico válido.";
        }
        if (!encargadoPassword) {
          newErrors.encargadoPassword = "Creá una contraseña temporal.";
        } else if (encargadoPassword.length < 6) {
          newErrors.encargadoPassword =
            "La contraseña debe tener al menos 6 caracteres.";
        }
      } else if (isExistingGroupMode && encargadoMode === "EXISTING") {
        if (!selectedManagerUserId) {
          newErrors.managerUserId =
            "Elegí un encargado del grupo para darle acceso a esta sucursal.";
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(5, prev + 1) as 1 | 2 | 3 | 4 | 5);
    }
  };

  const handleBack = () => {
    setErrors({});
    setCurrentStep((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4 | 5);
  };

  // Guardar negocio
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(5)) return;

    try {
      const isOneTime = saleModality !== "MEMBRESIA_MENSUAL";

      let commercialPayload = undefined;
      if (isOneTime) {
        const tot = Number(commercialTotalPrice);
        const isCred = commercialPaymentType === "CREDITO";
        const down = isCred ? Number(commercialDownPayment) : tot;

        const piecesToSend =
          saleModality === "COMBO_COMPLETO"
            ? comboPieces.filter((p) => p.selected)
            : saleModality === "COMBO_PARCIAL"
              ? partialPieces.filter((p) => p.selected)
              : [];

        commercialPayload = {
          saleModality,
          paymentType: commercialPaymentType,
          totalPrice: tot,
          downPayment: down,
          currency: commercialCurrency,
          installmentsCount: isCred ? commercialInstallmentsCount : 0,
          maintenanceFreeMonths,
          maintenanceFeeNio: maintenanceMonthlyNio,
          equipment: piecesToSend.map((p) => ({
            equipmentType: p.equipmentType,
            name: p.name,
            brand: p.brand || "Genérica",
            model: p.model || "POS",
            serialNumber: p.serialNumber?.trim() || undefined,
            price: p.price !== undefined ? Number(p.price) : undefined,
            status: "ENTREGADO",
          })),
          initialPayment:
            Number(commercialPaidTodayAmount) > 0
              ? {
                  kind: isCred ? "PRIMA" : "PAGO",
                  amount: Number(commercialPaidTodayAmount),
                  currency: commercialCurrency,
                  paymentMethod: commercialPaymentMethod,
                  paidAt: commercialPaidAt,
                  referenceNumber: commercialReferenceNumber || undefined,
                }
              : undefined,
        };
      }

      // Campos de sucursal / grupo (345a) — en SINGLE todo queda igual
      const branchPayload: Record<string, any> = {};
      if (branchMode === "NEW_GROUP") {
        branchPayload.branchMode = "NEW_GROUP";
        branchPayload.groupName = groupName.trim() || name.trim();
      } else if (branchMode === "EXISTING_GROUP") {
        branchPayload.branchMode = "EXISTING_GROUP";
        if (selectedOrganizationId) {
          branchPayload.organizationId = selectedOrganizationId;
        } else if (selectedSourceBusinessId) {
          branchPayload.sourceBusinessId = selectedSourceBusinessId;
          branchPayload.groupName =
            groupName.trim() || selectedStandaloneBusiness?.name || undefined;
          if (ownerUserId) {
            branchPayload.ownerUserId = ownerUserId;
          }
        }
        branchPayload.productsMode = isCobrosWithoutPos ? "EMPTY" : productsMode;
        if (!isCobrosWithoutPos && productsMode === "COPY_ONCE") {
          const copySrc = copySourceBusinessId || selectedSourceBusinessId;
          if (copySrc) {
            branchPayload.sourceBusinessId = copySrc;
          }
        }
        if (
          !isCobrosWithoutPos &&
          productsMode === "SHARED" &&
          !targetSharedCatalogEnabled &&
          enableSharedCatalog
        ) {
          branchPayload.enableSharedCatalog = true;
        }
        if (encargadoMode === "EXISTING" && selectedManagerUserId) {
          branchPayload.managerMode = "EXISTING";
          branchPayload.managerUserId = selectedManagerUserId;
        } else if (encargadoMode === "NEW") {
          branchPayload.managerMode = "NEW";
        }
      }

      const includeNewEncargado =
        !isExistingGroupMode || encargadoMode === "NEW";

      const input: any = {
        name: name.trim(),
        industryId: selectedIndustry?.id || undefined,
        ...branchPayload,
        type: selectedIndustry?.name || undefined,
        hasPOS,
        posMonthlyFee: hasPOS ? Number(posMonthlyFee) : undefined,
        hasCarteraCobro,
        carteraMonthlyFee: hasCarteraCobro
          ? Number(carteraMonthlyFee)
          : undefined,
        carteraTrialDays:
          hasCarteraCobro && carteraTrialEnabled
            ? parseInt(carteraTrialDays, 10)
            : undefined,
        hasCitas,
        citasMonthlyFee: hasCitas ? Number(citasMonthlyFee) : undefined,
        citasTrialDays:
          hasCitas && citasTrialEnabled
            ? parseInt(citasTrialDays, 10)
            : undefined,
        hasDelivery,
        deliveryMonthlyFee: hasDelivery
          ? Number(deliveryMonthlyFee)
          : undefined,
        deliveryTrialDays:
          hasDelivery && deliveryTrialEnabled
            ? parseInt(deliveryTrialDays, 10)
            : undefined,
        hasPreventa: hasPreventa || undefined,
        preventaMonthlyFee: hasPreventa
          ? Number(preventaMonthlyFee)
          : undefined,
        maxRouteSellers: hasPreventa
          ? parseInt(maxRouteSellers, 10) || 4
          : undefined,
        preventaBillingMode: hasPreventa ? preventaBillingMode : undefined,
        preventaTrialDays:
          hasPreventa && preventaTrialEnabled
            ? parseInt(preventaTrialDays, 10)
            : undefined,
        ...(hasCobros
          ? {
              hasCobros: true,
              cobrosVertical,
              ...(cobrosMonthlyFee.trim() !== ""
                ? { cobrosMonthlyFee: Number(cobrosMonthlyFee) }
                : {}),
              cobrosOfflineLoginEnabled,
              ...(cobrosOfflineLoginEnabled
                ? {
                    cobrosMaxOfflineDays:
                      parseInt(cobrosMaxOfflineDays, 10) || 3,
                  }
                : {}),
            }
          : {}),
        tracksBatches: isCobrosWithoutPos ? false : tracksBatches,
        useListPrice: isCobrosWithoutPos ? false : useListPrice,
        posVertical,
        salonProfile,
        maxDevices: isUnlimitedDevices ? null : Number(maxDevices),
        maxMobileDevices: isCobrosWithoutPos ? 0 : Number(maxMobileDevices) || 0,
        webAdminEnabled: isCobrosWithoutPos ? false : webAdminEnabled,
        webBillingEnabled: isCobrosWithoutPos ? false : webBillingEnabled,
        maxWebDevices: isCobrosWithoutPos
          ? null
          : isUnlimitedWebDevices
            ? null
            : Number(maxWebDevices),
        webBillingMonthlyUsd:
          !isCobrosWithoutPos && webBillingEnabled && webBillingMonthlyUsd
            ? Number(webBillingMonthlyUsd)
            : null,
        saleModality,
        commercial: commercialPayload,
        startType: !isOneTime ? startType : undefined,
        trialHours:
          !isOneTime && startType === "TRIAL" ? effectiveTrialHours : null,
        trialDays:
          !isOneTime && startType === "TRIAL"
            ? Math.max(1, Math.round(effectiveTrialHours / 24))
            : undefined,
        firstPayment:
          !isOneTime && startType === "PAID"
            ? {
                amount: Number(initialPaidAmount),
                paymentMethod: initialPaymentMethod,
                paidAt: initialPaidAt,
              }
            : undefined,
        ...(includeNewEncargado
          ? {
              encargado: {
                name: encargadoName.trim(),
                email: encargadoEmail.trim(),
                password: encargadoPassword,
              },
            }
          : {}),
      };

      const result = await createMutation.mutateAsync(input);

      // Si subió comprobante inicial, intentamos enviarlo
      const createdBizId = result?.business?.id;
      if (initialProofFile && createdBizId && result?.membership?.id) {
        try {
          const formData = new FormData();
          formData.append("file", initialProofFile);
          await apiClient.post(
            `/superadmin/memberships/${result.membership.id}/proof`,
            formData,
            { headers: { "Content-Type": "multipart/form-data" } },
          );
        } catch {
          // Ya se creó el negocio; el comprobante no bloquea
        }
      }

      // Si activó múltiples unidades de cobro, habilitar el interruptor y configurar las unidades
      const unitWarnings: string[] = [];
      if (hasCobros && cobrosMultiUnitEnabled && createdBizId) {
        try {
          await apiClient.patch(`/superadmin/businesses/${createdBizId}`, {
            cobrosMultiUnitEnabled: true,
          });

          const unitsRes = await apiClient.get<{
            data?: Array<{ id: string; isDefault?: boolean }>;
          }>("/cobros/units", {
            params: { businessId: createdBizId, includeInactive: "true" },
          });
          const existingList = Array.isArray(unitsRes.data?.data)
            ? unitsRes.data.data
            : [];
          const defaultUnit =
            existingList.find((u) => u.isDefault) || existingList[0] || null;

          const firstDraft = cobrosInitialUnits[0];
          if (firstDraft) {
            const firstPayload = {
              name: firstDraft.name.trim(),
              verticalType: firstDraft.verticalType,
              receiptPrefix: firstDraft.receiptPrefix.trim().toUpperCase(),
              studentPrefix:
                firstDraft.studentPrefix.trim().toUpperCase() ||
                (firstDraft.verticalType === "COLEGIO" ? "A" : "C"),
              receiptTitle: firstDraft.name.trim(),
              isDefault: true,
            };
            try {
              if (defaultUnit?.id) {
                await apiClient.patch(
                  `/cobros/units/${defaultUnit.id}`,
                  firstPayload,
                  { params: { businessId: createdBizId } },
                );
              } else {
                await apiClient.post("/cobros/units", firstPayload, {
                  params: { businessId: createdBizId },
                });
              }
            } catch (unitErr: any) {
              const reason = extractCobrosApiError(
                unitErr,
                "error al guardar la unidad principal",
              );
              const warnMsg = `El negocio se creó, pero no se pudo actualizar la unidad «${firstDraft.name.trim()}» (${reason}). Podés completarla en Configuración del negocio.`;
              unitWarnings.push(warnMsg);
              toast.error(warnMsg);
            }
          }

          for (const extraDraft of cobrosInitialUnits.slice(1)) {
            const extraPayload = {
              name: extraDraft.name.trim(),
              verticalType: extraDraft.verticalType,
              receiptPrefix: extraDraft.receiptPrefix.trim().toUpperCase(),
              studentPrefix:
                extraDraft.studentPrefix.trim().toUpperCase() ||
                (extraDraft.verticalType === "COLEGIO" ? "A" : "C"),
              receiptTitle: extraDraft.name.trim(),
            };
            try {
              await apiClient.post("/cobros/units", extraPayload, {
                params: { businessId: createdBizId },
              });
            } catch (unitErr: any) {
              const reason = extractCobrosApiError(
                unitErr,
                "error al crear la unidad",
              );
              const warnMsg = `El negocio se creó, pero no se pudo crear la unidad «${extraDraft.name.trim()}» (${reason}). Podés agregarla en Configuración del negocio.`;
              unitWarnings.push(warnMsg);
              toast.error(warnMsg);
            }
          }

          queryClient.invalidateQueries({
            queryKey: ["superadmin-business", createdBizId],
          });
          queryClient.invalidateQueries({
            queryKey: ["superadmin-businesses"],
          });
          queryClient.invalidateQueries({
            queryKey: ["superadmin-cobros-units", createdBizId],
          });
        } catch (multiErr: any) {
          const reason = extractCobrosApiError(
            multiErr,
            "error al activar múltiples unidades",
          );
          const warnMsg = `El negocio se creó, pero no se pudieron configurar las unidades de cobro (${reason}). Podés hacerlo desde Configuración del negocio.`;
          unitWarnings.push(warnMsg);
          toast.error(warnMsg);
        }
      }

      const apiWarnings = Array.isArray(result?.warnings)
        ? result.warnings
        : [];
      onSuccess({
        businessId: createdBizId,
        businessName: name.trim(),
        email: includeNewEncargado ? encargadoEmail.trim() : "",
        password: includeNewEncargado ? encargadoPassword : undefined,
        organization: result?.organization || null,
        catalogSync: result?.catalogSync || null,
        warnings: [...apiWarnings, ...unitWarnings],
      });
      onClose();
    } catch (err: any) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      const rawMessage = err?.response?.data?.message;
      const apiMsg = Array.isArray(rawMessage)
        ? rawMessage.join(", ")
        : rawMessage;

      if (status === 409 || code === "ORGANIZATION_INDUSTRY_MISMATCH") {
        const msg =
          apiMsg ||
          "El rubro elegido no coincide con el rubro del grupo seleccionado.";
        setErrors((prev) => ({
          ...prev,
          industryId: msg,
          organizationId: msg,
        }));
        setCurrentStep(1);
      } else if (status === 404 || code === "ORGANIZATION_NOT_FOUND") {
        const msg =
          apiMsg ||
          "El grupo seleccionado ya no existe. Elegí otro negocio o cambiá esta opción.";
        queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
        setErrors((prev) => ({
          ...prev,
          organizationId: msg,
        }));
        setCurrentStep(1);
      }
    }
  };

  const isSubmitting = createMutation.isPending;

  const stepsList = [
    { num: 1, title: "Negocio" },
    { num: 2, title: "Productos" },
    { num: 3, title: "Forma de venta" },
    { num: 4, title: "Equipos y accesos" },
    { num: 5, title: "Encargado y resumen" },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Crear nuevo negocio"
      subtitle={`Paso ${currentStep} de 5: ${stepsList[currentStep - 1].title}`}
      maxWidth="max-w-3xl"
      footer={
        <div className="flex items-center justify-between">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Atrás</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          )}

          {currentStep < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Siguiente</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <CircleNotch size={14} className="animate-spin" />
                  <span>Creando negocio...</span>
                </>
              ) : (
                <span>
                  {saleModality === "MEMBRESIA_MENSUAL" && startType === "PAID"
                    ? "Crear negocio y registrar pago"
                    : saleModality !== "MEMBRESIA_MENSUAL" &&
                        Number(commercialPaidTodayAmount) > 0
                      ? "Crear negocio y registrar pago"
                      : "Crear negocio"}
                </span>
              )}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {/* Stepper limpio en una sola línea */}
        <div className="pb-3 border-b border-nx-border">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
            {stepsList.map((s, idx) => {
              const isCurrent = currentStep === s.num;
              const isPassed = currentStep > s.num;
              return (
                <React.Fragment key={s.num}>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold ${
                        isCurrent
                          ? "bg-purple-700 text-white"
                          : isPassed
                            ? "bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200"
                            : "bg-nx-surface-2 text-nx-ink-2"
                      }`}
                    >
                      {isPassed ? <Check size={11} weight="bold" /> : s.num}
                    </span>
                    <span
                      className={`text-xs ${
                        isCurrent
                          ? "font-bold text-nx-ink"
                          : isPassed
                            ? "text-nx-ink-2"
                            : "text-nx-ink-3"
                      }`}
                    >
                      {s.title}
                    </span>
                  </div>
                  {idx < stepsList.length - 1 && (
                    <span className="text-nx-ink-3 shrink-0">·</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Cuerpo del formulario: una sola superficie blanca */}
        <div className="space-y-6">
          {/* ═══════════════════════════════════════════════ */}
          {/* PASO 1: NEGOCIO */}
          {/* ═══════════════════════════════════════════════ */}
          {currentStep === 1 && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                  Nombre del negocio *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errors.name)
                      setErrors((prev) => ({ ...prev, name: "" }));
                  }}
                  placeholder="Ej. Farmacia San Rafael, Taller Central, Café París"
                  className={`w-full h-10 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 ${
                    errors.name
                      ? "border-rose-400 ring-1 ring-rose-400"
                      : "border-nx-border-strong"
                  }`}
                  autoFocus
                />
                {errors.name ? (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{errors.name}</p>
                ) : (
                  <p className="text-xs text-nx-ink-2 mt-1">
                    Nombre comercial con el que se identifica el local.
                  </p>
                )}
              </div>

              {/* Pregunta de sucursales (345b) */}
              <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/60 space-y-3">
                <div className="flex items-center gap-1.5">
                  <Buildings size={15} className="text-nx-ink-2" />
                  <span className="text-xs font-semibold text-nx-ink">
                    ¿Cuántas sucursales tiene este negocio?
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      branchMode === "SINGLE"
                        ? "border-purple-600 bg-purple-50/50 dark:bg-purple-950/40"
                        : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                    }`}
                  >
                    <input
                      type="radio"
                      name="branchMode"
                      checked={branchMode === "SINGLE"}
                      onChange={() => {
                        setBranchMode("SINGLE");
                        setSelectedOrganizationId("");
                        setSelectedSourceBusinessId("");
                        setOwnerUserId("");
                        setGroupName("");
                        setShowCustomGroupName(false);
                        setEncargadoMode("NEW");
                        setErrors((prev) => ({
                          ...prev,
                          organizationId: "",
                        }));
                      }}
                      className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-nx-ink block">
                        Una sola
                      </span>
                      <span className="text-xs text-nx-ink-2 block mt-0.5">
                        Negocio independiente, sin grupo.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      branchMode === "NEW_GROUP"
                        ? "border-purple-600 bg-purple-50/50 dark:bg-purple-950/40"
                        : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                    }`}
                  >
                    <input
                      type="radio"
                      name="branchMode"
                      checked={branchMode === "NEW_GROUP"}
                      onChange={() => {
                        setBranchMode("NEW_GROUP");
                        setSelectedOrganizationId("");
                        setSelectedSourceBusinessId("");
                        setOwnerUserId("");
                        setEncargadoMode("NEW");
                        setErrors((prev) => ({
                          ...prev,
                          organizationId: "",
                        }));
                      }}
                      className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-nx-ink block">
                        Varias, esta es la primera
                      </span>
                      <span className="text-xs text-nx-ink-2 block mt-0.5">
                        Crea el grupo y hace dueño al encargado.
                      </span>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      branchMode === "EXISTING_GROUP"
                        ? "border-purple-600 bg-purple-50/50 dark:bg-purple-950/40"
                        : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                    }`}
                  >
                    <input
                      type="radio"
                      name="branchMode"
                      checked={branchMode === "EXISTING_GROUP"}
                      onChange={() => {
                        setBranchMode("EXISTING_GROUP");
                        setGroupName("");
                        setShowCustomGroupName(false);
                        setErrors((prev) => ({
                          ...prev,
                          organizationId: "",
                        }));
                      }}
                      className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-nx-ink block">
                        Es una sucursal de un negocio existente
                      </span>
                      <span className="text-xs text-nx-ink-2 block mt-0.5">
                        Se vincula a un grupo o negocio del mismo rubro.
                      </span>
                    </div>
                  </label>
                </div>

                {/* Detalle cuando es primera sucursal de un grupo nuevo */}
                {branchMode === "NEW_GROUP" && (
                  <div className="p-3 rounded-lg bg-nx-surface border border-purple-200 dark:border-purple-800/60 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs text-nx-ink">
                        Se creará el grupo{" "}
                        <strong className="text-nx-ink">
                          «{groupName.trim() || name.trim() || "Nombre del negocio"}»
                        </strong>
                        .
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setShowCustomGroupName((prev) => !prev)
                        }
                        className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 underline underline-offset-2 cursor-pointer"
                      >
                        {showCustomGroupName
                          ? "Usar el nombre del negocio"
                          : "Cambiar nombre del grupo"}
                      </button>
                    </div>
                    {showCustomGroupName && (
                      <div>
                        <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                          Nombre del grupo (opcional)
                        </label>
                        <input
                          type="text"
                          value={groupName}
                          onChange={(e) => setGroupName(e.target.value)}
                          placeholder={
                            name.trim()
                              ? `Ej. Grupo ${name.trim()}`
                              : "Ej. Grupo Farmacias San Rafael"
                          }
                          className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Detalle cuando es sucursal de un negocio o grupo existente */}
                {branchMode === "EXISTING_GROUP" && (
                  <div className="space-y-3">
                    {!selectedOrganization && !selectedStandaloneBusiness ? (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs font-semibold text-nx-ink-2">
                            Buscá el negocio o grupo *
                          </label>
                          {selectedIndustry && (
                            <span className="text-xs text-purple-700 dark:text-purple-300 font-medium">
                              Solo rubro {selectedIndustry.name}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <MagnifyingGlass
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
                          />
                          <input
                            type="text"
                            value={parentSearch}
                            onChange={(e) => {
                              setParentSearch(e.target.value);
                              setIsParentDropdownOpen(true);
                            }}
                            onFocus={() => setIsParentDropdownOpen(true)}
                            placeholder="Escribí el nombre de un negocio o grupo del mismo rubro..."
                            className={`w-full h-10 pl-9 pr-3 rounded-lg border text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 ${
                              errors.organizationId
                                ? "border-rose-400 ring-1 ring-rose-400"
                                : "border-nx-border-strong"
                            }`}
                          />
                        </div>

                        {errors.organizationId && (
                          <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                            {errors.organizationId}
                          </p>
                        )}

                        {(isParentDropdownOpen || parentSearch.trim().length > 0) && (
                          <div className="mt-1.5 max-h-56 overflow-y-auto bg-nx-surface border border-nx-border-strong rounded-lg shadow-sm divide-y divide-nx-border">
                            {filteredParentTargets.length === 0 ? (
                              <div className="p-3 text-xs text-nx-ink-2 text-center">
                                {selectedIndustry
                                  ? `No hay grupos ni negocios del rubro ${selectedIndustry.name} con esa búsqueda.`
                                  : "No se encontraron negocios ni grupos con esa búsqueda."}
                              </div>
                            ) : (
                              filteredParentTargets.map((item) => (
                                <button
                                  key={`${item.kind}-${item.id}`}
                                  type="button"
                                  onClick={() => {
                                    if (item.kind === "ORG") {
                                      setSelectedOrganizationId(item.id);
                                      setSelectedSourceBusinessId("");
                                    } else {
                                      setSelectedOrganizationId("");
                                      setSelectedSourceBusinessId(item.id);
                                      setCopySourceBusinessId(item.id);
                                    }
                                    setParentSearch("");
                                    setIsParentDropdownOpen(false);
                                    setErrors((prev) => ({
                                      ...prev,
                                      organizationId: "",
                                      industryId: "",
                                    }));
                                  }}
                                  className="w-full text-left p-2.5 hover:bg-nx-surface-2 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-semibold text-nx-ink">
                                        {item.name}
                                      </span>
                                      <span
                                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium ${
                                          item.kind === "ORG"
                                            ? "bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300"
                                            : "bg-nx-surface-2 text-nx-ink-2"
                                        }`}
                                      >
                                        {item.kind === "ORG"
                                          ? `Grupo (${item.branchCount ?? 0} suc.)`
                                          : "Negocio único"}
                                      </span>
                                    </div>
                                    <span className="text-xs text-nx-ink-2 block mt-0.5">
                                      {item.industryName || "Sin rubro definido"}
                                    </span>
                                  </div>
                                  <span className="text-xs text-purple-700 dark:text-purple-300 font-semibold shrink-0">
                                    Elegir
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-nx-surface border border-purple-200 dark:border-purple-800/60 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-nx-ink block">
                              {selectedOrganization
                                ? selectedOrganization.name
                                : selectedStandaloneBusiness?.name}
                            </span>
                            <span className="text-xs text-nx-ink-2 block mt-0.5">
                              {selectedOrganization
                                ? `Grupo existente · ${selectedOrganization.businessCount ?? selectedOrgDetail?.businesses?.length ?? 0} sucursales · Membresía y cobros independientes.`
                                : "Negocio independiente que pasará a ser grupo."}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrganizationId("");
                              setSelectedSourceBusinessId("");
                              setCopySourceBusinessId("");
                              setOwnerUserId("");
                              setIsParentDropdownOpen(true);
                            }}
                            className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 underline underline-offset-2 shrink-0 cursor-pointer"
                          >
                            Cambiar
                          </button>
                        </div>

                        {selectedStandaloneBusiness && (
                          <div className="pt-2.5 border-t border-nx-border space-y-2.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <p className="text-xs text-nx-ink">
                                Se creará el grupo{" "}
                                <strong className="text-nx-ink">
                                  «{groupName.trim() || selectedStandaloneBusiness.name}»
                                </strong>
                                .
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setShowCustomGroupName((prev) => !prev)
                                }
                                className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 underline underline-offset-2 cursor-pointer"
                              >
                                {showCustomGroupName
                                  ? "Usar nombre del negocio"
                                  : "Cambiar nombre del grupo"}
                              </button>
                            </div>

                            {showCustomGroupName && (
                              <input
                                type="text"
                                value={groupName}
                                onChange={(e) => setGroupName(e.target.value)}
                                placeholder={`Ej. Grupo ${selectedStandaloneBusiness.name}`}
                                className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                              />
                            )}

                            <div>
                              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                                Dueño del grupo
                              </label>
                              {eligibleSingleBusinessOwners.length > 0 ? (
                                <select
                                  value={ownerUserId}
                                  onChange={(e) => setOwnerUserId(e.target.value)}
                                  className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer"
                                >
                                  {eligibleSingleBusinessOwners.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.name} ({u.email})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <p className="text-xs text-nx-ink-2">
                                  Se asignará automáticamente al encargado principal de{" "}
                                  {selectedStandaloneBusiness.name}.
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Selector de rubro / tipo */}
              <div className="relative">
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                  Tipo o rubro de negocio *
                </label>

                {!selectedIndustry ? (
                  <div>
                    <div className="relative">
                      <MagnifyingGlass
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
                      />
                      <input
                        type="text"
                        value={industrySearch}
                        onChange={(e) => {
                          setIndustrySearch(e.target.value);
                          setIsIndustryDropdownOpen(true);
                        }}
                        onFocus={() => setIsIndustryDropdownOpen(true)}
                        placeholder="Buscá un rubro: Farmacia, Taller, Restaurante, Ferretería..."
                        className={`w-full h-10 pl-9 pr-3 rounded-lg border text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 ${
                          errors.industryId
                            ? "border-rose-400 ring-1 ring-rose-400"
                            : "border-nx-border-strong"
                        }`}
                      />
                    </div>
                    {errors.industryId && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                        {errors.industryId}
                      </p>
                    )}

                    {isIndustryDropdownOpen && (
                      <div className="mt-1.5 max-h-56 overflow-y-auto bg-nx-surface border border-nx-border-strong rounded-lg shadow-sm divide-y divide-nx-border">
                        {filteredIndustries.length === 0 ? (
                          <div className="p-3 text-xs text-nx-ink-2 text-center">
                            No se encontraron rubros con esa búsqueda.
                          </div>
                        ) : (
                          filteredIndustries.map((ind) => (
                            <button
                              key={ind.id}
                              type="button"
                              onClick={() => {
                                setIndustryId(ind.id);
                                setIsIndustryDropdownOpen(false);
                                setIndustrySearch("");
                                if (errors.industryId) {
                                  setErrors((prev) => ({
                                    ...prev,
                                    industryId: "",
                                  }));
                                }
                              }}
                              className="w-full text-left p-2.5 hover:bg-nx-surface-2 transition-colors flex items-center justify-between cursor-pointer"
                            >
                              <div>
                                <span className="text-xs font-semibold text-nx-ink block">
                                  {ind.name}
                                </span>
                                <span className="text-xs text-nx-ink-2 block">
                                  {ind.defaultProduct === "COBROS"
                                    ? "NEXOL Cobros"
                                    : ind.posVertical === "RESTAURANTE"
                                      ? "Restaurante / mesas"
                                      : "Retail / mostrador"}
                                </span>
                              </div>
                              <span className="text-xs text-purple-700 dark:text-purple-300 font-medium">
                                Elegir
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <div
                      className={`flex items-center justify-between p-3 rounded-lg border ${
                        errors.industryId
                          ? "border-rose-400 ring-1 ring-rose-400 bg-rose-50/30 dark:bg-rose-950/40"
                          : isIndustryLockedByOrg
                            ? "border-nx-border-strong bg-nx-surface-2"
                            : "border-nx-border-strong bg-nx-surface"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-nx-ink">
                            {selectedIndustry.name}
                          </span>
                          <span className="text-xs text-nx-ink-2">
                            ·{" "}
                            {selectedIndustry.defaultProduct === "COBROS"
                              ? "NEXOL Cobros"
                              : selectedIndustry.posVertical === "RESTAURANTE"
                                ? "Mesas y comandas"
                                : "Punto de venta mostrador (Retail)"}
                          </span>
                        </div>
                        <p className="text-xs text-nx-ink-2 mt-0.5 flex items-center gap-1">
                          {isIndustryLockedByOrg ? (
                            <>
                              <LockSimple
                                size={12}
                                className="text-nx-ink-2 shrink-0"
                              />
                              <span>
                                {selectedOrganization
                                  ? `Rubro fijado por el grupo ${selectedOrganization.name}.`
                                  : `Rubro fijado por ${selectedStandaloneBusiness?.name || "el negocio seleccionado"}.`}
                              </span>
                            </>
                          ) : (
                            <span>Configuración base aplicada</span>
                          )}
                        </p>
                      </div>
                      {!isIndustryLockedByOrg && (
                        <button
                          type="button"
                          onClick={() => {
                            setIndustryId("");
                            setIsIndustryDropdownOpen(true);
                            if (errors.industryId) {
                              setErrors((prev) => ({
                                ...prev,
                                industryId: "",
                              }));
                            }
                          }}
                          className="text-xs text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 font-semibold cursor-pointer underline underline-offset-2"
                        >
                          Cambiar
                        </button>
                      )}
                    </div>
                    {errors.industryId && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                        {errors.industryId}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Ajuste de perfil de salón (discreto, oculto para rubros NEXOL Cobros) */}
              {!isCobrosIndustry && (
                <div className="pt-2 border-t border-nx-border">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedProfile(!showAdvancedProfile)}
                    className="text-xs text-nx-ink-2 hover:text-nx-ink font-medium cursor-pointer"
                  >
                    {showAdvancedProfile
                      ? "Ocultar ajuste de perfil"
                      : "Personalizar perfil del local (opcional)"}
                  </button>

                  {showAdvancedProfile && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center gap-2 p-2.5 rounded-lg border border-nx-border-strong cursor-pointer">
                        <input
                          type="radio"
                          name="salonProfileRadio"
                          checked={salonProfile === "RESTAURANTE"}
                          onChange={() => setSalonProfile("RESTAURANTE")}
                          className="text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                        />
                        <span className="text-xs font-semibold text-nx-ink">
                          Restaurante / mesas
                        </span>
                      </label>
                      <label className="flex items-center gap-2 p-2.5 rounded-lg border border-nx-border-strong cursor-pointer">
                        <input
                          type="radio"
                          name="salonProfileRadio"
                          checked={salonProfile === "TALLER"}
                          onChange={() => setSalonProfile("TALLER")}
                          className="text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                        />
                        <span className="text-xs font-semibold text-nx-ink">
                          Taller / órdenes de trabajo
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════ */}
          {/* PASO 2: PRODUCTOS */}
          {/* ═══════════════════════════════════════════════ */}
          {currentStep === 2 && (
            <div className="space-y-5">
              {isExistingGroupMode && !isCobrosWithoutPos && (
                <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/30 dark:bg-purple-950/40 space-y-3">
                  <div>
                    <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                      Catálogo de productos de la sucursal
                    </h3>
                    <p className="text-xs text-nx-ink-2 mt-0.5">
                      Elegí cómo va a arrancar el catálogo en esta sucursal. Los
                      productos que se copien llegan con stock en 0.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        productsMode === "SHARED"
                          ? "border-purple-600 bg-nx-surface"
                          : "border-nx-border-strong bg-nx-surface/80 hover:bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="productsMode"
                        checked={productsMode === "SHARED"}
                        onChange={() => setProductsMode("SHARED")}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-semibold text-nx-ink block">
                          Usar catálogo compartido del grupo
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          Los cambios en productos del catálogo se mantienen
                          sincronizados entre las sucursales del grupo.
                        </span>

                        {productsMode === "SHARED" && !targetSharedCatalogEnabled && (
                          <div className="mt-2.5 pt-2.5 border-t border-nx-border">
                            <label className="flex items-start gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={enableSharedCatalog}
                                onChange={(e) =>
                                  setEnableSharedCatalog(e.target.checked)
                                }
                                className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                              />
                              <span className="text-xs text-nx-ink-2">
                                <strong className="text-nx-ink">
                                  Activar el catálogo compartido del grupo
                                </strong>{" "}
                                al crear esta sucursal para vincular y copiar
                                los productos automáticamente con stock en 0.
                              </span>
                            </label>
                          </div>
                        )}
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        productsMode === "COPY_ONCE"
                          ? "border-purple-600 bg-nx-surface"
                          : "border-nx-border-strong bg-nx-surface/80 hover:bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="productsMode"
                        checked={productsMode === "COPY_ONCE"}
                        onChange={() => setProductsMode("COPY_ONCE")}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-semibold text-nx-ink block">
                          Copiar productos una sola vez
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          Copia el catálogo actual con stock en 0 y después cada
                          sucursal edita sus productos por aparte.
                        </span>

                        {productsMode === "COPY_ONCE" && (
                          <div className="mt-2.5 pt-2.5 border-t border-nx-border">
                            <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                              Sucursal de origen *
                            </label>
                            {copySourceBranches.length > 0 ? (
                              <select
                                value={copySourceBusinessId}
                                onChange={(e) => {
                                  setCopySourceBusinessId(e.target.value);
                                  if (errors.copySourceBusinessId) {
                                    setErrors((prev) => ({
                                      ...prev,
                                      copySourceBusinessId: "",
                                    }));
                                  }
                                }}
                                className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer"
                              >
                                {copySourceBranches.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <p className="text-xs text-amber-800 dark:text-amber-200">
                                Este grupo todavía no tiene sucursales con
                                productos para copiar.
                              </p>
                            )}
                            {errors.copySourceBusinessId && (
                              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                                {errors.copySourceBusinessId}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                        productsMode === "EMPTY"
                          ? "border-purple-600 bg-nx-surface"
                          : "border-nx-border-strong bg-nx-surface/80 hover:bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="productsMode"
                        checked={productsMode === "EMPTY"}
                        onChange={() => setProductsMode("EMPTY")}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-nx-ink block">
                          Empezar sin productos
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          La sucursal arranca con el catálogo vacío para cargar
                          su inventario desde cero.
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider mb-2">
                  Productos a contratar
                </h3>
                {errors.products && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mb-2">
                    {errors.products}
                  </p>
                )}

                <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg bg-nx-surface">
                  {/* Fila POS */}
                  <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasPOS}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setHasPOS(next);
                          if (next && !posMonthlyFee) setPosMonthlyFee("45");
                          if (errors.products)
                            setErrors((prev) => ({ ...prev, products: "" }));
                        }}
                        className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                      />
                      <div>
                        <span className="text-xs font-bold text-nx-ink block">
                          Sistema POS
                        </span>
                        <span className="text-xs text-nx-ink-2 block">
                          Punto de venta para computadoras, navegadores y app
                          móvil
                        </span>
                      </div>
                    </label>

                    {hasPOS && (
                      <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                        <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                          Tarifa mensual: US$
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={posMonthlyFee}
                          onChange={(e) => setPosMonthlyFee(e.target.value)}
                          className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    )}
                  </div>

                  {/* Fila Finanzas */}
                  <div className="p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasCarteraCobro}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setHasCarteraCobro(next);
                            if (next && !carteraMonthlyFee)
                              setCarteraMonthlyFee("30");
                            if (!next) setCarteraTrialEnabled(false);
                            if (errors.products)
                              setErrors((prev) => ({ ...prev, products: "" }));
                          }}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                        />
                        <div>
                          <span className="text-xs font-bold text-nx-ink block">
                            Finanzas
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            Cuentas por pagar, compras, gastos y cartera de
                            crédito
                          </span>
                        </div>
                      </label>

                      {hasCarteraCobro && (
                        <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                          <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                            Tarifa mensual: US$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={carteraMonthlyFee}
                            onChange={(e) =>
                              setCarteraMonthlyFee(e.target.value)
                            }
                            className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {hasCarteraCobro && (
                      <div className="pl-6 pt-2 border-t border-nx-border space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <span className="text-xs font-semibold text-nx-ink block">
                              Empezar con prueba gratis
                            </span>
                            <span className="text-xs text-nx-ink-2 block">
                              No se cobra. Al terminar, si no paga, el producto
                              se desactiva solo.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={carteraTrialEnabled}
                            aria-label="Empezar Finanzas con prueba gratis"
                            onClick={() =>
                              setCarteraTrialEnabled(!carteraTrialEnabled)
                            }
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              carteraTrialEnabled
                                ? "bg-purple-700"
                                : "bg-nx-border-strong"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                                carteraTrialEnabled
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        {carteraTrialEnabled && (
                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            <span className="text-nx-ink-2 font-medium">
                              Días de prueba (1 a 30):
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="30"
                              value={carteraTrialDays}
                              onChange={(e) =>
                                setCarteraTrialDays(e.target.value)
                              }
                              className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                            {formatTrialEnd(carteraTrialDays) && (
                              <span className="text-amber-800 dark:text-amber-200 font-medium">
                                Prueba gratis hasta{" "}
                                {formatTrialEnd(carteraTrialDays)}
                              </span>
                            )}
                            {errors.carteraTrialDays && (
                              <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                                {errors.carteraTrialDays}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Fila Delivery */}
                  <div className="p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasDelivery}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setHasDelivery(next);
                            if (next && !deliveryMonthlyFee)
                              setDeliveryMonthlyFee("35");
                            if (!next) setDeliveryTrialEnabled(false);
                            if (errors.products)
                              setErrors((prev) => ({ ...prev, products: "" }));
                          }}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                        />
                        <div>
                          <span className="text-xs font-bold text-nx-ink block">
                            Delivery
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            Despacho de pedidos con motorizados propios o
                            TrackDeli
                          </span>
                        </div>
                      </label>

                      {hasDelivery && (
                        <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                          <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                            Tarifa mensual: US$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={deliveryMonthlyFee}
                            onChange={(e) =>
                              setDeliveryMonthlyFee(e.target.value)
                            }
                            className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {hasDelivery && (
                      <div className="pl-6 pt-2 border-t border-nx-border space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <span className="text-xs font-semibold text-nx-ink block">
                              Empezar con prueba gratis
                            </span>
                            <span className="text-xs text-nx-ink-2 block">
                              No se cobra. Al terminar, si no paga, el producto
                              se desactiva solo.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={deliveryTrialEnabled}
                            aria-label="Empezar Delivery con prueba gratis"
                            onClick={() =>
                              setDeliveryTrialEnabled(!deliveryTrialEnabled)
                            }
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              deliveryTrialEnabled
                                ? "bg-purple-700"
                                : "bg-nx-border-strong"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                                deliveryTrialEnabled
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        {deliveryTrialEnabled && (
                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            <span className="text-nx-ink-2 font-medium">
                              Días de prueba (1 a 30):
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="30"
                              value={deliveryTrialDays}
                              onChange={(e) =>
                                setDeliveryTrialDays(e.target.value)
                              }
                              className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                            {formatTrialEnd(deliveryTrialDays) && (
                              <span className="text-amber-800 dark:text-amber-200 font-medium">
                                Prueba gratis hasta{" "}
                                {formatTrialEnd(deliveryTrialDays)}
                              </span>
                            )}
                            {errors.deliveryTrialDays && (
                              <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                                {errors.deliveryTrialDays}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Fila Citas y reservas */}
                  <div className="p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasCitas}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setHasCitas(next);
                            if (next && !citasMonthlyFee)
                              setCitasMonthlyFee("25");
                            if (!next) setCitasTrialEnabled(false);
                            if (errors.products)
                              setErrors((prev) => ({ ...prev, products: "" }));
                          }}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                        />
                        <div>
                          <span className="text-xs font-bold text-nx-ink block">
                            Citas y reservas
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            Agenda de turnos y calendario de atención
                          </span>
                        </div>
                      </label>

                      {hasCitas && (
                        <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                          <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                            Tarifa mensual: US$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={citasMonthlyFee}
                            onChange={(e) => setCitasMonthlyFee(e.target.value)}
                            className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {hasCitas && (
                      <div className="pl-6 pt-2 border-t border-nx-border space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <span className="text-xs font-semibold text-nx-ink block">
                              Empezar con prueba gratis
                            </span>
                            <span className="text-xs text-nx-ink-2 block">
                              No se cobra. Al terminar, si no paga, el producto
                              se desactiva solo.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={citasTrialEnabled}
                            aria-label="Empezar Citas con prueba gratis"
                            onClick={() =>
                              setCitasTrialEnabled(!citasTrialEnabled)
                            }
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              citasTrialEnabled
                                ? "bg-purple-700"
                                : "bg-nx-border-strong"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                                citasTrialEnabled
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        {citasTrialEnabled && (
                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            <span className="text-nx-ink-2 font-medium">
                              Días de prueba (1 a 30):
                            </span>
                            <input
                              type="number"
                              min="1"
                              max="30"
                              value={citasTrialDays}
                              onChange={(e) =>
                                setCitasTrialDays(e.target.value)
                              }
                              className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                            {formatTrialEnd(citasTrialDays) && (
                              <span className="text-amber-800 dark:text-amber-200 font-medium">
                                Prueba gratis hasta{" "}
                                {formatTrialEnd(citasTrialDays)}
                              </span>
                            )}
                            {errors.citasTrialDays && (
                              <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                                {errors.citasTrialDays}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Fila Preventa */}
                  <div className="p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasPreventa}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setHasPreventa(next);
                            if (next && !preventaMonthlyFee)
                              setPreventaMonthlyFee("30");
                            if (!next) setPreventaTrialEnabled(false);
                            if (errors.products)
                              setErrors((prev) => ({ ...prev, products: "" }));
                          }}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                        />
                        <div>
                          <span className="text-xs font-bold text-nx-ink block">
                            Preventa
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            Vendedores de ruta que levantan pedidos desde el
                            teléfono
                          </span>
                        </div>
                      </label>

                      {hasPreventa && (
                        <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                          <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                            Tarifa mensual: US$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={preventaMonthlyFee}
                            onChange={(e) =>
                              setPreventaMonthlyFee(e.target.value)
                            }
                            className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {hasPreventa && (
                      <div className="pl-6 pt-2 border-t border-nx-border space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                              Cupo de vendedores (1 a 4)
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="4"
                              value={maxRouteSellers}
                              onChange={(e) =>
                                setMaxRouteSellers(e.target.value)
                              }
                              className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                            {errors.maxRouteSellers && (
                              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                                {errors.maxRouteSellers}
                              </p>
                            )}
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                              Cómo se cobra
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreventaBillingMode("OWN_PERIOD")
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                  preventaBillingMode === "OWN_PERIOD"
                                    ? "border-purple-700 bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200"
                                    : "border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2"
                                }`}
                              >
                                Con su propia fecha
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreventaBillingMode("WITH_MEMBERSHIP")
                                }
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                  preventaBillingMode === "WITH_MEMBERSHIP"
                                    ? "border-purple-700 bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200"
                                    : "border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2"
                                }`}
                              >
                                Junto con la membresía
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-nx-border space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <span className="text-xs font-semibold text-nx-ink block">
                                Empezar con prueba gratis
                              </span>
                              <span className="text-xs text-nx-ink-2 block">
                                No se cobra. Al terminar, si no paga, el
                                producto se desactiva solo.
                              </span>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={preventaTrialEnabled}
                              aria-label="Empezar Preventa con prueba gratis"
                              onClick={() =>
                                setPreventaTrialEnabled(!preventaTrialEnabled)
                              }
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                preventaTrialEnabled
                                  ? "bg-purple-700"
                                  : "bg-nx-border-strong"
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                                  preventaTrialEnabled
                                    ? "translate-x-6"
                                    : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>

                          {preventaTrialEnabled && (
                            <div className="flex flex-wrap items-center gap-2.5 text-xs">
                              <span className="text-nx-ink-2 font-medium">
                                Días de prueba (1 a 30):
                              </span>
                              <input
                                type="number"
                                min="1"
                                max="30"
                                value={preventaTrialDays}
                                onChange={(e) =>
                                  setPreventaTrialDays(e.target.value)
                                }
                                className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                              />
                              {formatTrialEnd(preventaTrialDays) && (
                                <span className="text-amber-800 dark:text-amber-200 font-medium">
                                  Prueba gratis hasta{" "}
                                  {formatTrialEnd(preventaTrialDays)}
                                </span>
                              )}
                              {errors.preventaTrialDays && (
                                <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                                  {errors.preventaTrialDays}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Fila NEXOL Cobros */}
                  <div className="p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasCobros}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setHasCobros(next);
                            if (!next) {
                              setCobrosMultiUnitEnabled(false);
                              setCobrosInitialUnits([]);
                            }
                            if (errors.products)
                              setErrors((prev) => ({ ...prev, products: "" }));
                          }}
                          className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                        />
                        <div>
                          <span className="text-xs font-bold text-nx-ink block">
                            NEXOL Cobros
                          </span>
                          <span className="text-xs text-nx-ink-2 block">
                            Cobro de matrícula, mensualidades y mora, con caja en
                            córdobas y dólares.
                          </span>
                        </div>
                      </label>

                      {hasCobros && (
                        <div className="flex items-center gap-2 self-end sm:self-auto pl-6 sm:pl-0">
                          <span className="text-xs text-nx-ink-2 whitespace-nowrap">
                            Tarifa mensual: US$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={cobrosMonthlyFee}
                            onChange={(e) => {
                              setCobrosMonthlyFee(e.target.value);
                              if (errors.cobrosMonthlyFee) {
                                setErrors((prev) => ({
                                  ...prev,
                                  cobrosMonthlyFee: "",
                                }));
                              }
                            }}
                            placeholder="Opcional"
                            className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-semibold bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {hasCobros && (
                      <div className="pl-6 pt-2 border-t border-nx-border space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-nx-ink-2 mb-1.5">
                            Vertical de NEXOL Cobros
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {COBROS_VERTICAL_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setCobrosVertical(opt.value)}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                  cobrosVertical === opt.value
                                    ? "border-purple-700 bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200"
                                    : "border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Múltiples unidades de cobro */}
                        <div className="pt-2 border-t border-nx-border space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="text-xs font-semibold text-nx-ink block">
                                Múltiples unidades de cobro
                              </span>
                              <span className="text-xs text-nx-ink-2 block">
                                Activá si cobra varios rubros en una misma caja (ej. Colegio y Parroquia).
                              </span>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cobrosMultiUnitEnabled}
                              aria-label="Múltiples unidades de cobro"
                              onClick={() => {
                                const next = !cobrosMultiUnitEnabled;
                                setCobrosMultiUnitEnabled(next);
                                if (next && cobrosInitialUnits.length < 2) {
                                  const defaultFirstName =
                                    name.trim() ||
                                    (cobrosVertical === "COLEGIO"
                                      ? "Colegio"
                                      : cobrosVertical === "AGUA"
                                        ? "Comité de agua"
                                        : "Principal");
                                  setCobrosInitialUnits([
                                    {
                                      id: "unit-1",
                                      name: defaultFirstName,
                                      verticalType: cobrosVertical,
                                      receiptPrefix: "REC",
                                      studentPrefix:
                                        cobrosVertical === "COLEGIO" ? "A" : "C",
                                    },
                                    {
                                      id: "unit-2",
                                      name: "",
                                      verticalType: "GENERICO",
                                      receiptPrefix: "",
                                      studentPrefix: "C",
                                    },
                                  ]);
                                }
                                if (errors.cobrosInitialUnits) {
                                  setErrors((prev) => ({
                                    ...prev,
                                    cobrosInitialUnits: "",
                                  }));
                                }
                              }}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                cobrosMultiUnitEnabled
                                  ? "bg-purple-700"
                                  : "bg-nx-border-strong"
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                                  cobrosMultiUnitEnabled
                                    ? "translate-x-6"
                                    : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>

                          {cobrosMultiUnitEnabled && (
                            <div className="space-y-2.5 p-3 rounded-xl bg-nx-surface-2/60 border border-nx-border">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-nx-ink">
                                  Unidades iniciales ({cobrosInitialUnits.length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCobrosInitialUnits((prev) => [
                                      ...prev,
                                      {
                                        id: `unit-${Date.now()}`,
                                        name: "",
                                        verticalType: "GENERICO",
                                        receiptPrefix: "",
                                        studentPrefix: "C",
                                      },
                                    ]);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
                                >
                                  <Plus size={12} weight="bold" />
                                  <span>Agregar unidad</span>
                                </button>
                              </div>

                              <div className="space-y-2">
                                {cobrosInitialUnits.map((unit, idx) => (
                                  <div
                                    key={unit.id}
                                    data-testid={`wizard-cobros-unit-${idx}`}
                                    className="p-2.5 rounded-lg border border-nx-border bg-nx-surface space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-nx-ink">
                                        Unidad {idx + 1}
                                        {idx === 0 ? " (principal)" : ""}
                                      </span>
                                      {idx > 0 && cobrosInitialUnits.length > 2 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCobrosInitialUnits((prev) =>
                                              prev.filter((u) => u.id !== unit.id),
                                            )
                                          }
                                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                        >
                                          <Trash size={12} />
                                          <span>Quitar</span>
                                        </button>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                      <div className="sm:col-span-5">
                                        <label className="block text-xs text-nx-ink-2 mb-1">
                                          Nombre *
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={120}
                                          value={unit.name}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setCobrosInitialUnits((prev) =>
                                              prev.map((u) =>
                                                u.id === unit.id
                                                  ? { ...u, name: val }
                                                  : u,
                                              ),
                                            );
                                            if (errors.cobrosInitialUnits) {
                                              setErrors((prev) => ({
                                                ...prev,
                                                cobrosInitialUnits: "",
                                              }));
                                            }
                                          }}
                                          placeholder={
                                            idx === 0
                                              ? "Ej. Colegio"
                                              : "Ej. Parroquia"
                                          }
                                          className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                                        />
                                      </div>

                                      <div className="sm:col-span-3">
                                        <label className="block text-xs text-nx-ink-2 mb-1">
                                          Vertical *
                                        </label>
                                        <select
                                          value={unit.verticalType}
                                          onChange={(e) => {
                                            const nextV = e.target
                                              .value as CobrosVertical;
                                            setCobrosInitialUnits((prev) =>
                                              prev.map((u) => {
                                                if (u.id !== unit.id) return u;
                                                const prevAuto =
                                                  u.verticalType === "COLEGIO"
                                                    ? "A"
                                                    : "C";
                                                const nextSp =
                                                  u.studentPrefix === prevAuto ||
                                                  !u.studentPrefix.trim()
                                                    ? nextV === "COLEGIO"
                                                      ? "A"
                                                      : "C"
                                                    : u.studentPrefix;
                                                return {
                                                  ...u,
                                                  verticalType: nextV,
                                                  studentPrefix: nextSp,
                                                };
                                              }),
                                            );
                                          }}
                                          className="w-full h-9 px-2 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                                        >
                                          {COBROS_VERTICAL_OPTIONS.map((opt) => (
                                            <option
                                              key={opt.value}
                                              value={opt.value}
                                            >
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      <div className="sm:col-span-2">
                                        <label className="block text-xs text-nx-ink-2 mb-1">
                                          Prefijo recibo *
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={10}
                                          value={unit.receiptPrefix}
                                          onChange={(e) => {
                                            const val =
                                              e.target.value.toUpperCase();
                                            setCobrosInitialUnits((prev) =>
                                              prev.map((u) =>
                                                u.id === unit.id
                                                  ? { ...u, receiptPrefix: val }
                                                  : u,
                                              ),
                                            );
                                            if (errors.cobrosInitialUnits) {
                                              setErrors((prev) => ({
                                                ...prev,
                                                cobrosInitialUnits: "",
                                              }));
                                            }
                                          }}
                                          placeholder={idx === 0 ? "REC" : "PAR"}
                                          className="w-full h-9 px-2 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono uppercase text-nx-ink focus:outline-none focus:border-purple-600"
                                        />
                                      </div>

                                      <div className="sm:col-span-2">
                                        <label className="block text-xs text-nx-ink-2 mb-1">
                                          Prefijo cód.
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={10}
                                          value={unit.studentPrefix}
                                          onChange={(e) => {
                                            const val =
                                              e.target.value.toUpperCase();
                                            setCobrosInitialUnits((prev) =>
                                              prev.map((u) =>
                                                u.id === unit.id
                                                  ? { ...u, studentPrefix: val }
                                                  : u,
                                              ),
                                            );
                                          }}
                                          placeholder={
                                            unit.verticalType === "COLEGIO"
                                              ? "A"
                                              : "C"
                                          }
                                          className="w-full h-9 px-2 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono uppercase text-nx-ink focus:outline-none focus:border-purple-600"
                                        />
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {errors.cobrosInitialUnits && (
                                <p className="text-xs text-rose-600 dark:text-rose-400">
                                  {errors.cobrosInitialUnits}
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        {errors.cobrosMonthlyFee && (
                          <p className="text-xs text-rose-600 dark:text-rose-400">
                            {errors.cobrosMonthlyFee}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Opciones adicionales (solo si aplica catálogo POS) */}
              {!isCobrosWithoutPos && (
              <div className="pt-2">
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider mb-2">
                  Opciones de catálogo
                </h3>
                <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg bg-nx-surface">
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-nx-ink block">
                        Control de lotes y vencimientos
                      </span>
                      <span className="text-xs text-nx-ink-2 block">
                        Seguimiento de números de lote y fecha de vencimiento en
                        inventario
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={tracksBatches}
                      onClick={() => setTracksBatches(!tracksBatches)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                        tracksBatches ? "bg-purple-700" : "bg-nx-border-strong"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                          tracksBatches ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-nx-ink block">
                        Precio de etiqueta
                      </span>
                      <span className="text-xs text-nx-ink-2 block">
                        Mostrar precio tachado y porcentaje de descuento en
                        tickets
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={useListPrice}
                      onClick={() => setUseListPrice(!useListPrice)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                        useListPrice ? "bg-purple-700" : "bg-nx-border-strong"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                          useListPrice ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════ */}
          {/* PASO 3: FORMA DE VENTA (302a/302b) */}
          {/* ═══════════════════════════════════════════════ */}
          {currentStep === 3 && (
            <div className="space-y-6">
              {/* Radios de modalidad de venta */}
              <div>
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider mb-2">
                  ¿Cómo se vendió este cliente?
                </h3>
                <div className="space-y-2">
                  {(
                    [
                      {
                        key: "MEMBRESIA_MENSUAL",
                        title: "Membresía mensual",
                        desc: "Suscripción mes a mes con prueba gratis o cobro inicial de mensualidad.",
                      },
                      {
                        key: "PAGO_UNICO_SISTEMA",
                        title: "Solo sistema (pago único)",
                        desc: "Licencia del software sin equipos incluidos.",
                      },
                      {
                        key: "COMBO_COMPLETO",
                        title: "Combo completo (pago único)",
                        desc: "Computadora, monitor, impresora 80 mm, gaveta y lector de barra.",
                      },
                      {
                        key: "COMBO_PARCIAL",
                        title: "Combo parcial",
                        desc: "Piezas de equipo seleccionadas individualmente.",
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                        saleModality === opt.key
                          ? "border-purple-700 bg-purple-50/20 dark:bg-purple-950/40 ring-1 ring-purple-700"
                          : "border-nx-border-strong hover:border-nx-border-strong bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="saleModalityRadio"
                        checked={saleModality === opt.key}
                        onChange={() => setSaleModality(opt.key)}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div className="flex-1">
                        <span className="text-xs font-bold text-nx-ink block">
                          {opt.title}
                        </span>
                        <span className="text-xs text-nx-ink-2 block">
                          {opt.desc}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* OPCIÓN A: MEMBRESÍA MENSUAL */}
              {saleModality === "MEMBRESIA_MENSUAL" && (
                <div className="space-y-4 pt-4 border-t border-nx-border">
                  <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                    Inicio de la membresía
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label
                      className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer ${
                        startType === "TRIAL"
                          ? "border-purple-700 bg-purple-50/20 dark:bg-purple-950/40 ring-1 ring-purple-700"
                          : "border-nx-border-strong bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="startTypeRadio"
                        checked={startType === "TRIAL"}
                        onChange={() => setStartType("TRIAL")}
                        className="text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <span className="text-xs font-semibold text-nx-ink">
                        Prueba gratis
                      </span>
                    </label>

                    <label
                      className={`flex items-center gap-2 p-3 rounded-lg border cursor-pointer ${
                        startType === "PAID"
                          ? "border-purple-700 bg-purple-50/20 dark:bg-purple-950/40 ring-1 ring-purple-700"
                          : "border-nx-border-strong bg-nx-surface"
                      }`}
                    >
                      <input
                        type="radio"
                        name="startTypeRadio"
                        checked={startType === "PAID"}
                        onChange={() => {
                          setStartType("PAID");
                          if (totalMonthlyFee > 0)
                            setInitialPaidAmount(totalMonthlyFee.toFixed(2));
                        }}
                        className="text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <span className="text-xs font-semibold text-nx-ink">
                        Ya pagó el primer mes
                      </span>
                    </label>
                  </div>

                  {startType === "TRIAL" ? (
                    <div className="space-y-2 p-3 bg-nx-surface-2 rounded-lg border border-nx-border-strong">
                      <div className="flex items-center gap-4 text-xs">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="trialUnitRadio"
                            checked={trialUnit === "HOURS"}
                            onChange={() => setTrialUnit("HOURS")}
                            className="text-purple-700 dark:text-purple-300"
                          />
                          <span>En horas</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="trialUnitRadio"
                            checked={trialUnit === "DAYS"}
                            onChange={() => setTrialUnit("DAYS")}
                            className="text-purple-700 dark:text-purple-300"
                          />
                          <span>En días</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          min="1"
                          value={
                            customTrialDuration ||
                            (trialUnit === "HOURS"
                              ? trialHoursPreset
                              : trialDaysPreset)
                          }
                          onChange={(e) =>
                            setCustomTrialDuration(e.target.value)
                          }
                          placeholder={trialUnit === "HOURS" ? "24" : "15"}
                          className="w-24 h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink font-semibold"
                        />
                        <span className="text-xs text-nx-ink-2">
                          {trialUnit === "HOURS"
                            ? "horas de prueba para POS"
                            : "días de prueba"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 p-3.5 bg-nx-surface-2 rounded-lg border border-nx-border-strong">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Monto recibido (USD) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={initialPaidAmount}
                            onChange={(e) => {
                              setInitialPaidAmount(e.target.value);
                              if (errors.initialPaidAmount) {
                                setErrors((prev) => ({
                                  ...prev,
                                  initialPaidAmount: "",
                                }));
                              }
                            }}
                            className={`w-full h-9 px-2.5 rounded-lg border text-xs bg-nx-surface font-semibold text-nx-ink ${
                              errors.initialPaidAmount
                                ? "border-rose-400"
                                : "border-nx-border-strong"
                            }`}
                          />
                          {errors.initialPaidAmount && (
                            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                              {errors.initialPaidAmount}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Método de pago
                          </label>
                          <select
                            value={initialPaymentMethod}
                            onChange={(e) =>
                              setInitialPaymentMethod(e.target.value)
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m.value} value={m.value}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Fecha de cobro *
                          </label>
                          <input
                            type="date"
                            value={initialPaidAt}
                            onChange={(e) => setInitialPaidAt(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Comprobante (opcional)
                          </label>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) =>
                              setInitialProofFile(e.target.files?.[0] || null)
                            }
                            className="w-full text-xs text-nx-ink-2 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-nx-surface-2 file:text-nx-ink hover:file:bg-nx-border"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* OPCIÓN B, C, D: PAGO ÚNICO / COMBOS */}
              {saleModality !== "MEMBRESIA_MENSUAL" && (
                <div className="space-y-5 pt-4 border-t border-nx-border">
                  {/* Precio y forma de pago */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Precio total de la venta *
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={commercialCurrency}
                          onChange={(e) =>
                            setCommercialCurrency(
                              e.target.value as "USD" | "NIO",
                            )
                          }
                          className="w-20 h-9 px-2 rounded-lg border border-nx-border-strong text-xs bg-nx-surface font-bold text-nx-ink"
                        >
                          <option value="USD">USD</option>
                          <option value="NIO">NIO</option>
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={saleModality === "COMBO_PARCIAL"}
                          value={commercialTotalPrice}
                          onChange={(e) => {
                            setCommercialTotalPrice(e.target.value);
                            if (errors.commercialTotalPrice) {
                              setErrors((prev) => ({
                                ...prev,
                                commercialTotalPrice: "",
                              }));
                            }
                          }}
                          className={`flex-1 h-9 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink font-semibold ${
                            errors.commercialTotalPrice
                              ? "border-rose-400"
                              : "border-nx-border-strong"
                          }`}
                        />
                      </div>
                      {errors.commercialTotalPrice ? (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                          {errors.commercialTotalPrice}
                        </p>
                      ) : saleModality === "COMBO_PARCIAL" ? (
                        <p className="text-xs text-nx-ink-2 mt-1">
                          Suma de las piezas seleccionadas abajo.
                        </p>
                      ) : (
                        <p className="text-xs text-nx-ink-2 mt-1">
                          Precio sugerido, editable.
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Forma de pago
                      </label>
                      <div className="grid grid-cols-2 gap-2 h-9">
                        <label
                          className={`flex items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                            commercialPaymentType === "CONTADO"
                              ? "border-purple-700 bg-purple-50/30 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 ring-1 ring-purple-700"
                              : "border-nx-border-strong text-nx-ink-2 bg-nx-surface"
                          }`}
                        >
                          <input
                            type="radio"
                            name="commercialPaymentTypeRadio"
                            checked={commercialPaymentType === "CONTADO"}
                            onChange={() => setCommercialPaymentType("CONTADO")}
                            className="sr-only"
                          />
                          <span>Contado</span>
                        </label>

                        <label
                          className={`flex items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                            commercialPaymentType === "CREDITO"
                              ? "border-purple-700 bg-purple-50/30 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 ring-1 ring-purple-700"
                              : "border-nx-border-strong text-nx-ink-2 bg-nx-surface"
                          }`}
                        >
                          <input
                            type="radio"
                            name="commercialPaymentTypeRadio"
                            checked={commercialPaymentType === "CREDITO"}
                            onChange={() => setCommercialPaymentType("CREDITO")}
                            className="sr-only"
                          />
                          <span>Crédito</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Si es crédito: prima y cuotas */}
                  {commercialPaymentType === "CREDITO" && (
                    <div className="p-3.5 bg-nx-surface-2 rounded-lg border border-nx-border-strong space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Prima (adelanto) *
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-nx-ink-3 font-bold">
                              {commercialCurrency === "USD" ? "$" : "C$"}
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={commercialDownPayment}
                              onChange={(e) => {
                                setCommercialDownPayment(e.target.value);
                                setCommercialPaidTodayAmount(e.target.value);
                                if (errors.commercialDownPayment) {
                                  setErrors((prev) => ({
                                    ...prev,
                                    commercialDownPayment: "",
                                  }));
                                }
                              }}
                              className="w-full h-9 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface font-semibold text-nx-ink"
                            />
                          </div>
                          {errors.commercialDownPayment ? (
                            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                              {errors.commercialDownPayment}
                            </p>
                          ) : (
                            <p className="text-xs text-nx-ink-2 mt-0.5">
                              Sugerido 50 %, editable.
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block font-semibold text-nx-ink-2 mb-1">
                            Número de cuotas
                          </label>
                          <select
                            value={commercialInstallmentsCount}
                            onChange={(e) =>
                              setCommercialInstallmentsCount(
                                Number(e.target.value),
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink font-semibold"
                          >
                            <option value={1}>1 cuota mensual</option>
                            <option value={2}>2 cuotas mensuales</option>
                            <option value={3}>3 cuotas mensuales</option>
                            <option value={4}>4 cuotas mensuales</option>
                          </select>
                        </div>
                      </div>

                      {/* Calendario de cuotas simple */}
                      {installmentSchedule.length > 0 && (
                        <div className="pt-2 border-t border-nx-border-strong">
                          <span className="text-xs font-semibold text-nx-ink-2 block mb-1.5">
                            Calendario de cuotas estimado
                          </span>
                          <div className="overflow-x-auto border border-nx-border-strong rounded-md bg-nx-surface">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-nx-surface-2 text-nx-ink-2 border-b border-nx-border-strong">
                                <tr>
                                  <th className="py-1.5 px-3 font-semibold">
                                    Cuota
                                  </th>
                                  <th className="py-1.5 px-3 font-semibold">
                                    Vencimiento
                                  </th>
                                  <th className="py-1.5 px-3 font-semibold text-right">
                                    Monto
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-nx-border">
                                {installmentSchedule.map((inst) => (
                                  <tr key={inst.number}>
                                    <td className="py-1.5 px-3 font-medium text-nx-ink">
                                      Cuota #{inst.number}
                                    </td>
                                    <td className="py-1.5 px-3 text-nx-ink-2">
                                      {inst.dueDateStr}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono font-semibold text-nx-ink">
                                      {commercialCurrency === "USD"
                                        ? "$"
                                        : "C$"}{" "}
                                      {inst.amount}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pago recibido hoy */}
                  <div className="p-3.5 bg-nx-surface-2 rounded-lg border border-nx-border-strong space-y-3">
                    <span className="text-xs font-bold text-nx-ink uppercase tracking-wider block">
                      Pago recibido hoy
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-semibold text-nx-ink-2 mb-1">
                          Monto recibido ({commercialCurrency}) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={commercialPaidTodayAmount}
                          onChange={(e) => {
                            setCommercialPaidTodayAmount(e.target.value);
                            if (errors.commercialPaidTodayAmount) {
                              setErrors((prev) => ({
                                ...prev,
                                commercialPaidTodayAmount: "",
                              }));
                            }
                          }}
                          className={`w-full h-9 px-2.5 rounded-lg border text-xs bg-nx-surface font-semibold text-nx-ink ${
                            errors.commercialPaidTodayAmount
                              ? "border-rose-400"
                              : "border-nx-border-strong"
                          }`}
                        />
                        {errors.commercialPaidTodayAmount && (
                          <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                            {errors.commercialPaidTodayAmount}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-semibold text-nx-ink-2 mb-1">
                          Método de pago
                        </label>
                        <select
                          value={commercialPaymentMethod}
                          onChange={(e) =>
                            setCommercialPaymentMethod(e.target.value)
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                        >
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-nx-ink-2 mb-1">
                          Fecha de cobro *
                        </label>
                        <input
                          type="date"
                          value={commercialPaidAt}
                          onChange={(e) => setCommercialPaidAt(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-nx-ink-2 mb-1">
                          Número de comprobante / ref.
                        </label>
                        <input
                          type="text"
                          value={commercialReferenceNumber}
                          onChange={(e) =>
                            setCommercialReferenceNumber(e.target.value)
                          }
                          placeholder="Ej. Depósito #10492"
                          className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Equipo entregado en combos */}
                  {(saleModality === "COMBO_COMPLETO" ||
                    saleModality === "COMBO_PARCIAL") && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-nx-ink uppercase tracking-wider block">
                          Equipo entregado
                        </span>
                        {saleModality === "COMBO_PARCIAL" && (
                          <button
                            type="button"
                            onClick={() => {
                              const newId = `part-${Date.now()}`;
                              setPartialPieces([
                                ...partialPieces,
                                {
                                  id: newId,
                                  equipmentType: "OTRO",
                                  name: "Pieza adicional",
                                  price: 50,
                                  selected: true,
                                  serialNumber: "",
                                },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 cursor-pointer"
                          >
                            <Plus size={13} weight="bold" />
                            <span>Agregar pieza</span>
                          </button>
                        )}
                      </div>

                      {saleModality === "COMBO_COMPLETO" ? (
                        <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg bg-nx-surface">
                          {comboPieces.map((p, idx) => (
                            <div
                              key={p.id}
                              className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={p.selected}
                                  onChange={(e) => {
                                    const next = [...comboPieces];
                                    next[idx].selected = e.target.checked;
                                    setComboPieces(next);
                                  }}
                                  className="rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                                />
                                <span
                                  className={`text-xs ${p.selected ? "font-semibold text-nx-ink" : "text-nx-ink-3"}`}
                                >
                                  {p.name}
                                </span>
                              </label>

                              {p.selected && (
                                <input
                                  type="text"
                                  value={p.serialNumber || ""}
                                  onChange={(e) => {
                                    const next = [...comboPieces];
                                    next[idx].serialNumber = e.target.value;
                                    setComboPieces(next);
                                  }}
                                  placeholder="N.º de serie (opcional)"
                                  className="w-full sm:w-44 h-7 px-2 rounded border border-nx-border-strong text-xs text-nx-ink-2 placeholder:text-nx-ink-3"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg bg-nx-surface">
                          {partialPieces.map((p, idx) => (
                            <div
                              key={p.id}
                              className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 flex-1">
                                <input
                                  type="checkbox"
                                  checked={p.selected}
                                  onChange={(e) => {
                                    const next = [...partialPieces];
                                    next[idx].selected = e.target.checked;
                                    setPartialPieces(next);
                                  }}
                                  className="rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-4 h-4"
                                />
                                <input
                                  type="text"
                                  value={p.name}
                                  onChange={(e) => {
                                    const next = [...partialPieces];
                                    next[idx].name = e.target.value;
                                    setPartialPieces(next);
                                  }}
                                  className="text-xs font-semibold text-nx-ink border-0 p-0 focus:ring-0 bg-transparent"
                                />
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-nx-ink-3">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={p.price ?? 0}
                                    onChange={(e) => {
                                      const next = [...partialPieces];
                                      next[idx].price =
                                        Number(e.target.value) || 0;
                                      setPartialPieces(next);
                                    }}
                                    className="w-20 h-7 px-1.5 rounded border border-nx-border-strong text-xs font-mono text-nx-ink"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={p.serialNumber || ""}
                                  onChange={(e) => {
                                    const next = [...partialPieces];
                                    next[idx].serialNumber = e.target.value;
                                    setPartialPieces(next);
                                  }}
                                  placeholder="Serie (opcional)"
                                  className="w-32 h-7 px-1.5 rounded border border-nx-border-strong text-xs text-nx-ink-2 placeholder:text-nx-ink-3"
                                />
                                {partialPieces.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPartialPieces(
                                        partialPieces.filter(
                                          (_, i) => i !== idx,
                                        ),
                                      );
                                    }}
                                    className="text-nx-ink-3 hover:text-rose-600 dark:hover:text-rose-300 p-1 cursor-pointer"
                                  >
                                    <Trash size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mantenimiento */}
                  <div className="p-3 bg-nx-surface-2 rounded-lg border border-nx-border-strong space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <p className="text-nx-ink-2">
                        Incluye <strong>{maintenanceFreeMonths} meses</strong>{" "}
                        de mantenimiento. Desde el mes{" "}
                        {maintenanceFreeMonths + 1} se cobran{" "}
                        <strong>C$ {maintenanceMonthlyNio} al mes</strong>{" "}
                        (desde el {maintenanceStartDateStr}).
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setShowEditMaintenance(!showEditMaintenance)
                        }
                        className="text-xs text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 font-semibold cursor-pointer underline underline-offset-2 shrink-0 ml-2"
                      >
                        {showEditMaintenance ? "Cerrar" : "Cambiar monto"}
                      </button>
                    </div>

                    {showEditMaintenance && (
                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-nx-border-strong text-xs">
                        <div>
                          <label className="block text-nx-ink-2 mb-1">
                            Meses de mantenimiento incluidos
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={maintenanceFreeMonths}
                            onChange={(e) =>
                              setMaintenanceFreeMonths(
                                Number(e.target.value) || 0,
                              )
                            }
                            className="w-full h-8 px-2 rounded border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-nx-ink-2 mb-1">
                            Cuota mensual en córdobas (NIO)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={maintenanceMonthlyNio}
                            onChange={(e) =>
                              setMaintenanceMonthlyNio(
                                Number(e.target.value) || 0,
                              )
                            }
                            className="w-full h-8 px-2 rounded border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════ */}
          {/* PASO 4: EQUIPOS Y ACCESOS */}
          {/* ═══════════════════════════════════════════════ */}
          {currentStep === 4 && (
            <div className="space-y-5">
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider mb-2">
                Cupos de dispositivos y accesos
              </h3>

              <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg bg-nx-surface">
                {/* Computadoras permitidas */}
                <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-nx-ink block">
                      {isCobrosWithoutPos
                        ? "Cupo de computadoras (NEXOL Cobros escritorio)"
                        : "Cupo de computadoras (POS desktop)"}
                    </span>
                    <span className="text-xs text-nx-ink-2 block">
                      Número máximo de computadoras autorizadas simultáneamente.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    <label className="flex items-center gap-1.5 text-xs text-nx-ink-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isUnlimitedDevices}
                        onChange={(e) =>
                          setIsUnlimitedDevices(e.target.checked)
                        }
                        className="rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-3.5 h-3.5"
                      />
                      <span>Ilimitado</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      disabled={isUnlimitedDevices}
                      value={isUnlimitedDevices ? "" : maxDevices}
                      onChange={(e) => setMaxDevices(e.target.value)}
                      placeholder={isUnlimitedDevices ? "Sin límite" : "1"}
                      className={`w-20 h-8 px-2 rounded-lg border text-xs text-nx-ink font-semibold ${
                        isUnlimitedDevices
                          ? "bg-nx-surface-2 text-nx-ink-3 border-nx-border-strong"
                          : "bg-nx-surface border-nx-border-strong"
                      }`}
                    />
                  </div>
                </div>

                {/* Login offline para NEXOL Cobros */}
                {hasCobros && (
                  <div className="p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-nx-ink block">
                          Permitir inicio de sesión sin internet
                        </span>
                        <span className="text-xs text-nx-ink-2 block">
                          Permite ingresar a la aplicación de escritorio si se
                          corta la conexión.
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cobrosOfflineLoginEnabled}
                        aria-label="Permitir inicio de sesión sin internet"
                        onClick={() =>
                          setCobrosOfflineLoginEnabled(
                            !cobrosOfflineLoginEnabled,
                          )
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          cobrosOfflineLoginEnabled
                            ? "bg-purple-700"
                            : "bg-nx-border-strong"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                            cobrosOfflineLoginEnabled
                              ? "translate-x-6"
                              : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>

                    {cobrosOfflineLoginEnabled && (
                      <div className="pt-2 border-t border-nx-border flex flex-wrap items-center gap-3 text-xs">
                        <label
                          htmlFor="wizard-cobros-max-offline-days"
                          className="font-medium text-nx-ink-2"
                        >
                          Días máximos sin conexión (1 a 30)
                        </label>
                        <input
                          id="wizard-cobros-max-offline-days"
                          type="number"
                          step="1"
                          min="1"
                          max="30"
                          value={cobrosMaxOfflineDays}
                          onChange={(e) => {
                            setCobrosMaxOfflineDays(e.target.value);
                            if (errors.cobrosMaxOfflineDays) {
                              setErrors((prev) => ({
                                ...prev,
                                cobrosMaxOfflineDays: "",
                              }));
                            }
                          }}
                          className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink font-semibold"
                        />
                        {errors.cobrosMaxOfflineDays && (
                          <p className="w-full text-xs text-rose-600 dark:text-rose-400">
                            {errors.cobrosMaxOfflineDays}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!isCobrosWithoutPos && (
                  <>
                {/* Navegadores web autorizados */}
                <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-nx-ink block">
                      Cupo de navegadores (web)
                    </span>
                    <span className="text-xs text-nx-ink-2 block">
                      Número máximo de navegadores web autorizados para este
                      negocio.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    <label className="flex items-center gap-1.5 text-xs text-nx-ink-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isUnlimitedWebDevices}
                        onChange={(e) =>
                          setIsUnlimitedWebDevices(e.target.checked)
                        }
                        className="rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 w-3.5 h-3.5"
                      />
                      <span>Ilimitado</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      disabled={isUnlimitedWebDevices}
                      value={isUnlimitedWebDevices ? "" : maxWebDevices}
                      onChange={(e) => setMaxWebDevices(e.target.value)}
                      placeholder={isUnlimitedWebDevices ? "Sin límite" : "2"}
                      className={`w-20 h-8 px-2 rounded-lg border text-xs text-nx-ink font-semibold ${
                        isUnlimitedWebDevices
                          ? "bg-nx-surface-2 text-nx-ink-3 border-nx-border-strong"
                          : "bg-nx-surface border-nx-border-strong"
                      }`}
                    />
                  </div>
                </div>

                {/* Teléfonos (app móvil) */}
                <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-nx-ink block">
                      Cupo de teléfonos (app móvil)
                    </span>
                    <span className="text-xs text-nx-ink-2 block">
                      Con 0 la app móvil queda desactivada para este negocio.
                    </span>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <input
                      type="number"
                      min="0"
                      max="50"
                      value={maxMobileDevices}
                      onChange={(e) => setMaxMobileDevices(e.target.value)}
                      className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink font-semibold"
                    />
                  </div>
                </div>

                {/* Web admin básico */}
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-nx-ink block">
                      Acceso web admin básico
                    </span>
                    <span className="text-xs text-nx-ink-2 block">
                      Panel web para que el encargado gestione catálogo y
                      reportes.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={webAdminEnabled}
                    onClick={() => {
                      const next = !webAdminEnabled;
                      setWebAdminEnabled(next);
                      if (!next) setWebBillingEnabled(false);
                    }}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      webAdminEnabled ? "bg-purple-700" : "bg-nx-border-strong"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                        webAdminEnabled ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                {/* Facturación web */}
                <div className="p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-nx-ink block">
                        Facturación desde navegador web
                      </span>
                      <span className="text-xs text-nx-ink-2 block">
                        Permite cobrar y emitir comprobantes directamente desde
                        la web.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={webBillingEnabled}
                      disabled={!webAdminEnabled}
                      onClick={() => setWebBillingEnabled(!webBillingEnabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                        webBillingEnabled ? "bg-purple-700" : "bg-nx-border-strong"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                          webBillingEnabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {webBillingEnabled && (
                    <div className="pt-2 border-t border-nx-border max-w-xs text-xs">
                      <label className="block font-semibold text-nx-ink-2 mb-1">
                        Tarifa mensual facturación web (USD opcional)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={webBillingMonthlyUsd}
                        onChange={(e) =>
                          setWebBillingMonthlyUsd(e.target.value)
                        }
                        placeholder="Ej. 15.00"
                        className="w-full h-8 px-2 rounded-lg border border-nx-border-strong text-xs bg-nx-surface text-nx-ink"
                      />
                    </div>
                  )}
                </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════ */}
          {/* PASO 5: ENCARGADO Y RESUMEN */}
          {/* ═══════════════════════════════════════════════ */}
          {currentStep === 5 && (
            <div className="space-y-6">
              {/* Datos del primer encargado */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                  {isExistingGroupMode
                    ? "Acceso inicial a la sucursal"
                    : "Primer encargado del negocio"}
                </h3>

                {isExistingGroupMode && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        encargadoMode === "NEW"
                          ? "border-purple-600 bg-purple-50/40 dark:bg-purple-950/40"
                          : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                      }`}
                    >
                      <input
                        type="radio"
                        name="encargadoMode"
                        checked={encargadoMode === "NEW"}
                        onChange={() => {
                          setEncargadoMode("NEW");
                          setErrors((prev) => ({
                            ...prev,
                            managerUserId: "",
                          }));
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="text-xs font-semibold text-nx-ink block">
                          Crear encargado nuevo
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          Tendrá su propio usuario y contraseña para esta
                          sucursal.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        encargadoMode === "EXISTING"
                          ? "border-purple-600 bg-purple-50/40 dark:bg-purple-950/40"
                          : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                      }`}
                    >
                      <input
                        type="radio"
                        name="encargadoMode"
                        checked={encargadoMode === "EXISTING"}
                        onChange={() => {
                          setEncargadoMode("EXISTING");
                          setErrors((prev) => ({
                            ...prev,
                            encargadoName: "",
                            encargadoEmail: "",
                            encargadoPassword: "",
                          }));
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="text-xs font-semibold text-nx-ink block">
                          Dar acceso a un encargado del grupo
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          Reutiliza un encargado activo del grupo en esta
                          sucursal.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        encargadoMode === "OWNERS_ONLY"
                          ? "border-purple-600 bg-purple-50/40 dark:bg-purple-950/40"
                          : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2"
                      }`}
                    >
                      <input
                        type="radio"
                        name="encargadoMode"
                        checked={encargadoMode === "OWNERS_ONLY"}
                        onChange={() => {
                          setEncargadoMode("OWNERS_ONLY");
                          setErrors((prev) => ({
                            ...prev,
                            encargadoName: "",
                            encargadoEmail: "",
                            encargadoPassword: "",
                            managerUserId: "",
                          }));
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="text-xs font-semibold text-nx-ink block">
                          Solo los dueños del grupo
                        </span>
                        <span className="text-xs text-nx-ink-2 block mt-0.5">
                          Los dueños de{" "}
                          {selectedOrganization?.name ||
                            groupName.trim() ||
                            selectedStandaloneBusiness?.name ||
                            "el grupo"}{" "}
                          verán esta sucursal de inmediato.
                        </span>
                      </div>
                    </label>
                  </div>
                )}

                {!isExistingGroupMode || encargadoMode === "NEW" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Nombre completo *
                      </label>
                      <input
                        type="text"
                        value={encargadoName}
                        onChange={(e) => {
                          setEncargadoName(e.target.value);
                          if (errors.encargadoName) {
                            setErrors((prev) => ({
                              ...prev,
                              encargadoName: "",
                            }));
                          }
                        }}
                        placeholder="Ej. Carlos Mendoza"
                        className={`w-full h-9 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink ${
                          errors.encargadoName
                            ? "border-rose-400 ring-1 ring-rose-400"
                            : "border-nx-border-strong"
                        }`}
                      />
                      {errors.encargadoName && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                          {errors.encargadoName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Correo electrónico *
                      </label>
                      <input
                        type="email"
                        value={encargadoEmail}
                        onChange={(e) => {
                          setEncargadoEmail(e.target.value);
                          if (errors.encargadoEmail) {
                            setErrors((prev) => ({
                              ...prev,
                              encargadoEmail: "",
                            }));
                          }
                        }}
                        placeholder="carlos@demo.com"
                        className={`w-full h-9 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink ${
                          errors.encargadoEmail
                            ? "border-rose-400 ring-1 ring-rose-400"
                            : "border-nx-border-strong"
                        }`}
                      />
                      {errors.encargadoEmail && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                          {errors.encargadoEmail}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Contraseña temporal *
                      </label>
                      <input
                        type="password"
                        value={encargadoPassword}
                        onChange={(e) => {
                          setEncargadoPassword(e.target.value);
                          if (errors.encargadoPassword) {
                            setErrors((prev) => ({
                              ...prev,
                              encargadoPassword: "",
                            }));
                          }
                        }}
                        placeholder="Mínimo 6 caracteres"
                        className={`w-full h-9 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink ${
                          errors.encargadoPassword
                            ? "border-rose-400 ring-1 ring-rose-400"
                            : "border-nx-border-strong"
                        }`}
                      />
                      {errors.encargadoPassword && (
                        <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                          {errors.encargadoPassword}
                        </p>
                      )}
                    </div>
                  </div>
                ) : encargadoMode === "EXISTING" ? (
                  <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong space-y-2">
                    <label className="block text-xs font-semibold text-nx-ink-2">
                      Encargado del grupo *
                    </label>
                    {eligibleGroupManagers.length === 0 ? (
                      <p className="text-xs text-amber-800 dark:text-amber-200">
                        No hay encargados activos disponibles en las sucursales
                        de este grupo. Elegí crear un encargado nuevo o dejar
                        solo a los dueños.
                      </p>
                    ) : (
                      <select
                        value={selectedManagerUserId}
                        onChange={(e) => {
                          setSelectedManagerUserId(e.target.value);
                          if (errors.managerUserId) {
                            setErrors((prev) => ({
                              ...prev,
                              managerUserId: "",
                            }));
                          }
                        }}
                        className={`w-full h-9 px-3 rounded-lg border text-xs bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer ${
                          errors.managerUserId
                            ? "border-rose-400 ring-1 ring-rose-400"
                            : "border-nx-border-strong"
                        }`}
                      >
                        <option value="">Seleccioná un encargado...</option>
                        {eligibleGroupManagers.map((u) => {
                          const branchName = copySourceBranches.find(
                            (b) => b.id === u.businessId,
                          )?.name;
                          return (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.email})
                              {branchName ? ` · ${branchName}` : ""}
                            </option>
                          );
                        })}
                      </select>
                    )}
                    {errors.managerUserId && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        {errors.managerUserId}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2">
                    No se creará un usuario encargado nuevo. El dueño del grupo{" "}
                    <strong className="text-nx-ink">
                      {selectedOrganization?.name ||
                        groupName.trim() ||
                        selectedStandaloneBusiness?.name}
                    </strong>{" "}
                    verá esta sucursal de inmediato desde su selector.
                  </div>
                )}
              </div>

              {/* Resumen en líneas simples (sin cajas anidadas ni paneles de color) */}
              <div className="pt-4 border-t border-nx-border space-y-3">
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                  Resumen de la contratación
                </h3>

                <div className="divide-y divide-nx-border border border-nx-border-strong rounded-lg p-3.5 bg-nx-surface text-xs space-y-2">
                  {/* Línea 1: Negocio y tipo */}
                  <div className="flex items-center justify-between pb-2">
                    <span className="text-nx-ink-2">Negocio y rubro</span>
                    <span className="font-semibold text-nx-ink">
                      {name || "—"} · {selectedIndustry?.name || "General"}
                    </span>
                  </div>

                  {branchMode === "NEW_GROUP" && (
                    <div className="flex items-center justify-between py-2 gap-2">
                      <span className="text-nx-ink-2">Grupo</span>
                      <span className="font-semibold text-nx-ink text-right">
                        Se creará el grupo «{groupName.trim() || name.trim()}» ·
                        El encargado será dueño
                      </span>
                    </div>
                  )}

                  {isExistingGroupMode && (
                    <>
                      <div className="flex items-center justify-between py-2 gap-2">
                        <span className="text-nx-ink-2">Grupo</span>
                        <span className="font-semibold text-nx-ink text-right">
                          {selectedOrganization
                            ? `${selectedOrganization.name} (membresía independiente)`
                            : `Se creará el grupo «${groupName.trim() || selectedStandaloneBusiness?.name || "—"}»`}
                          <span className="block text-xs font-normal text-nx-ink-2">
                            El dueño del grupo verá esta sucursal
                          </span>
                        </span>
                      </div>

                      {!isCobrosWithoutPos && (
                      <div className="flex items-center justify-between py-2 gap-2">
                        <span className="text-nx-ink-2">Catálogo</span>
                        <span className="font-semibold text-nx-ink text-right">
                          {productsMode === "SHARED"
                            ? "Usar catálogo compartido del grupo"
                            : productsMode === "COPY_ONCE"
                              ? `Copiar una sola vez desde ${
                                  copySourceBranches.find(
                                    (b) => b.id === copySourceBusinessId,
                                  )?.name ||
                                  selectedStandaloneBusiness?.name ||
                                  "sucursal"
                                }`
                              : "Empezar sin productos"}
                          {productsMode === "SHARED" &&
                            !targetSharedCatalogEnabled &&
                            enableSharedCatalog && (
                              <span className="block text-xs font-medium text-purple-700 dark:text-purple-300">
                                Se activará el catálogo compartido del grupo
                              </span>
                            )}
                        </span>
                      </div>
                      )}
                    </>
                  )}

                  {/* Línea 2: Productos detallados (tarifa, cómo se cobra, prueba si aplica) */}
                  <div className="py-2 space-y-1.5">
                    <span className="text-nx-ink-2 block">
                      Productos seleccionados
                    </span>
                    <div className="space-y-1.5">
                      {hasPOS && (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-semibold text-nx-ink">
                            Sistema POS
                          </span>
                          <span className="text-nx-ink-2 text-right">
                            <span className="font-mono font-semibold">
                              ${Number(posMonthlyFee || 0).toFixed(2)}/mes
                            </span>
                            {" · "}Junto con la membresía
                          </span>
                        </div>
                      )}
                      {hasCarteraCobro && (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-semibold text-nx-ink">
                            Finanzas
                          </span>
                          <span className="text-nx-ink-2 text-right">
                            <span className="font-mono font-semibold">
                              ${Number(carteraMonthlyFee || 0).toFixed(2)}/mes
                            </span>
                            {" · "}Junto con la membresía
                            {carteraTrialEnabled &&
                              formatTrialEnd(carteraTrialDays) && (
                                <span className="text-amber-800 dark:text-amber-200 font-semibold">
                                  {" · "}Prueba gratis hasta{" "}
                                  {formatTrialEnd(carteraTrialDays)}
                                </span>
                              )}
                          </span>
                        </div>
                      )}
                      {hasDelivery && (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-semibold text-nx-ink">
                            Delivery
                          </span>
                          <span className="text-nx-ink-2 text-right">
                            <span className="font-mono font-semibold">
                              ${Number(deliveryMonthlyFee || 0).toFixed(2)}/mes
                            </span>
                            {" · "}Junto con la membresía
                            {deliveryTrialEnabled &&
                              formatTrialEnd(deliveryTrialDays) && (
                                <span className="text-amber-800 dark:text-amber-200 font-semibold">
                                  {" · "}Prueba gratis hasta{" "}
                                  {formatTrialEnd(deliveryTrialDays)}
                                </span>
                              )}
                          </span>
                        </div>
                      )}
                      {hasCitas && (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-semibold text-nx-ink">
                            Citas
                          </span>
                          <span className="text-nx-ink-2 text-right">
                            <span className="font-mono font-semibold">
                              ${Number(citasMonthlyFee || 0).toFixed(2)}/mes
                            </span>
                            {" · "}Junto con la membresía
                            {citasTrialEnabled &&
                              formatTrialEnd(citasTrialDays) && (
                                <span className="text-amber-800 dark:text-amber-200 font-semibold">
                                  {" · "}Prueba gratis hasta{" "}
                                  {formatTrialEnd(citasTrialDays)}
                                </span>
                              )}
                          </span>
                        </div>
                      )}
                      {hasPreventa && (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-semibold text-nx-ink">
                            Preventa ({parseInt(maxRouteSellers, 10) || 4}{" "}
                            vendedores)
                          </span>
                          <span className="text-nx-ink-2 text-right">
                            <span className="font-mono font-semibold">
                              ${Number(preventaMonthlyFee || 0).toFixed(2)}/mes
                            </span>
                            {" · "}
                            {preventaBillingMode === "OWN_PERIOD"
                              ? "Con su propia fecha"
                              : "Junto con la membresía"}
                            {preventaTrialEnabled &&
                              formatTrialEnd(preventaTrialDays) && (
                                <span className="text-amber-800 dark:text-amber-200 font-semibold">
                                  {" · "}Prueba gratis hasta{" "}
                                  {formatTrialEnd(preventaTrialDays)}
                                </span>
                              )}
                          </span>
                        </div>
                      )}
                      {hasCobros && (
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2 flex-wrap">
                            <span className="font-semibold text-nx-ink">
                              NEXOL Cobros ({getCobrosWizardVerticalLabel(cobrosVertical)})
                            </span>
                            <span className="text-nx-ink-2 text-right">
                              <span className="font-mono font-semibold">
                                ${Number(cobrosMonthlyFee || 0).toFixed(2)}/mes
                              </span>
                              {cobrosMonthlyFee.trim() === "" ? " (sin cuota fija)" : ""}
                              {" · "}Junto con la membresía
                            </span>
                          </div>
                          {cobrosMultiUnitEnabled && cobrosInitialUnits.length > 0 && (
                            <p className="text-xs text-nx-ink-2">
                              Unidades de cobro:{" "}
                              <span className="font-medium text-nx-ink">
                                {cobrosInitialUnits
                                  .map(
                                    (u) =>
                                      `${u.name.trim() || "Sin nombre"} (${u.receiptPrefix.trim().toUpperCase() || "—"})`,
                                  )
                                  .join(", ")}
                              </span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Línea 3: Forma de venta y pago */}
                  <div className="flex items-center justify-between py-2">
                    <span className="text-nx-ink-2">Forma de venta</span>
                    <span className="font-semibold text-nx-ink text-right">
                      {saleModality === "MEMBRESIA_MENSUAL"
                        ? startType === "TRIAL"
                          ? `Membresía mensual · Prueba gratis (${effectiveTrialHours}h)`
                          : `Membresía mensual · Primer mes pagado ($${Number(initialPaidAmount || totalMonthlyFee).toFixed(2)} USD)`
                        : `${SALE_MODALITY_LABELS[saleModality]} · ${
                            commercialPaymentType === "CREDITO"
                              ? `Crédito ${commercialInstallmentsCount} cuotas (Prima $${commercialDownPayment})`
                              : "Contado"
                          }`}
                    </span>
                  </div>

                  {/* Línea 4: Equipo entregado */}
                  {(saleModality === "COMBO_COMPLETO" ||
                    saleModality === "COMBO_PARCIAL") && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-nx-ink-2">Equipo entregado</span>
                      <span className="font-semibold text-nx-ink">
                        {saleModality === "COMBO_COMPLETO"
                          ? `${comboPieces.filter((p) => p.selected).length} piezas de combo`
                          : `${partialPieces.filter((p) => p.selected).length} piezas seleccionadas`}
                      </span>
                    </div>
                  )}

                  {/* Línea 5: Mantenimiento */}
                  {saleModality !== "MEMBRESIA_MENSUAL" && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-nx-ink-2">Mantenimiento</span>
                      <span className="font-semibold text-nx-ink">
                        {maintenanceFreeMonths} meses incluidos (luego C${" "}
                        {maintenanceMonthlyNio}/mes)
                      </span>
                    </div>
                  )}

                  {/* Línea 6: Primer encargado */}
                  <div className="flex items-center justify-between py-2 gap-2">
                    <span className="text-nx-ink-2">Acceso inicial</span>
                    <span className="font-semibold text-nx-ink text-right">
                      {isExistingGroupMode && encargadoMode === "OWNERS_ONLY"
                        ? "Solo dueños del grupo"
                        : isExistingGroupMode && encargadoMode === "EXISTING"
                          ? (() => {
                              const mgr = eligibleGroupManagers.find(
                                (u) => u.id === selectedManagerUserId,
                              );
                              return mgr
                                ? `${mgr.name} (${mgr.email})`
                                : "Encargado del grupo";
                            })()
                          : `${encargadoName.trim() || "—"} (${encargadoEmail.trim() || "—"})`}
                    </span>
                  </div>

                  {/* Línea 7: Total */}
                  <div className="flex items-center justify-between pt-2 border-t border-nx-border">
                    <span className="text-xs font-bold text-nx-ink">
                      {saleModality === "MEMBRESIA_MENSUAL"
                        ? "Total mensual estimado"
                        : "Total acordado de la venta"}
                    </span>
                    <span className="text-sm font-black text-purple-900 dark:text-purple-200 font-mono">
                      {saleModality === "MEMBRESIA_MENSUAL"
                        ? `$${totalMonthlyFee.toFixed(2)} USD / mes`
                        : `${commercialCurrency === "USD" ? "$" : "C$"} ${Number(commercialTotalPrice).toFixed(2)}`}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
