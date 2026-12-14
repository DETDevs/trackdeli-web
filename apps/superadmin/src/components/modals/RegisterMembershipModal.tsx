import React, { useState, useEffect, useMemo, useRef } from 'react';
import { format } from 'date-fns';
import {
  FilePdf,
  UploadSimple,
  X,
  ArrowRight,
  ArrowLeft,
  Motorcycle,
  Receipt,
  Wallet,
  CalendarBlank,
  Check,
  Money,
  Gift,
  Warning,
  Info,
  CircleNotch,
} from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import {
  useCreateMembership,
  useBusinessMemberships,
  useMembershipPreview,
  isAutoInitialMembership,
  PaymentMethod,
  MembershipKind,
  MembershipStartMode,
  MembershipItem,
} from '../../hooks/useMemberships';
import {
  useBusinessProducts,
  BusinessProductType,
  ProductBillingMode,
  getProductShortLabel,
} from '../../hooks/useBusinessProducts';
import { BusinessType, UpcomingChargeItem } from '../../hooks/useBusinesses';
import { getApiErrorMessage } from '../../hooks/useCommercial';
import {
  parseDateClean,
  formatDateClean,
  calculateDueDateFromAnchor,
  getMembershipPeriodDates,
} from '../../utils/membershipDates';

interface RegisterMembershipModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  businessType?: BusinessType;
  initialSelectedProductType?: BusinessProductType;
  upcomingCharges?: UpcomingChargeItem[];
}

type Step = 'scope' | 'type' | 'period' | 'payment' | 'confirm';
type PaymentScope = 'MEMBERSHIP' | BusinessProductType;

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  TRANSFERENCIA: 'Transferencia bancaria',
  EFECTIVO: 'Efectivo',
  PAYPAL: 'PayPal',
  BINANCE: 'Binance',
  OTRO: 'Otro',
};

const TRIAL_DAY_OPTIONS = [7, 15, 30];

/** Un período que empieza más allá de esto se considera adelantado y pide confirmación. */
const FAR_FUTURE_DAYS = 31;

const SERVICE_NOTE = 'Disponible cuando se actualice el API (ticket 252b).';

function toNoon(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((toNoon(to).getTime() - toNoon(from).getTime()) / 86_400_000);
}

/**
 * Replica la regla que usa HOY el API en createMembership para mostrar el período
 * antes de guardar: encadena al último registro (incluidos los anulados, porque el API
 * actual todavía no los excluye) y ignora la fecha que mande la web.
 * Solo se usa mientras el endpoint de preview no exista.
 */
function estimateWithCurrentApiRule(
  memberships: MembershipItem[],
  anchorDay: number | null,
  paidAtStr: string
) {
  if (memberships.length === 0) {
    const start = parseDateClean(paidAtStr) ?? toNoon(new Date());
    const anchor = anchorDay ?? start.getDate();
    return {
      start,
      end: calculateDueDateFromAnchor(start, anchor),
      anchor,
      latest: null as MembershipItem | null,
      chainedOnCancelled: false,
    };
  }

  const latest = [...memberships].sort((a, b) => {
    const ea = parseDateClean(a.endDate)?.getTime() ?? 0;
    const eb = parseDateClean(b.endDate)?.getTime() ?? 0;
    return eb - ea;
  })[0];

  const latestStart = parseDateClean(latest.startDate) ?? toNoon(new Date());
  const anchor = anchorDay ?? latestStart.getDate();
  const start = calculateDueDateFromAnchor(latestStart, anchor);
  const end = calculateDueDateFromAnchor(start, anchor);

  return {
    start,
    end,
    anchor,
    latest,
    chainedOnCancelled: latest.status === 'CANCELLED',
  };
}

export const RegisterMembershipModal: React.FC<RegisterMembershipModalProps> = ({
  isOpen,
  onClose,
  businessId,
  businessName,
  businessType,
  initialSelectedProductType,
  upcomingCharges = [],
}) => {
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [selectedScope, setSelectedScope] = useState<PaymentScope | null>(null);
  const [step, setStep] = useState<Step>('type');
  const [kind, setKind] = useState<MembershipKind | null>(null);
  const [startMode, setStartMode] = useState<MembershipStartMode>('CONTINUE');
  const [customStart, setCustomStart] = useState(todayStr);
  const [trialDays, setTrialDays] = useState<number>(15);
  const [customTrialDays, setCustomTrialDays] = useState('');
  const [confirmUnusualPeriod, setConfirmUnusualPeriod] = useState(false);

  const [amount, setAmount] = useState<string>('');
  const [currency, setCurrency] = useState('USD');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TRANSFERENCIA');
  const [paidAt, setPaidAt] = useState(todayStr);
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const initializedOpenRef = useRef(false);

  const { data: productsData, isLoading: isLoadingProducts } = useBusinessProducts(businessId);
  const { data: memberships = [] } = useBusinessMemberships(businessId);
  const createMembershipMutation = useCreateMembership();

  const businessMemberships = useMemo(
    () => memberships.filter((m) => !m.productType),
    [memberships]
  );

  const anchorDay = useMemo(() => {
    const withAnchor = businessMemberships.find((m) => m.billing_anchor_day);
    return withAnchor?.billing_anchor_day ?? null;
  }, [businessMemberships]);

  const effectiveTrialDays = useMemo(() => {
    if (customTrialDays.trim()) {
      const n = parseInt(customTrialDays, 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    return trialDays;
  }, [customTrialDays, trialDays]);

  const availableProducts = useMemo(() => {
    if (!productsData?.products) return [];
    const list: Array<{
      id: string;
      productType: BusinessProductType;
      name: string;
      subtitle: string;
      fee: number | null;
      icon: React.ReactNode;
      activeColor: string;
      isCurrentlyActive: boolean;
      billingMode: ProductBillingMode;
      isTrial: boolean;
      trialEndsAt: string | null;
      ownBillingAnchorDay: number | null;
      ownDueDate: string | null;
      ownStatus: string | null;
      isContractedOwnPeriod: boolean;
    }> = [];

    const checkContractedOwn = (sub: any) =>
      (sub?.billingMode === 'OWN_PERIOD' || Boolean(sub?.isTrial || sub?.billing?.isTrial)) &&
      (sub?.status === 'ACTIVE' ||
        (Boolean(sub?.activatedAt) &&
          !sub?.deactivatedAt &&
          Boolean(sub?.billing?.dueDate || sub?.billing?.trialEndsAt)));

    if (businessType !== 'EMPRESA_RIDERS' && productsData.products.DELIVERY?.id) {
      const sub = productsData.products.DELIVERY;
      const fee = sub.deliveryMonthlyFee;
      list.push({
        id: sub.id!,
        productType: 'DELIVERY',
        name: 'Delivery',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <Motorcycle size={18} weight="duotone" className="text-amber-600 dark:text-amber-300 shrink-0" />,
        activeColor: 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/40 ring-1 ring-amber-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: sub.billingMode || 'WITH_MEMBERSHIP',
        isTrial: Boolean(sub.isTrial || sub.billing?.isTrial),
        trialEndsAt: sub.trialEndsAt || sub.billing?.trialEndsAt || null,
        ownBillingAnchorDay: sub.billing?.billingAnchorDay ?? sub.ownBillingAnchorDay ?? null,
        ownDueDate: sub.billing?.dueDate || sub.ownPeriodEnd || null,
        ownStatus: sub.billing?.status ?? null,
        isContractedOwnPeriod: checkContractedOwn(sub),
      });
    }

    if (productsData.products.POS?.id) {
      const sub = productsData.products.POS;
      const fee = sub.posMonthlyFee;
      list.push({
        id: sub.id!,
        productType: 'POS',
        name: 'Sistema POS',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <Receipt size={18} weight="duotone" className="text-purple-600 dark:text-purple-300 shrink-0" />,
        activeColor: 'border-purple-500 bg-purple-50/50 dark:bg-purple-950/40 ring-1 ring-purple-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: 'WITH_MEMBERSHIP',
        isTrial: false,
        trialEndsAt: null,
        ownBillingAnchorDay: null,
        ownDueDate: null,
        ownStatus: null,
        isContractedOwnPeriod: false,
      });
    }

    if (productsData.products.CARTERA_COBRO?.id) {
      const sub = productsData.products.CARTERA_COBRO;
      const fee = sub.carteraMonthlyFee;
      list.push({
        id: sub.id!,
        productType: 'CARTERA_COBRO',
        name: 'Finanzas',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <Wallet size={18} weight="duotone" className="text-emerald-600 dark:text-emerald-400 shrink-0" />,
        activeColor: 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 ring-1 ring-emerald-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: sub.billingMode || 'WITH_MEMBERSHIP',
        isTrial: Boolean(sub.isTrial || sub.billing?.isTrial),
        trialEndsAt: sub.trialEndsAt || sub.billing?.trialEndsAt || null,
        ownBillingAnchorDay: sub.billing?.billingAnchorDay ?? sub.ownBillingAnchorDay ?? null,
        ownDueDate: sub.billing?.dueDate || sub.ownPeriodEnd || null,
        ownStatus: sub.billing?.status ?? null,
        isContractedOwnPeriod: checkContractedOwn(sub),
      });
    }

    if (productsData.products.CITAS?.id) {
      const sub = productsData.products.CITAS;
      const fee = sub.citasMonthlyFee;
      list.push({
        id: sub.id!,
        productType: 'CITAS',
        name: 'Citas',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <CalendarBlank size={18} weight="duotone" className="text-sky-600 shrink-0" />,
        activeColor: 'border-sky-500 bg-sky-50/50 ring-1 ring-sky-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: sub.billingMode || 'WITH_MEMBERSHIP',
        isTrial: Boolean(sub.isTrial || sub.billing?.isTrial),
        trialEndsAt: sub.trialEndsAt || sub.billing?.trialEndsAt || null,
        ownBillingAnchorDay: sub.billing?.billingAnchorDay ?? sub.ownBillingAnchorDay ?? null,
        ownDueDate: sub.billing?.dueDate || sub.ownPeriodEnd || null,
        ownStatus: sub.billing?.status ?? null,
        isContractedOwnPeriod: checkContractedOwn(sub),
      });
    }

    if (productsData.products.PREVENTA?.id) {
      const sub = productsData.products.PREVENTA;
      const fee = sub.preventaMonthlyFee ?? 30;
      list.push({
        id: sub.id!,
        productType: 'PREVENTA',
        name: 'Preventa',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <Receipt size={18} weight="duotone" className="text-indigo-600 dark:text-indigo-300 shrink-0" />,
        activeColor: 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40 ring-1 ring-indigo-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: sub.billingMode || 'WITH_MEMBERSHIP',
        isTrial: Boolean(sub.isTrial || sub.billing?.isTrial),
        trialEndsAt: sub.trialEndsAt || sub.billing?.trialEndsAt || null,
        ownBillingAnchorDay: sub.billing?.billingAnchorDay ?? sub.ownBillingAnchorDay ?? null,
        ownDueDate: sub.billing?.dueDate || sub.ownPeriodEnd || null,
        ownStatus: sub.billing?.status ?? null,
        isContractedOwnPeriod: checkContractedOwn(sub),
      });
    }

    if (productsData.products.COBROS?.id) {
      const sub = productsData.products.COBROS;
      const fee = sub.cobrosMonthlyFee;
      list.push({
        id: sub.id!,
        productType: 'COBROS',
        name: 'NEXOL Cobros',
        subtitle: fee ? `$${Number(fee).toFixed(2)}/mes` : 'Sin cuota fija',
        fee: fee ? Number(fee) : null,
        icon: <Receipt size={18} weight="duotone" className="text-teal-600 dark:text-teal-300 shrink-0" />,
        activeColor: 'border-teal-500 bg-teal-50/50 dark:bg-teal-950/40 ring-1 ring-teal-500/30',
        isCurrentlyActive: sub.status === 'ACTIVE',
        billingMode: sub.billingMode || 'WITH_MEMBERSHIP',
        isTrial: Boolean(sub.isTrial || sub.billing?.isTrial),
        trialEndsAt: sub.trialEndsAt || sub.billing?.trialEndsAt || null,
        ownBillingAnchorDay: sub.billing?.billingAnchorDay ?? sub.ownBillingAnchorDay ?? null,
        ownDueDate: sub.billing?.dueDate || sub.ownPeriodEnd || null,
        ownStatus: sub.billing?.status ?? null,
        isContractedOwnPeriod: checkContractedOwn(sub),
      });
    }

    return list;
  }, [productsData, businessType]);

  const ownPeriodProducts = useMemo(
    () => availableProducts.filter((p) => p.isContractedOwnPeriod),
    [availableProducts]
  );
  const withMembershipProducts = useMemo(
    () => availableProducts.filter((p) => p.billingMode !== 'OWN_PERIOD'),
    [availableProducts]
  );

  const hasOwnPeriodProducts = ownPeriodProducts.length > 0;
  const activeOwnProduct = useMemo(
    () =>
      selectedScope && selectedScope !== 'MEMBERSHIP'
        ? ownPeriodProducts.find((p) => p.productType === selectedScope) ?? null
        : null,
    [selectedScope, ownPeriodProducts]
  );
  const activeProductScope: BusinessProductType | undefined = activeOwnProduct?.productType;

  // 328b: Si se pidió preseleccionar un producto que no está en availableProducts, avisar y no caer en silencio a otro
  const missingInitialProduct = useMemo(() => {
    if (!isOpen || !initialSelectedProductType || isLoadingProducts || !productsData?.products) {
      return null;
    }
    const found = availableProducts.find((p) => p.productType === initialSelectedProductType);
    return found ? null : initialSelectedProductType;
  }, [isOpen, initialSelectedProductType, isLoadingProducts, productsData, availableProducts]);

  const previewParams = useMemo(
    () => ({
      type: kind ?? 'PAID',
      startMode: kind === 'TRIAL' ? ('TODAY' as MembershipStartMode) : startMode,
      startDate: startMode === 'CUSTOM' && kind !== 'TRIAL' ? customStart : undefined,
      trialDays: kind === 'TRIAL' ? effectiveTrialDays : undefined,
      productType: activeProductScope,
    }),
    [kind, startMode, customStart, effectiveTrialDays, activeProductScope]
  );

  const {
    isCheckingSupport: checkingSupport,
    supported: canUseNewContract,
    preview,
    isLoadingPreview,
    previewError,
  } = useMembershipPreview(businessId, previewParams, isOpen && !missingInitialProduct);

  const calculateSuggestedAmount = (productIds: string[], curr: string): string => {
    if (curr !== 'USD' || productIds.length === 0) return '';
    const selected = availableProducts.filter((p) => productIds.includes(p.id));
    const sumFees = selected.reduce((acc, p) => acc + (p.fee ? Number(p.fee) : 0), 0);
    return sumFees > 0 ? sumFees.toFixed(2) : '';
  };

  // Reinicio al abrir
  useEffect(() => {
    if (!isOpen) {
      initializedOpenRef.current = false;
      return;
    }
    initializedOpenRef.current = false;
    setIdempotencyKey(crypto.randomUUID());
    setSubmitError(null);
    setKind(null);
    setStartMode('CONTINUE');
    setCustomStart(todayStr);
    setTrialDays(15);
    setCustomTrialDays('');
    setConfirmUnusualPeriod(false);
    setCurrency('USD');
    setPaymentMethod('TRANSFERENCIA');
    setPaidAt(todayStr);
    setNotes('');
    setFile(null);
    setPreviewUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Configurar paso inicial y preselección según productos cargados (una sola vez por apertura)
  useEffect(() => {
    if (!isOpen || isLoadingProducts || !productsData?.products || initializedOpenRef.current) return;
    initializedOpenRef.current = true;

    if (initialSelectedProductType) {
      const target = availableProducts.find((p) => p.productType === initialSelectedProductType);
      if (!target) {
        // Nunca caer en silencio a otro producto
        setSelectedProductIds([]);
        setAmount('');
        setSelectedScope(null);
        setStep(hasOwnPeriodProducts ? 'scope' : 'type');
        return;
      }

      if (target.isContractedOwnPeriod) {
        setSelectedScope(target.productType);
        setStep('scope');
        setSelectedProductIds([target.id]);
        setAmount(target.fee ? Number(target.fee).toFixed(2) : '');
        return;
      }

      setSelectedScope('MEMBERSHIP');
      setStep(hasOwnPeriodProducts ? 'scope' : 'type');
      setSelectedProductIds([target.id]);
      setAmount(calculateSuggestedAmount([target.id], 'USD'));
      return;
    }

    if (hasOwnPeriodProducts) {
      setSelectedScope(null);
      setStep('scope');
    } else {
      setSelectedScope('MEMBERSHIP');
      setStep('type');
    }

    const alreadyActive = withMembershipProducts.filter((p) => p.isCurrentlyActive);
    const initialIds = alreadyActive.map((p) => p.id);
    setSelectedProductIds(initialIds);
    setAmount(calculateSuggestedAmount(initialIds, 'USD'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isLoadingProducts, productsData, initialSelectedProductType, hasOwnPeriodProducts]);

  // Sincronizar productos y monto sugerido al cambiar "¿Qué se paga?"
  const handleSelectScope = (scope: PaymentScope) => {
    setSelectedScope(scope);
    setSubmitError(null);
    if (scope === 'MEMBERSHIP') {
      const activeIds = withMembershipProducts.filter((p) => p.isCurrentlyActive).map((p) => p.id);
      setSelectedProductIds(activeIds);
      if (currency === 'USD') {
        const memCharge = upcomingCharges.find((c) => c.scope === 'MEMBERSHIP' && c.currency === 'USD');
        if (memCharge && memCharge.amount > 0) {
          setAmount(memCharge.amount.toFixed(2));
        } else {
          setAmount(calculateSuggestedAmount(activeIds, 'USD'));
        }
      }
      return;
    }

    const target = ownPeriodProducts.find((p) => p.productType === scope);
    if (target) {
      setSelectedProductIds([target.id]);
      if (currency === 'USD') {
        setAmount(target.fee ? Number(target.fee).toFixed(2) : '');
      }
    }
  };

  // Si cambia el período o el concepto, la confirmación anterior ya no aplica
  useEffect(() => {
    setConfirmUnusualPeriod(false);
  }, [selectedScope, kind, startMode, customStart, effectiveTrialDays]);

  // Cuando el API devuelve suggestedAmount para un producto OWN_PERIOD, sincronizarlo si aún está vacío
  useEffect(() => {
    if (
      activeOwnProduct &&
      currency === 'USD' &&
      !amount &&
      preview?.suggestedAmount &&
      preview.suggestedAmount > 0
    ) {
      setAmount(Number(preview.suggestedAmount).toFixed(2));
    }
  }, [activeOwnProduct, currency, amount, preview?.suggestedAmount]);

  const toggleProduct = (id: string) => {
    const next = selectedProductIds.includes(id)
      ? selectedProductIds.filter((p) => p !== id)
      : [...selectedProductIds, id];
    setSelectedProductIds(next);
    if (currency === 'USD') setAmount(calculateSuggestedAmount(next, 'USD'));
  };

  const handleCurrencyChange = (newCurrency: string) => {
    setCurrency(newCurrency);
    setAmount(newCurrency === 'USD' ? calculateSuggestedAmount(selectedProductIds, 'USD') : '');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      setFile(selected);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(selected.type.startsWith('image/') ? URL.createObjectURL(selected) : null);
    }
  };

  const removeFile = () => {
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  // ---------------------------------------------------------------------------
  // Período que se va a guardar
  // ---------------------------------------------------------------------------
  const targetAnchorDay = activeOwnProduct ? activeOwnProduct.ownBillingAnchorDay : anchorDay;
  const targetLabel = activeOwnProduct ? activeOwnProduct.name : 'la membresía';

  const estimate = useMemo(
    () => estimateWithCurrentApiRule(businessMemberships, anchorDay, paidAt),
    [businessMemberships, anchorDay, paidAt]
  );

  const period = useMemo(() => {
    if (canUseNewContract) {
      if (!preview) return null;
      const overlapWarning =
        preview.overlapWarning ||
        (preview.warningCodes?.includes('PERIOD_ALREADY_COVERED') ||
        preview.warnings?.includes('PERIOD_ALREADY_COVERED')
          ? {
              code: 'PERIOD_ALREADY_COVERED' as const,
              message:
                preview.warningMessages?.[0] ||
                'Ya hay un pago válido que cubre este período.',
              suggestedStartDate: '',
              overlappingPaymentIds: [],
            }
          : null);
      const filteredWarnings = (preview.warnings ?? []).filter(
        (w) => w !== 'PERIOD_ALREADY_COVERED'
      );
      return {
        start: parseDateClean(preview.startDate),
        end: parseDateClean(preview.endDate),
        anchor: preview.anchorDay,
        anchorChanges: Boolean(preview.willChangeAnchor ?? preview.anchorChanges),
        previousAnchor: preview.currentAnchorDay ?? preview.previousAnchorDay ?? targetAnchorDay,
        warnings: filteredWarnings,
        overlapWarning,
        isTrialConversion: Boolean(preview.isTrialConversion),
        postTrialBillingMode: preview.postTrialBillingMode ?? null,
        source: 'api' as const,
      };
    }
    if (activeOwnProduct || kind === 'TRIAL' || startMode !== 'CONTINUE') return null;
    return {
      start: estimate.start,
      end: estimate.end,
      anchor: estimate.anchor,
      anchorChanges: false,
      previousAnchor: anchorDay,
      warnings: [] as string[],
      overlapWarning: null,
      isTrialConversion: false,
      postTrialBillingMode: null,
      source: 'estimate' as const,
    };
  }, [canUseNewContract, preview, kind, startMode, estimate, anchorDay, targetAnchorDay, activeOwnProduct]);

  const today = toNoon(new Date());
  const daysUntilStart = period?.start ? daysBetween(today, period.start) : 0;
  const startsFarAhead = kind === 'PAID' && daysUntilStart > FAR_FUTURE_DAYS;
  const chainsOnCancelled =
    !canUseNewContract && kind === 'PAID' && startMode === 'CONTINUE' && estimate.chainedOnCancelled;
  const needsUnusualConfirm = startsFarAhead || chainsOnCancelled;

  // Solo avisa si el registro automático del alta es lo único vigente (caso típico: prueba registrada como pago)
  const autoInitial = useMemo(() => {
    if (activeOwnProduct) return null;
    const active = businessMemberships.filter((m) => m.status !== 'CANCELLED');
    if (active.length !== 1) return null;
    return isAutoInitialMembership(active[0]) ? active[0] : null;
  }, [businessMemberships, activeOwnProduct]);

  const latestActive = useMemo(() => {
    const active = businessMemberships.filter((m) => m.status !== 'CANCELLED');
    if (active.length === 0) return null;
    return [...active].sort(
      (a, b) =>
        (parseDateClean(b.endDate)?.getTime() ?? 0) - (parseDateClean(a.endDate)?.getTime() ?? 0)
    )[0];
  }, [businessMemberships]);

  const membershipChargeSummary = useMemo(() => {
    const charge = upcomingCharges.find((c) => c.scope === 'MEMBERSHIP');
    const activeNames = withMembershipProducts
      .filter((p) => p.isCurrentlyActive)
      .map((p) => p.name);
    const amountVal =
      charge?.amount ??
      (withMembershipProducts
        .filter((p) => p.isCurrentlyActive)
        .reduce((acc, p) => acc + (p.fee ? Number(p.fee) : 0), 0) ||
        (latestActive?.amount ? Number(latestActive.amount) : 0));
    const dueDateStr = charge?.dueDate || latestActive?.endDate || null;
    return {
      productsLabel: activeNames.length > 0 ? activeNames.join(', ') : 'Membresía del negocio',
      amount: amountVal,
      currency: charge?.currency || 'USD',
      dueFormatted: dueDateStr ? formatDateClean(dueDateStr) : null,
      anchorDay: charge?.billingAnchorDay ?? anchorDay,
    };
  }, [upcomingCharges, withMembershipProducts, latestActive, anchorDay]);

  // ---------------------------------------------------------------------------
  // Navegación
  // ---------------------------------------------------------------------------
  const steps: Array<{ key: Step; label: string }> = [
    ...(hasOwnPeriodProducts ? [{ key: 'scope' as Step, label: 'Qué se paga' }] : []),
    ...(kind === 'TRIAL'
      ? [
          { key: 'type' as Step, label: 'Tipo' },
          { key: 'period' as Step, label: 'Período' },
          { key: 'confirm' as Step, label: 'Confirmar' },
        ]
      : [
          { key: 'type' as Step, label: 'Tipo' },
          { key: 'period' as Step, label: 'Período' },
          { key: 'payment' as Step, label: 'Pago' },
          { key: 'confirm' as Step, label: 'Confirmar' },
        ]),
  ];
  const stepIndex = steps.findIndex((s) => s.key === step);

  const isZeroAllowedTrialConversion = Boolean(
    period?.isTrialConversion && period?.postTrialBillingMode === 'WITH_MEMBERSHIP'
  );
  const numAmount = parseFloat(amount);
  const paymentValid =
    kind === 'TRIAL' ||
    (isZeroAllowedTrialConversion
      ? !isNaN(numAmount) && numAmount >= 0 && !!paidAt
      : !isNaN(numAmount) && numAmount > 0 && !!paidAt);

  const periodValid =
    !!period &&
    !!period.start &&
    !!period.end &&
    !previewError &&
    (kind !== 'TRIAL' || effectiveTrialDays > 0) &&
    (startMode !== 'CUSTOM' || !!customStart) &&
    (!needsUnusualConfirm || confirmUnusualPeriod);

  const canGoNext =
    !missingInitialProduct &&
    ((step === 'scope' && selectedScope !== null) ||
      (step === 'type' && kind !== null) ||
      (step === 'period' && periodValid) ||
      (step === 'payment' && paymentValid));

  const goNext = () => {
    if (!canGoNext) return;
    const next = steps[stepIndex + 1];
    if (next) setStep(next.key);
  };

  const goBack = () => {
    const prev = steps[stepIndex - 1];
    if (prev) setStep(prev.key);
  };

  const isSubmitting = createMembershipMutation.isPending;

  const handleSubmit = () => {
    if (
      missingInitialProduct ||
      !kind ||
      !period?.start ||
      !period?.end ||
      !periodValid ||
      !paymentValid ||
      isSubmitting
    ) {
      return;
    }

    setSubmitError(null);
    const productIds = activeOwnProduct
      ? [activeOwnProduct.id]
      : selectedProductIds.length > 0
      ? selectedProductIds
      : undefined;
    const paidAtIso = paidAt ? new Date(paidAt).toISOString() : new Date().toISOString();

    if (canUseNewContract) {
      createMembershipMutation.mutate(
        {
          businessId,
          productType: activeProductScope,
          type: kind,
          startMode: kind === 'TRIAL' ? 'TODAY' : startMode,
          startDate:
            kind !== 'TRIAL' && startMode === 'CUSTOM'
              ? new Date(customStart).toISOString()
              : period.start.toISOString(),
          endDate: period.end.toISOString(),
          trialDays: kind === 'TRIAL' ? effectiveTrialDays : undefined,
          amount: kind === 'TRIAL' ? 0 : numAmount,
          currency: kind === 'TRIAL' ? 'USD' : currency,
          paymentMethod: kind === 'TRIAL' ? undefined : paymentMethod,
          paidAt: kind === 'TRIAL' ? undefined : paidAtIso,
          notes: notes.trim() || undefined,
          file: kind === 'TRIAL' ? null : file,
          businessProductSubscriptionIds: productIds,
          idempotencyKey,
        },
        {
          onSuccess: () => onClose(),
          onError: (err: any) => {
            setSubmitError(getApiErrorMessage(err, 'No se pudo registrar el pago.'));
          },
        }
      );
      return;
    }

    // API actual: solo pagos y solo renovación encadenada (no se manda ningún campo que el API descarte)
    if (kind !== 'PAID' || startMode !== 'CONTINUE') return;
    createMembershipMutation.mutate(
      {
        businessId,
        startDate: period.start.toISOString(),
        endDate: period.end.toISOString(),
        amount: numAmount,
        currency,
        paymentMethod,
        paidAt: paidAtIso,
        notes: notes.trim() || undefined,
        file,
        businessProductSubscriptionIds: productIds,
        idempotencyKey,
      },
      {
        onSuccess: () => onClose(),
        onError: (err: any) => {
          setSubmitError(getApiErrorMessage(err, 'No se pudo registrar el pago.'));
        },
      }
    );
  };

  const selectedProducts = availableProducts.filter((p) => selectedProductIds.includes(p.id));
  const amountLabel =
    !isNaN(numAmount) && numAmount > 0
      ? `${currency === 'NIO' ? 'C$' : '$'}${numAmount.toFixed(2)}`
      : '';

  const submitLabel =
    kind === 'TRIAL'
      ? `Registrar prueba gratis de ${effectiveTrialDays} ${effectiveTrialDays === 1 ? 'día' : 'días'}`
      : `Registrar pago de ${amountLabel || '—'}`;

  const periodText =
    period?.start && period?.end
      ? `del ${formatDateClean(period.start)} al ${formatDateClean(period.end)}`
      : '';

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  const footer = (
    <div className="flex items-center justify-between gap-3">
      {stepIndex > 0 ? (
        <button
          type="button"
          onClick={goBack}
          disabled={isSubmitting}
          className="h-11 min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          <ArrowLeft size={14} />
          Atrás
        </button>
      ) : (
        <button
          type="button"
          onClick={onClose}
          className="h-11 min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
        >
          Cancelar
        </button>
      )}

      {step === 'confirm' ? (
        <button
          id="btn-submit-membership-payment"
          data-testid="btn-submit-membership-payment"
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting || !periodValid || !paymentValid || Boolean(missingInitialProduct)}
          className="h-11 min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <CircleNotch size={14} className="animate-spin" />
              Registrando...
            </>
          ) : (
            <>
              <Check size={14} weight="bold" />
              {submitLabel}
            </>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={goNext}
          disabled={!canGoNext}
          className="h-11 min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-colors cursor-pointer"
        >
          Siguiente
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Registrar membresía"
      subtitle={`Negocio: ${businessName}`}
      maxWidth="max-w-lg"
      footer={footer}
    >
      <div className="space-y-5">
        {/* Indicador de pasos */}
        <ol className="flex items-center gap-2" aria-label="Pasos">
          {steps.map((s, i) => {
            const done = i < stepIndex;
            const current = i === stepIndex;
            return (
              <li key={s.key} className="flex-1 min-w-0">
                <div
                  className={`h-1.5 rounded-full ${
                    done || current ? 'bg-nx-btn-primary-bg' : 'bg-nx-border-strong'
                  }`}
                />
                <span
                  className={`mt-1.5 block text-xs truncate ${
                    current ? 'font-semibold text-nx-ink' : 'text-nx-ink-2'
                  }`}
                >
                  {i + 1}. {s.label}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Aviso si se pidió preseleccionar un producto que no está contratado (nunca caer en silencio) */}
        {missingInitialProduct && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200 text-xs flex items-start gap-2.5"
          >
            <Warning size={18} weight="fill" className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              El producto <strong>{getProductShortLabel(missingInitialProduct)}</strong> todavía no
              está agregado en este negocio. Agregalo primero desde{' '}
              <strong>Productos contratados</strong> antes de registrar un pago.
            </p>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200 text-xs flex items-start gap-2.5"
          >
            <Warning size={18} weight="fill" className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{submitError}</p>
          </div>
        )}

        {/* ================= PASO 0 (SI HAY PRODUCTOS CON FECHA PROPIA): QUÉ SE PAGA ================= */}
        {step === 'scope' && hasOwnPeriodProducts && !missingInitialProduct && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-nx-ink">¿Qué se paga?</p>
            <p className="text-xs text-nx-ink-2">
              Elegí si el pago corresponde a la membresía del negocio o a un producto con fecha de cobro propia.
            </p>

            <div className="space-y-2.5">
              {/* Opción 1: Membresía del negocio */}
              <button
                type="button"
                role="radio"
                aria-checked={selectedScope === 'MEMBERSHIP'}
                onClick={() => handleSelectScope('MEMBERSHIP')}
                className={`w-full min-h-[44px] p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-all cursor-pointer ${
                  selectedScope === 'MEMBERSHIP'
                    ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2'
                    : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-nx-ink">Membresía</span>
                    <span className="text-xs text-nx-ink-2">
                      ({membershipChargeSummary.productsLabel})
                    </span>
                  </div>
                  <p className="text-xs text-nx-ink-2">
                    {membershipChargeSummary.dueFormatted
                      ? `Vence ${membershipChargeSummary.dueFormatted}`
                      : 'Sin vencimiento registrado'}
                    {membershipChargeSummary.anchorDay
                      ? ` · Cobro el ${membershipChargeSummary.anchorDay}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  {membershipChargeSummary.amount > 0 && (
                    <span className="text-sm font-semibold text-nx-ink font-mono">
                      {membershipChargeSummary.currency === 'NIO'
                        ? `C$${membershipChargeSummary.amount.toFixed(2)}`
                        : `$${membershipChargeSummary.amount.toFixed(2)}`}
                    </span>
                  )}
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      selectedScope === 'MEMBERSHIP' ? 'border-nx-ink' : 'border-nx-border-strong'
                    }`}
                  >
                    {selectedScope === 'MEMBERSHIP' && (
                      <span className="w-2 h-2 rounded-full bg-nx-btn-primary-bg" />
                    )}
                  </span>
                </div>
              </button>

              {/* Opciones de productos OWN_PERIOD */}
              {ownPeriodProducts.map((prod) => {
                const isSelected = selectedScope === prod.productType;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectScope(prod.productType)}
                    className={`w-full min-h-[44px] p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2'
                        : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-nx-ink">{prod.name}</span>
                        {prod.isTrial ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60">
                            En prueba
                          </span>
                        ) : (
                          <span className="text-xs text-nx-ink-2">· Fecha propia</span>
                        )}
                      </div>
                      <p className="text-xs text-nx-ink-2">
                        {prod.isTrial
                          ? prod.trialEndsAt
                            ? `Prueba termina el ${formatDateClean(prod.trialEndsAt)}`
                            : 'En prueba gratis'
                          : prod.ownDueDate
                          ? `Vence ${formatDateClean(prod.ownDueDate)}`
                          : 'Sin vencimiento'}
                        {!prod.isTrial && prod.ownBillingAnchorDay
                          ? ` · Cobro el ${prod.ownBillingAnchorDay}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {prod.fee !== null && (
                        <span className="text-sm font-semibold text-nx-ink font-mono">
                          ${Number(prod.fee).toFixed(2)}
                        </span>
                      )}
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          isSelected ? 'border-nx-ink' : 'border-nx-border-strong'
                        }`}
                      >
                        {isSelected && <span className="w-2 h-2 rounded-full bg-nx-btn-primary-bg" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= PASO 1: TIPO ================= */}
        {step === 'type' && !missingInitialProduct && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-nx-ink">¿Qué vas a registrar?</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                role="radio"
                aria-checked={kind === 'PAID'}
                onClick={() => setKind('PAID')}
                className={`min-h-[44px] p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  kind === 'PAID'
                    ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2'
                    : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Money size={22} weight="duotone" className="text-emerald-600 dark:text-emerald-400" />
                  {kind === 'PAID' && <Check size={16} weight="bold" className="text-nx-ink" />}
                </div>
                <p className="mt-2 text-sm font-semibold text-nx-ink">Pago recibido</p>
                <p className="mt-0.5 text-xs text-nx-ink-2 leading-relaxed">
                  El cliente pagó. Cuenta como ingreso y extiende la vigencia.
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={kind === 'TRIAL'}
                aria-disabled={!canUseNewContract}
                onClick={() => canUseNewContract && setKind('TRIAL')}
                className={`min-h-[44px] p-4 rounded-xl border text-left transition-all ${
                  !canUseNewContract
                    ? 'border-dashed border-nx-border-strong bg-nx-surface-2 cursor-not-allowed'
                    : kind === 'TRIAL'
                    ? 'border-purple-600 ring-1 ring-purple-600 bg-purple-50/50 dark:bg-purple-950/40 cursor-pointer'
                    : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Gift
                    size={22}
                    weight="duotone"
                    className={canUseNewContract ? 'text-purple-600 dark:text-purple-300' : 'text-nx-ink-3'}
                  />
                  {kind === 'TRIAL' && <Check size={16} weight="bold" className="text-purple-700 dark:text-purple-300" />}
                </div>
                <p
                  className={`mt-2 text-sm font-semibold ${
                    canUseNewContract ? 'text-nx-ink' : 'text-nx-ink-2'
                  }`}
                >
                  Prueba gratis
                </p>
                <p className="mt-0.5 text-xs text-nx-ink-2 leading-relaxed">
                  {checkingSupport
                    ? 'Revisando si el API lo permite...'
                    : canUseNewContract
                    ? 'Sin cobro. Da acceso por unos días y no cuenta como ingreso.'
                    : `${SERVICE_NOTE} Hoy el API la guardaría como un pago, por eso está bloqueada.`}
                </p>
              </button>
            </div>

            {autoInitial && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                <Warning size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  El registro del{' '}
                  <strong>{getMembershipPeriodDates(autoInitial, anchorDay).periodStr}</strong> lo creó
                  el alta del negocio como un <strong>pago de ${Number(autoInitial.amount).toFixed(2)}</strong>.
                  Si en realidad fue prueba gratis, anulalo en el historial antes de registrar el primer
                  pago real.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= PASO 2: PERÍODO ================= */}
        {step === 'period' && (
          <div className="space-y-4">
            {kind === 'PAID' ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-nx-ink">¿Desde cuándo cubre este pago?</p>

                {(
                  [
                    {
                      mode: 'CONTINUE' as const,
                      title: 'Renovar',
                      desc: activeOwnProduct
                        ? activeOwnProduct.ownDueDate
                          ? `Continúa el período actual de ${activeOwnProduct.name}, que vence el ${formatDateClean(activeOwnProduct.ownDueDate)}.`
                          : `Primer pago de ${activeOwnProduct.name}: empieza en la fecha en que se recibió.`
                        : latestActive
                        ? `Continúa el período actual, que vence el ${getMembershipPeriodDates(latestActive, anchorDay).dueFormatted}.`
                        : 'Primer pago: empieza en la fecha en que se recibió.',
                      enabled: true,
                    },
                    {
                      mode: 'TODAY' as const,
                      title: 'Empieza hoy',
                      desc: canUseNewContract
                        ? activeOwnProduct
                          ? `El día de cobro de ${activeOwnProduct.name} pasa a ser el ${today.getDate()}. No cambia la membresía del negocio.`
                          : `Ideal después de una prueba o para reactivar. El día de cobro pasa a ser el ${today.getDate()}.`
                        : SERVICE_NOTE,
                      enabled: canUseNewContract,
                    },
                    {
                      mode: 'CUSTOM' as const,
                      title: 'Otra fecha',
                      desc: canUseNewContract ? 'Elegís el día de inicio a mano.' : SERVICE_NOTE,
                      enabled: canUseNewContract,
                    },
                  ]
                ).map((opt) => {
                  const selected = startMode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-disabled={!opt.enabled}
                      onClick={() => opt.enabled && setStartMode(opt.mode)}
                      className={`w-full min-h-[44px] p-3 rounded-xl border text-left flex items-start gap-3 transition-all ${
                        !opt.enabled
                          ? 'border-dashed border-nx-border-strong bg-nx-surface-2 cursor-not-allowed'
                          : selected
                          ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2 cursor-pointer'
                          : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong cursor-pointer'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                          selected && opt.enabled ? 'border-nx-ink' : 'border-nx-border-strong'
                        }`}
                      >
                        {selected && opt.enabled && <span className="w-2 h-2 rounded-full bg-nx-btn-primary-bg" />}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-semibold ${
                            opt.enabled ? 'text-nx-ink' : 'text-nx-ink-2'
                          }`}
                        >
                          {opt.title}
                        </span>
                        <span className="block text-xs text-nx-ink-2 leading-relaxed">{opt.desc}</span>
                      </span>
                    </button>
                  );
                })}

                {startMode === 'CUSTOM' && canUseNewContract && (
                  <div>
                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">Fecha de inicio</label>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-nx-ink">¿Cuántos días de prueba?</p>
                <div className="flex flex-wrap gap-2">
                  {TRIAL_DAY_OPTIONS.map((d) => {
                    const selected = !customTrialDays.trim() && trialDays === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setTrialDays(d);
                          setCustomTrialDays('');
                        }}
                        className={`h-11 min-h-[44px] px-4 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200'
                            : 'border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:border-nx-border-strong'
                        }`}
                      >
                        {d} días
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={customTrialDays}
                    onChange={(e) => setCustomTrialDays(e.target.value)}
                    placeholder="Otro"
                    aria-label="Días de prueba personalizados"
                    className="h-11 w-24 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <p className="text-xs text-nx-ink-2">La prueba empieza hoy.</p>
              </div>
            )}

            {/* Resultado */}
            <div
              className={`p-4 rounded-xl border ${
                kind === 'TRIAL' ? 'bg-purple-50/60 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800/60' : 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
              }`}
            >
              <p className="text-xs font-medium text-nx-ink-2">
                {kind === 'TRIAL' ? 'La prueba va' : 'Este pago cubre'}
              </p>
              {isLoadingPreview ? (
                <p className="mt-1 text-sm text-nx-ink-2 flex items-center gap-1.5">
                  <CircleNotch size={14} className="animate-spin" /> Calculando...
                </p>
              ) : period?.start && period?.end ? (
                <p className="mt-0.5 text-base sm:text-lg font-bold text-nx-ink">{periodText}</p>
              ) : (
                <p className="mt-1 text-sm text-nx-ink-2">
                  {previewError || 'Elegí una opción disponible para ver el período.'}
                </p>
              )}
              {period && (
                <p className="mt-1 text-xs text-nx-ink-2">
                  {period.source === 'api'
                    ? 'Calculado por el API: es exactamente lo que se va a guardar.'
                    : 'Estimado con la regla actual del API (encadena al último registro).'}
                  {period.anchor ? ` Día de cobro: ${period.anchor}.` : ''}
                </p>
              )}
            </div>

            {period?.anchorChanges && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-start gap-2.5">
                <Info size={18} weight="fill" className="text-sky-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Vas a cambiar el día de cobro de <strong>{targetLabel}</strong> del{' '}
                  <strong>{period.previousAnchor ?? '—'}</strong> al{' '}
                  <strong>{period.anchor ?? '—'}</strong>.{' '}
                  {activeOwnProduct
                    ? 'La fecha de la membresía del negocio no cambia.'
                    : 'Los próximos vencimientos usarán el día nuevo.'}
                </p>
              </div>
            )}

            {period?.overlapWarning && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 text-xs flex items-start gap-2.5"
              >
                <Warning size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <p className="font-medium leading-relaxed">{period.overlapWarning.message}</p>
                  {startMode !== 'CONTINUE' && (
                    <button
                      type="button"
                      onClick={() => setStartMode('CONTINUE')}
                      className="inline-flex items-center px-2.5 py-1 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-950/60 cursor-pointer"
                    >
                      Cambiar a Renovar
                    </button>
                  )}
                </div>
              </div>
            )}

            {period?.warnings.map((w) => (
              <div
                key={w}
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5"
              >
                <Warning size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{w}</p>
              </div>
            ))}

            {chainsOnCancelled && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200 text-xs flex items-start gap-2.5">
                <Warning size={18} weight="fill" className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  El API actual todavía cuenta las membresías <strong>anuladas</strong> al encadenar. Por
                  eso este pago quedaría {periodText}, aunque esos períodos estén anulados. Si el pago es
                  de este mes, esperá la actualización del API (252b).
                </p>
              </div>
            )}

            {startsFarAhead && !chainsOnCancelled && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                <Warning size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Este período empieza dentro de <strong>{daysUntilStart} días</strong>: ya hay pagos que
                  cubren hasta el {period?.start ? formatDateClean(period.start) : '—'}. Si este pago es
                  del mes actual, revisá el historial: puede haber registros duplicados.
                </p>
              </div>
            )}

            {needsUnusualConfirm && period?.start && (
              <label className="flex items-start gap-3 p-3 min-h-[44px] rounded-xl border border-nx-border-strong bg-nx-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmUnusualPeriod}
                  onChange={(e) => setConfirmUnusualPeriod(e.target.checked)}
                  className="mt-0.5 w-5 h-5 accent-gray-900 shrink-0"
                />
                <span className="text-xs text-nx-ink leading-relaxed">
                  Confirmo que este pago corresponde al período {periodText}.
                </span>
              </label>
            )}
          </div>
        )}

        {/* ================= PASO 3: PAGO ================= */}
        {step === 'payment' && kind === 'PAID' && (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-nx-ink-2">
                  {activeOwnProduct ? 'Producto que cubre' : 'Productos que cubre'}
                </label>
                {!activeOwnProduct && withMembershipProducts.length > 1 && (
                  <span className="text-xs text-nx-ink-2">Uno o varios</span>
                )}
              </div>

              {activeOwnProduct ? (
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 ${activeOwnProduct.activeColor}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    {activeOwnProduct.icon}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-nx-ink leading-tight">
                        {activeOwnProduct.name}
                      </p>
                      <p className="text-xs text-nx-ink-2 mt-0.5">
                        {activeOwnProduct.subtitle} · Fecha propia
                      </p>
                    </div>
                  </div>
                  <span className="w-5 h-5 rounded-md bg-nx-btn-primary-bg border border-nx-ink text-nx-btn-primary-ink flex items-center justify-center shrink-0">
                    <Check size={12} weight="bold" />
                  </span>
                </div>
              ) : withMembershipProducts.length === 0 ? (
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2">
                  Este negocio no tiene productos de membresía disponibles.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {withMembershipProducts.map((prod) => {
                    const isSelected = selectedProductIds.includes(prod.id);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        onClick={() => toggleProduct(prod.id)}
                        className={`min-h-[44px] p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2.5 cursor-pointer ${
                          isSelected ? `${prod.activeColor}` : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {prod.icon}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-nx-ink leading-tight">{prod.name}</p>
                            <p className="text-xs text-nx-ink-2 mt-0.5">
                              {prod.subtitle} · {prod.isCurrentlyActive ? 'Activo' : 'Inactivo'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-nx-btn-primary-bg border-nx-ink text-nx-btn-primary-ink' : 'border-nx-border-strong bg-nx-surface'
                          }`}
                        >
                          {isSelected && <Check size={12} weight="bold" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">Monto pagado</label>
                <div className="relative">
                  <span
                    className={`absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold ${
                      currency === 'NIO' ? 'text-amber-700 dark:text-amber-300' : 'text-nx-ink-2'
                    }`}
                  >
                    {currency === 'NIO' ? 'C$' : '$'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={isZeroAllowedTrialConversion ? '0' : '0.01'}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={currency === 'USD' ? '0.00' : 'Ej: 1500.00'}
                    className={`w-full h-11 ${
                      currency === 'NIO' ? 'pl-9' : 'pl-7'
                    } pr-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink font-semibold font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">Moneda</label>
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink cursor-pointer"
                >
                  <option value="USD">USD ($)</option>
                  <option value="NIO">NIO (C$)</option>
                </select>
              </div>
            </div>
            <p className="-mt-2 text-xs text-nx-ink-2">
              {isZeroAllowedTrialConversion && activeOwnProduct
                ? `${activeOwnProduct.name} pasará a cobrarse junto con la membresía del negocio. Podés dejar $0.00 si no cobrás los días restantes o ingresar un prorrateo.`
                : currency === 'USD'
                ? selectedProductIds.length > 0
                  ? 'Monto sugerido según las tarifas de los productos. Editalo si hubo descuento.'
                  : 'Elegí productos para sugerir el monto.'
                : 'No hay tasa de cambio oficial: ingresá el monto en córdobas.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">Método de pago</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">Fecha en que se recibió</label>
                <input
                  type="date"
                  value={paidAt}
                  max={todayStr}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">Comprobante (opcional)</label>
              {file ? (
                <div className="p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Comprobante"
                        className="w-12 h-12 object-cover rounded-lg border border-nx-border-strong shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center border border-red-100 dark:border-red-800/60 shrink-0">
                        <FilePdf size={24} weight="duotone" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-nx-ink truncate">{file.name}</p>
                      <p className="text-xs text-nx-ink-2">{(file.size / 1024).toFixed(1)} KB</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={removeFile}
                    aria-label="Quitar comprobante"
                    className="w-11 h-11 min-w-[44px] flex items-center justify-center rounded-xl text-nx-ink-2 hover:text-red-600 dark:hover:text-red-300 hover:bg-nx-surface transition-colors cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center min-h-[44px] p-4 border-2 border-dashed border-nx-border-strong hover:border-nx-ink rounded-xl cursor-pointer bg-nx-surface-2/50 hover:bg-nx-surface-2 transition-colors">
                  <UploadSimple size={20} className="text-nx-ink-2 mb-1" />
                  <span className="text-xs font-medium text-nx-ink-2">Subir comprobante (PDF o imagen)</span>
                  <span className="text-xs text-nx-ink-2 mt-0.5">JPG, PNG, WebP o PDF (máx. 5 MB)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">Notas internas (opcional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Primer pago después de la prueba, vía BAC"
                className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-colors resize-none"
              />
            </div>
          </div>
        )}

        {/* ================= PASO 4: CONFIRMAR ================= */}
        {step === 'confirm' && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-nx-ink">Revisá antes de registrar</p>

            {period?.overlapWarning && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 text-xs flex items-start gap-2.5"
              >
                <Warning size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <p className="font-medium leading-relaxed">{period.overlapWarning.message}</p>
              </div>
            )}

            <div
              className={`rounded-xl border overflow-hidden ${
                kind === 'TRIAL' ? 'border-purple-200 dark:border-purple-800/60' : 'border-nx-border-strong'
              }`}
            >
              <div
                className={`px-4 py-3 flex items-center gap-2 ${
                  kind === 'TRIAL' ? 'bg-purple-50 dark:bg-purple-950/40' : 'bg-emerald-50 dark:bg-emerald-950/40'
                }`}
              >
                {kind === 'TRIAL' ? (
                  <Gift size={20} weight="duotone" className="text-purple-600 dark:text-purple-300" />
                ) : (
                  <Money size={20} weight="duotone" className="text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="text-sm font-semibold text-nx-ink">
                  {kind === 'TRIAL' ? 'Prueba gratis (sin cobro)' : 'Pago recibido'}
                </span>
              </div>

              <dl className="divide-y divide-nx-border text-xs">
                {hasOwnPeriodProducts && (
                  <div className="px-4 py-2.5 flex justify-between gap-3">
                    <dt className="text-nx-ink-2">Corresponde a</dt>
                    <dd className="font-semibold text-nx-ink text-right">
                      {activeOwnProduct ? activeOwnProduct.name : 'Membresía'}
                    </dd>
                  </div>
                )}
                <div className="px-4 py-2.5 flex justify-between gap-3">
                  <dt className="text-nx-ink-2">Período</dt>
                  <dd className="font-semibold text-nx-ink text-right">{periodText || '—'}</dd>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-3">
                  <dt className="text-nx-ink-2">
                    {activeOwnProduct ? `Día de cobro (${activeOwnProduct.name})` : 'Día de cobro'}
                  </dt>
                  <dd
                    className={`text-right ${
                      period?.anchorChanges ? 'font-semibold text-sky-800' : 'text-nx-ink'
                    }`}
                  >
                    {period?.anchor ?? '—'}
                    {period?.anchorChanges ? ` (antes ${period.previousAnchor ?? '—'})` : ''}
                  </dd>
                </div>
                {kind === 'PAID' && (
                  <>
                    <div className="px-4 py-2.5 flex justify-between gap-3">
                      <dt className="text-nx-ink-2">Productos</dt>
                      <dd className="text-nx-ink text-right">
                        {selectedProducts.length > 0
                          ? selectedProducts.map((p) => p.name).join(', ')
                          : 'Sin especificar'}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between gap-3">
                      <dt className="text-nx-ink-2">Monto</dt>
                      <dd className="font-semibold text-nx-ink text-right">
                        {amountLabel} {currency}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between gap-3">
                      <dt className="text-nx-ink-2">Método</dt>
                      <dd className="text-nx-ink text-right">
                        {PAYMENT_METHOD_LABELS[paymentMethod] ?? paymentMethod}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between gap-3">
                      <dt className="text-nx-ink-2">Recibido el</dt>
                      <dd className="text-nx-ink text-right">{formatDateClean(paidAt)}</dd>
                    </div>
                    <div className="px-4 py-2.5 flex justify-between gap-3">
                      <dt className="text-nx-ink-2">Comprobante</dt>
                      <dd className="text-nx-ink text-right truncate max-w-[60%]">
                        {file ? file.name : 'Sin comprobante'}
                      </dd>
                    </div>
                  </>
                )}
                {kind === 'TRIAL' && (
                  <div className="px-4 py-2.5 flex justify-between gap-3">
                    <dt className="text-nx-ink-2">Duración</dt>
                    <dd className="text-nx-ink text-right">
                      {effectiveTrialDays} {effectiveTrialDays === 1 ? 'día' : 'días'}, monto $0.00
                    </dd>
                  </div>
                )}
                {notes.trim() && (
                  <div className="px-4 py-2.5 flex justify-between gap-3">
                    <dt className="text-nx-ink-2">Notas</dt>
                    <dd className="text-nx-ink text-right">{notes.trim()}</dd>
                  </div>
                )}
              </dl>
            </div>

            {period?.source === 'estimate' && (
              <p className="text-xs text-nx-ink-2 leading-relaxed">
                El período es un estimado con la regla actual del API. Si el API guarda otra fecha, revisala
                en el historial y anulá el registro si no corresponde.
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
