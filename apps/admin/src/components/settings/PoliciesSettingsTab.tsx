import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  getPosPolicies,
  updatePosPolicies,
  getPosSettings,
  updatePosSettings,
  getPosBanks,
  createPosBank,
  updatePosBank,
  deletePosBank,
  getMyBusiness,
  type PosPoliciesData,
  type PosBankItem,
  type PosSettingsData,
  type WarrantyReplacementPolicy,
  type WarrantyLimitAction,
} from 'api-client';
import {
  Receipt,
  ArrowCounterClockwise,
  Vault,
  Package,
  CurrencyCircleDollar,
  Buildings,
  Plus,
  PencilSimple,
  Trash,
  CircleNotch,
  Warning,
  FloppyDisk,
  HandCoins,
  ShieldCheck,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';

const ALL_PAYMENT_METHODS = [
  { id: 'EFECTIVO', label: 'Efectivo', description: 'Moneda de curso legal (siempre obligatorio).' },
  { id: 'TARJETA', label: 'Tarjeta de Débito / Crédito', description: 'Terminal punto de venta / POS bancario.' },
  { id: 'TRANSFERENCIA', label: 'Transferencia Bancaria', description: 'Transferencia directa o ACH.' },
  { id: 'CREDITO', label: 'Crédito / Cuenta Corriente', description: 'Venta al fiado con saldo a cobrar a clientes registrados.' },
  { id: 'OTRO', label: 'Otro / Cheque / Bono', description: 'Otros medios de pago autorizados.' },
];

interface SensitivePolicyWarning {
  key: keyof PosPoliciesData;
  title: string;
  warning: string;
  newValue: boolean;
}

interface PoliciesSettingsTabProps {
  isReadOnly?: boolean;
}

export const PoliciesSettingsTab: React.FC<PoliciesSettingsTabProps> = ({ isReadOnly = false }) => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { data: productsData } = useMyProducts();

  const hasCarteraCobro = Boolean(
    (user as any)?.business?.hasCarteraCobro || productsData?.products?.CARTERA_COBRO
  );

  const { data: business } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 60000,
  });

  const { data: posSettings } = useQuery<PosSettingsData>({
    queryKey: ['pos', 'settings'],
    queryFn: () => getPosSettings(),
    staleTime: 60000,
  });

  const warrantiesEnabled = Boolean(
    posSettings?.warrantiesEnabled ??
      business?.warrantiesEnabled ??
      (user as any)?.business?.warrantiesEnabled
  );

  const serverWarrantyPolicy: WarrantyReplacementPolicy = (() => {
    const raw =
      posSettings?.warrantyReplacementPolicy ??
      business?.warrantyReplacementPolicy;
    if (raw === 'RESTART' || raw === 'NONE') return raw;
    return 'CONTINUE_ORIGINAL';
  })();

  const serverWarrantyMaxReplacements: number | null = (() => {
    const raw =
      posSettings?.warrantyMaxReplacementsPerUnit !== undefined
        ? posSettings.warrantyMaxReplacementsPerUnit
        : posSettings?.warranty_max_replacements_per_unit !== undefined
          ? posSettings.warranty_max_replacements_per_unit
          : business?.warrantyMaxReplacementsPerUnit !== undefined
            ? business.warrantyMaxReplacementsPerUnit
            : null;
    if (raw === null || raw === undefined) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
  })();

  const serverWarrantyLimitAction: WarrantyLimitAction = (() => {
    const raw =
      posSettings?.warrantyLimitAction ??
      posSettings?.warranty_limit_action ??
      business?.warrantyLimitAction;
    return raw === 'BLOCK' ? 'BLOCK' : 'REQUIRE_AUTHORIZATION';
  })();

  const [warrantyPolicyDraft, setWarrantyPolicyDraft] =
    useState<WarrantyReplacementPolicy>(serverWarrantyPolicy);
  const [warrantyMaxDraft, setWarrantyMaxDraft] = useState<number | null>(
    serverWarrantyMaxReplacements,
  );
  const [warrantyMaxCustomMode, setWarrantyMaxCustomMode] = useState<boolean>(
    () =>
      serverWarrantyMaxReplacements !== null &&
      ![1, 2, 3].includes(serverWarrantyMaxReplacements),
  );
  const [warrantyMaxCustomInput, setWarrantyMaxCustomInput] = useState<string>(
    () =>
      serverWarrantyMaxReplacements !== null
        ? String(serverWarrantyMaxReplacements)
        : '',
  );
  const [warrantyMaxError, setWarrantyMaxError] = useState<string | null>(null);
  const [warrantyLimitActionDraft, setWarrantyLimitActionDraft] =
    useState<WarrantyLimitAction>(serverWarrantyLimitAction);

  useEffect(() => {
    setWarrantyPolicyDraft(serverWarrantyPolicy);
  }, [serverWarrantyPolicy]);

  useEffect(() => {
    setWarrantyMaxDraft(serverWarrantyMaxReplacements);
    const isCustom =
      serverWarrantyMaxReplacements !== null &&
      ![1, 2, 3].includes(serverWarrantyMaxReplacements);
    setWarrantyMaxCustomMode(isCustom);
    setWarrantyMaxCustomInput(
      serverWarrantyMaxReplacements !== null
        ? String(serverWarrantyMaxReplacements)
        : '',
    );
    setWarrantyMaxError(null);
  }, [serverWarrantyMaxReplacements]);

  useEffect(() => {
    setWarrantyLimitActionDraft(serverWarrantyLimitAction);
  }, [serverWarrantyLimitAction]);

  const effectiveWarrantyMaxDraft: number | null | 'invalid' = useMemo(() => {
    if (!warrantyMaxCustomMode) return warrantyMaxDraft;
    const trimmed = warrantyMaxCustomInput.trim();
    if (!trimmed) return 'invalid';
    const num = Number(trimmed);
    if (!Number.isInteger(num) || num < 1 || num > 10) return 'invalid';
    return num;
  }, [warrantyMaxCustomMode, warrantyMaxDraft, warrantyMaxCustomInput]);

  const hasWarrantyPolicyChanges = useMemo(() => {
    if (warrantyPolicyDraft !== serverWarrantyPolicy) return true;
    if (warrantyLimitActionDraft !== serverWarrantyLimitAction) return true;
    if (effectiveWarrantyMaxDraft === 'invalid') return true;
    return effectiveWarrantyMaxDraft !== serverWarrantyMaxReplacements;
  }, [
    warrantyPolicyDraft,
    serverWarrantyPolicy,
    warrantyLimitActionDraft,
    serverWarrantyLimitAction,
    effectiveWarrantyMaxDraft,
    serverWarrantyMaxReplacements,
  ]);

  const warrantyPolicyMutation = useMutation({
    mutationFn: (payload: {
      warrantyReplacementPolicy: WarrantyReplacementPolicy;
      warrantyMaxReplacementsPerUnit: number | null;
      warrantyLimitAction: WarrantyLimitAction;
    }) => updatePosSettings(payload),
    onSuccess: (saved) => {
      const nextPolicy: WarrantyReplacementPolicy =
        saved?.warrantyReplacementPolicy === 'RESTART' ||
        saved?.warrantyReplacementPolicy === 'NONE'
          ? saved.warrantyReplacementPolicy
          : 'CONTINUE_ORIGINAL';
      const rawMax =
        saved?.warrantyMaxReplacementsPerUnit !== undefined
          ? saved.warrantyMaxReplacementsPerUnit
          : saved?.warranty_max_replacements_per_unit;
      const nextMax =
        rawMax === null || rawMax === undefined
          ? null
          : Number.isInteger(Number(rawMax))
            ? Number(rawMax)
            : null;
      const rawAction =
        saved?.warrantyLimitAction ?? saved?.warranty_limit_action;
      const nextAction: WarrantyLimitAction =
        rawAction === 'BLOCK' ? 'BLOCK' : 'REQUIRE_AUTHORIZATION';

      setWarrantyPolicyDraft(nextPolicy);
      setWarrantyMaxDraft(nextMax);
      setWarrantyMaxCustomMode(nextMax !== null && ![1, 2, 3].includes(nextMax));
      setWarrantyMaxCustomInput(nextMax !== null ? String(nextMax) : '');
      setWarrantyMaxError(null);
      setWarrantyLimitActionDraft(nextAction);
      toast.success('Política de garantías guardada');
      queryClient.invalidateQueries({ queryKey: ['pos', 'settings'] });
      queryClient.invalidateQueries({ queryKey: ['business', 'me'] });
    },
    onError: (err: any) => {
      const rawMsg =
        err?.response?.data?.message || 'Error al guardar la política de garantías';
      const msg = Array.isArray(rawMsg) ? rawMsg.join(', ') : String(rawMsg);
      if (
        err?.response?.status === 400 &&
        /reemplaz|l[ií]mite|entre 1 y 10/i.test(msg)
      ) {
        setWarrantyMaxError(msg);
      }
      toast.error(msg);
    },
  });

  const handleSaveWarrantyPolicy = () => {
    if (isReadOnly || warrantyPolicyMutation.isPending) return;
    if (effectiveWarrantyMaxDraft === 'invalid') {
      setWarrantyMaxError('Indicá un número entero entre 1 y 10.');
      return;
    }
    setWarrantyMaxError(null);
    warrantyPolicyMutation.mutate({
      warrantyReplacementPolicy: warrantyPolicyDraft,
      warrantyMaxReplacementsPerUnit: effectiveWarrantyMaxDraft,
      warrantyLimitAction: warrantyLimitActionDraft,
    });
  };

  const { data: serverPolicies, isLoading } = useQuery<PosPoliciesData>({
    queryKey: ['pos', 'policies'],
    queryFn: () => getPosPolicies(),
  });

  const { data: banks = [], refetch: refetchBanks } = useQuery<PosBankItem[]>({
    queryKey: ['pos', 'banks'],
    queryFn: () => getPosBanks(),
  });

  const [draft, setDraft] = useState<PosPoliciesData | null>(null);
  const [pendingSensitiveChange, setPendingSensitiveChange] = useState<SensitivePolicyWarning | null>(null);

  // Bank modal state
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<PosBankItem | null>(null);
  const [bankName, setBankName] = useState('');
  const [bankCode, setBankCode] = useState('');
  const [bankOrder, setBankOrder] = useState<number>(0);

  useEffect(() => {
    if (serverPolicies) {
      setDraft({ ...serverPolicies });
    }
  }, [serverPolicies]);

  const hasUnsavedChanges = useMemo(() => {
    if (!serverPolicies || !draft) return false;
    return JSON.stringify(serverPolicies) !== JSON.stringify(draft);
  }, [serverPolicies, draft]);

  const saveMutation = useMutation({
    mutationFn: (payload: Partial<PosPoliciesData>) => updatePosPolicies(payload),
    onSuccess: (saved) => {
      toast.success('Políticas guardadas correctamente');
      setDraft({ ...saved });
      queryClient.setQueryData(['pos', 'policies'], saved);
      queryClient.invalidateQueries({ queryKey: ['pos', 'policies'] });
      queryClient.invalidateQueries({ queryKey: ['business', 'me'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || 'Error al guardar las políticas';
      toast.error(msg);
      // Revert draft to server state if rejected
      if (serverPolicies) {
        setDraft({ ...serverPolicies });
      }
    },
  });

  const bankMutation = useMutation({
    mutationFn: async (payload: { id?: string; name: string; code?: string; order?: number }) => {
      if (payload.id) {
        return updatePosBank(payload.id, {
          name: payload.name,
          code: payload.code,
          order: payload.order,
        });
      }
      return createPosBank({
        name: payload.name,
        code: payload.code,
        order: payload.order,
      });
    },
    onSuccess: () => {
      toast.success(editingBank ? 'Banco actualizado' : 'Banco creado');
      setIsBankModalOpen(false);
      refetchBanks();
      queryClient.invalidateQueries({ queryKey: ['pos', 'banks'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || 'Error al guardar banco';
      toast.error(msg);
    },
  });

  const deleteBankMutation = useMutation({
    mutationFn: (id: string) => deletePosBank(id),
    onSuccess: () => {
      toast.success('Banco eliminado');
      refetchBanks();
      queryClient.invalidateQueries({ queryKey: ['pos', 'banks'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || 'Error al eliminar banco';
      toast.error(msg);
    },
  });

  const handleToggle = (key: keyof PosPoliciesData, _label?: string) => {
    if (isReadOnly || !draft) return;
    const current = Boolean(draft[key]);
    const next = !current;

    if (key === 'allowNegativeStock' && next) {
      setPendingSensitiveChange({
        key,
        title: 'Permitir stock en negativo',
        warning:
          'Activar ventas con inventario negativo puede generar descuadres contables y dificultar el control de existencias.',
        newValue: true,
      });
      return;
    }

    if (key === 'priceOverrideEnabled' && next) {
      setPendingSensitiveChange({
        key,
        title: 'Modificación libre de precios en caja',
        warning:
          'Permitir cambiar precios en el cobro permite a los cajeros alterar el valor unitario de cualquier producto sin autorización previa.',
        newValue: true,
      });
      return;
    }

    setDraft({ ...draft, [key]: next });
  };

  const handleConfirmSensitive = () => {
    if (!pendingSensitiveChange || !draft) return;
    setDraft({
      ...draft,
      [pendingSensitiveChange.key]: pendingSensitiveChange.newValue,
    });
    setPendingSensitiveChange(null);
  };

  const handlePaymentMethodToggle = (methodId: string) => {
    if (isReadOnly || !draft || methodId === 'EFECTIVO') return;
    const currentList = (draft.paymentMethodsEnabled || 'EFECTIVO,TARJETA,TRANSFERENCIA')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let nextList: string[];
    if (currentList.includes(methodId)) {
      nextList = currentList.filter((m) => m !== methodId);
    } else {
      nextList = [...currentList, methodId];
    }
    if (!nextList.includes('EFECTIVO')) {
      nextList.unshift('EFECTIVO');
    }
    setDraft({
      ...draft,
      paymentMethodsEnabled: nextList.join(','),
    });
  };

  const handleSavePolicies = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !draft) return;
    saveMutation.mutate(draft);
  };

  const openCreateBank = () => {
    setEditingBank(null);
    setBankName('');
    setBankCode('');
    setBankOrder(banks.length + 1);
    setIsBankModalOpen(true);
  };

  const openEditBank = (bank: PosBankItem) => {
    setEditingBank(bank);
    setBankName(bank.name);
    setBankCode(bank.code || '');
    setBankOrder(bank.order || 0);
    setIsBankModalOpen(true);
  };

  const handleSaveBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankName.trim()) {
      toast.error('El nombre del banco es obligatorio');
      return;
    }
    bankMutation.mutate({
      id: editingBank?.id,
      name: bankName.trim(),
      code: bankCode.trim() || undefined,
      order: bankOrder,
    });
  };

  if (isLoading || !draft) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-44 bg-nx-surface-2 rounded-2xl" />
        <div className="h-44 bg-nx-surface-2 rounded-2xl" />
        <div className="h-44 bg-nx-surface-2 rounded-2xl" />
      </div>
    );
  }

  const enabledMethods = (draft.paymentMethodsEnabled || 'EFECTIVO,TARJETA,TRANSFERENCIA')
    .split(',')
    .map((s) => s.trim());

  const businessVertical = (business as any)?.tracksBatches
    ? 'FARMACIA'
    : String(
        (business as any)?.posVertical || (user as any)?.business?.posVertical || 'RETAIL',
      ).toUpperCase();
  const salonProfile = String(
    (business as any)?.salonProfile || (user as any)?.business?.salonProfile || 'RESTAURANTE',
  ).toUpperCase();
  const showTipsCard =
    (businessVertical === 'RESTAURANTE' && salonProfile !== 'TALLER') ||
    businessVertical === 'BAR' ||
    salonProfile === 'BAR' ||
    Boolean(draft.tipEnabled);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-nx-ink">Políticas del negocio</h2>
          <p className="text-xs text-nx-ink-2 mt-0.5">
            Reglas operativas de venta, turnos de caja, métodos de pago, devoluciones e inventario.
          </p>
        </div>

        {!isReadOnly && (
          <button
            type="button"
            onClick={handleSavePolicies}
            disabled={!hasUnsavedChanges || saveMutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl text-xs font-medium transition-all shadow-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {saveMutation.isPending ? (
              <CircleNotch size={14} className="animate-spin" />
            ) : (
              <FloppyDisk size={14} />
            )}
            <span>{saveMutation.isPending ? 'Guardando...' : 'Guardar políticas'}</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSavePolicies} className="space-y-6">
        {/* 1. Ventas y Cobro */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <Receipt size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Ventas y Cobro
            </h3>
          </div>

          <div className="divide-y divide-nx-border">
            {/* Exigir turno de caja para vender */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Exigir turno de caja abierto para vender
                </span>
                <p className="text-xs text-nx-ink-2">
                  Bloquea las ventas si no hay un turno de caja iniciado en la sucursal.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={draft.requireOpenShiftToSell !== false}
                  onChange={() => handleToggle('requireOpenShiftToSell', 'Exigir turno')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Permitir modificar precios al cobrar */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-nx-ink block">
                    Permitir modificar precios al cobrar
                  </span>
                  {draft.priceOverrideEnabled && (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800/60">
                      Sensible
                    </span>
                  )}
                </div>
                <p className="text-xs text-nx-ink-2">
                  Permite editar el precio unitario del producto en la pantalla de cobro.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.priceOverrideEnabled)}
                  onChange={() => handleToggle('priceOverrideEnabled', 'Modificar precios')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Permitir descuentos en caja */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Permitir descuentos en el cobro
                </span>
                <p className="text-xs text-nx-ink-2">
                  Habilita el botón de descuento general o por producto al registrar ventas.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.discountsEnabled)}
                  onChange={() => handleToggle('discountsEnabled', 'Descuentos')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Límite de descuento para cajeros */}
            {draft.discountsEnabled && (
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-nx-ink block">
                    Límite máximo de descuento para cajeros (%)
                  </span>
                  <p className="text-xs text-nx-ink-2">
                    Descuentos superiores requieren autorización de encargado con PIN.
                  </p>
                </div>
                <div className="w-24">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    disabled={isReadOnly}
                    value={draft.cashierMaxDiscountPercent ?? 10}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        cashierMaxDiscountPercent: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. Devoluciones y Anulaciones */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <ArrowCounterClockwise size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Devoluciones y Anulaciones
            </h3>
          </div>

          <div className="divide-y divide-nx-border">
            {/* Permitir devoluciones */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Permitir devoluciones de ventas
                </span>
                <p className="text-xs text-nx-ink-2">
                  Habilita el registro de devoluciones parciales o totales de comprobantes.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.returnsEnabled)}
                  onChange={() => handleToggle('returnsEnabled', 'Devoluciones')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Devoluciones requieren aprobación */}
            {draft.returnsEnabled && (
              <>
                <div className="py-3 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-xs font-medium text-nx-ink block">
                      Devoluciones requieren aprobación de encargado
                    </span>
                    <p className="text-xs text-nx-ink-2">
                      El cajero deberá ingresar credenciales de encargado para procesar la devolución.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={Boolean(draft.returnsRequireApproval)}
                      onChange={() => handleToggle('returnsRequireApproval', 'Aprobación devolución')}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                <div className="py-3 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-xs font-medium text-nx-ink block">
                      Días máximos permitidos para devoluciones
                    </span>
                    <p className="text-xs text-nx-ink-2">
                      Plazo máximo tras la venta para aceptar devolución de mercadería.
                    </p>
                  </div>
                  <div className="w-24">
                    <input
                      type="number"
                      min="1"
                      max="365"
                      disabled={isReadOnly}
                      value={draft.returnsMaxDays ?? 30}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          returnsMaxDays: Number(e.target.value) || 30,
                        })
                      }
                      className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Anulación de ventas completadas */}
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Permitir anular ventas completadas
                </span>
                <p className="text-xs text-nx-ink-2">
                  Permite anular una venta ya cobrada para reintegrar dinero y revertir inventario.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.voidsCompletedEnabled)}
                  onChange={() => handleToggle('voidsCompletedEnabled', 'Anulaciones')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {draft.voidsCompletedEnabled && (
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-nx-ink block">
                    Anulaciones requieren aprobación de encargado
                  </span>
                  <p className="text-xs text-nx-ink-2">
                    Se exige PIN o contraseña de encargado antes de anular un comprobante.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={Boolean(draft.voidsRequireApproval)}
                    onChange={() => handleToggle('voidsRequireApproval', 'Aprobación anulación')}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* 3. Métodos de Pago y Cuentas Bancarias */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <Buildings size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Métodos de Pago y Bancos
            </h3>
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-2">
              Métodos de pago aceptados en caja
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ALL_PAYMENT_METHODS.map((pm) => {
                const isChecked = enabledMethods.includes(pm.id);
                const isMandatory = pm.id === 'EFECTIVO';
                return (
                  <div
                    key={pm.id}
                    onClick={() => !isMandatory && handlePaymentMethodToggle(pm.id)}
                    className={`p-3 rounded-xl border flex items-start justify-between gap-3 transition-all ${
                      isChecked
                        ? 'border-nx-ink bg-nx-surface-2/50'
                        : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                    } ${isMandatory ? 'opacity-90' : 'cursor-pointer'}`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-nx-ink">{pm.label}</p>
                      <p className="text-xs text-nx-ink-2 mt-0.5">{pm.description}</p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={isReadOnly || isMandatory}
                      checked={isChecked}
                      onChange={() => handlePaymentMethodToggle(pm.id)}
                      className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink mt-0.5"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-nx-border pt-2 border-t border-nx-border">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-nx-ink">
                Exigir número de referencia en pagos con tarjeta
              </span>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.requireReferenceCard)}
                  onChange={() => handleToggle('requireReferenceCard', 'Referencia tarjeta')}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-nx-ink">
                Exigir comprobante / referencia en transferencias
              </span>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.requireReferenceTransfer)}
                  onChange={() => handleToggle('requireReferenceTransfer', 'Referencia transferencia')}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-nx-ink">
                Exigir banco emisor / receptor en transferencias y tarjetas
              </span>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.requireBankCardTransfer)}
                  onChange={() => handleToggle('requireBankCardTransfer', 'Exigir banco')}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
          </div>

          {/* Subsección: Cuentas Bancarias */}
          <div className="pt-4 border-t border-nx-border space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold text-nx-ink">
                  Cuentas bancarias del negocio
                </h4>
                <p className="text-xs text-nx-ink-2">
                  Bancos disponibles para transferencias y pagos con tarjeta.
                </p>
              </div>

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={openCreateBank}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-nx-surface-2 hover:bg-nx-border text-nx-ink rounded-lg text-xs font-medium transition-colors"
                >
                  <Plus size={13} />
                  <span>Nuevo banco</span>
                </button>
              )}
            </div>

            {banks.length === 0 ? (
              <p className="text-xs text-nx-ink-3 italic py-2">
                No hay bancos registrados. Registrá los bancos donde recibís pagos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {banks.map((bank) => (
                  <div
                    key={bank.id}
                    className="p-2.5 bg-nx-surface-2 rounded-xl border border-nx-border flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-nx-ink">{bank.name}</span>
                      {bank.code && (
                        <span className="ml-2 font-mono text-xs text-nx-ink-2 bg-nx-surface px-1.5 py-0.5 rounded border border-nx-border-strong">
                          {bank.code}
                        </span>
                      )}
                    </div>
                    {!isReadOnly && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditBank(bank)}
                          className="p-1.5 text-nx-ink-2 hover:text-nx-ink rounded-md hover:bg-nx-surface"
                        >
                          <PencilSimple size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBankMutation.mutate(bank.id)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/60"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 4. Cierre de Caja */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <Vault size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Cierre de Caja y Arqueo
            </h3>
          </div>

          <div className="divide-y divide-nx-border">
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Cierre de caja ciego
                </span>
                <p className="text-xs text-nx-ink-2">
                  El cajero no ve el saldo esperado por el sistema al realizar el arqueo.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.blindCashClose)}
                  onChange={() => handleToggle('blindCashClose', 'Cierre ciego')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Política ante discrepancia de efectivo
                </span>
                <p className="text-xs text-nx-ink-2">
                  Acción a seguir si el conteo difiere del saldo esperado.
                </p>
              </div>
              <select
                disabled={isReadOnly}
                value={draft.cashCloseDiscrepancyPolicy || 'AUTORIZACION'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    cashCloseDiscrepancyPolicy: e.target.value as any,
                  })
                }
                className="text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl bg-nx-surface"
              >
                <option value="AUTORIZACION">Exigir autorización de encargado</option>
                <option value="LIBRE">Permitir cierre con justificación</option>
              </select>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Tolerancia de diferencia de efectivo (C$)
                </span>
                <p className="text-xs text-nx-ink-2">
                  Diferencias menores a este monto no activan la política de discrepancia.
                </p>
              </div>
              <div className="w-24">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={isReadOnly}
                  value={draft.cashCloseTolerance ?? draft.cashDifferenceTolerance ?? 0}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      cashCloseTolerance: Number(e.target.value) || 0,
                      cashDifferenceTolerance: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                />
              </div>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Intentos máximos de reconteo
                </span>
                <p className="text-xs text-nx-ink-2">
                  Límite de veces que el cajero puede reintentar el conteo de caja (1 a 5).
                </p>
              </div>
              <div className="w-24">
                <input
                  type="number"
                  min="1"
                  max="5"
                  disabled={isReadOnly}
                  value={draft.cashCloseMaxRecounts ?? 1}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      cashCloseMaxRecounts: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 5. Inventario */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <Package size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Control de Inventario
            </h3>
          </div>

          <div className="divide-y divide-nx-border">
            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-nx-ink block">
                    Permitir ventas con stock en negativo
                  </span>
                  {draft.allowNegativeStock && (
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-800/60">
                      Riesgo
                    </span>
                  )}
                </div>
                <p className="text-xs text-nx-ink-2">
                  Permite vender productos aunque no tengan existencias registradas.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.allowNegativeStock)}
                  onChange={() => handleToggle('allowNegativeStock', 'Stock negativo')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-nx-ink block">
                  Ajustes manuales de inventario requieren aprobación
                </span>
                <p className="text-xs text-nx-ink-2">
                  Entradas o salidas manuales de stock deben ser autorizadas por encargado.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(draft.inventoryAdjustRequireApproval)}
                  onChange={() => handleToggle('inventoryAdjustRequireApproval', 'Ajustes inventario')}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* 6. Cartera / Crédito (Si el negocio maneja Cartera o crédito) */}
        {hasCarteraCobro && (
          <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
              <HandCoins size={20} className="text-nx-ink-2" />
              <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
                Ventas al Crédito y Cartera de Cobro
              </h3>
            </div>

            <div className="divide-y divide-nx-border">
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-nx-ink block">
                    Cobro de intereses en ventas al crédito
                  </span>
                  <p className="text-xs text-nx-ink-2">
                    Aplica recargo o tasa de financiamiento sobre ventas a plazos.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={Boolean(draft.creditInterestEnabled)}
                    onChange={() => handleToggle('creditInterestEnabled', 'Intereses crédito')}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {draft.creditInterestEnabled && (
                <>
                  <div className="py-3 flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-nx-ink">
                      Tasa de interés / recargo (%)
                    </span>
                    <div className="w-24">
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        disabled={isReadOnly}
                        value={draft.creditInterestRate ?? 0}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            creditInterestRate: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                      />
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-4">
                    <span className="text-xs font-medium text-nx-ink">
                      Número máximo de cuotas permitidas
                    </span>
                    <div className="w-24">
                      <input
                        type="number"
                        min="1"
                        max="60"
                        disabled={isReadOnly}
                        value={draft.creditMaxInstallments ?? 12}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            creditMaxInstallments: Number(e.target.value) || 12,
                          })
                        }
                        className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* 7. Cobro Multimoneda (USD / NIO) */}
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <CurrencyCircleDollar size={20} className="text-nx-ink-2" />
            <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
              Cobro Multimoneda (USD / NIO)
            </h3>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-nx-ink block">
                Habilitar cobro multimoneda (Dólares USD)
              </span>
              <p className="text-xs text-nx-ink-2">
                Permite cobrar en dólares estadounidenses y registrar cambio en córdobas o viceversa.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={Boolean(draft.multiCurrencyEnabled)}
                onChange={() => handleToggle('multiCurrencyEnabled', 'Multimoneda')}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>
        </div>

        {/* 8. Propina voluntaria (Restaurante o bar) */}
        {showTipsCard && (
          <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
              <HandCoins size={20} className="text-nx-ink-2" />
              <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
                Propina voluntaria
              </h3>
            </div>

            <div className="divide-y divide-nx-border">
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-nx-ink block">
                    Ofrecer propina en el cobro
                  </span>
                  <p className="text-xs text-nx-ink-2">
                    Permite registrar propinas voluntarias en mostrador separadas de ventas, IVA y ganancias.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={isReadOnly}
                    checked={Boolean(draft.tipEnabled)}
                    onChange={() =>
                      setDraft({
                        ...draft,
                        tipEnabled: !Boolean(draft.tipEnabled),
                        tipDefaultPercent:
                          !Boolean(draft.tipEnabled) && !draft.tipDefaultPercent
                            ? 10
                            : draft.tipDefaultPercent ?? 10,
                      })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {draft.tipEnabled && (
                <div className="py-3 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <label
                      htmlFor="tip-default-percent-input"
                      className="text-xs font-medium text-nx-ink block"
                    >
                      Porcentaje sugerido (%)
                    </label>
                    <p className="text-xs text-nx-ink-2">
                      Porcentaje rápido ofrecido al cajero al cobrar (entre 1 % y 30 %).
                    </p>
                  </div>
                  <div className="w-24 shrink-0">
                    <input
                      id="tip-default-percent-input"
                      type="number"
                      min="1"
                      max="30"
                      step="1"
                      disabled={isReadOnly}
                      value={draft.tipDefaultPercent ?? 10}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const clamped = Number.isFinite(raw)
                          ? Math.min(30, Math.max(1, Math.round(raw)))
                          : 10;
                        setDraft({
                          ...draft,
                          tipDefaultPercent: clamped,
                        });
                      }}
                      className="w-full text-xs py-1.5 px-3 border border-nx-border-strong rounded-xl text-right font-mono min-h-[40px]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      {/* 9. Garantías (solo si el módulo está activo; guarda los 3 campos de política vía PUT /pos/settings) */}
      {warrantiesEnabled && (
        <div className="bg-nx-surface p-5 rounded-2xl border border-nx-border shadow-sm space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-nx-border">
            <ShieldCheck size={20} className="text-nx-ink-2" />
            <div>
              <h3 className="text-xs font-semibold text-nx-ink uppercase tracking-wider">
                Garantías
              </h3>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                Definí cómo corre el plazo al entregar un reemplazo y el límite por unidad vendida.
              </p>
            </div>
          </div>

          <div className="space-y-5">
            {/* 9A. Política al reemplazar */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-nx-ink">
                Al reemplazar por garantía
              </p>

              <div
                className="grid grid-cols-1 md:grid-cols-3 gap-3"
                role="radiogroup"
                aria-label="Al reemplazar por garantía"
              >
                <label
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                    warrantyPolicyDraft === 'CONTINUE_ORIGINAL'
                      ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/30'
                      : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                  } ${isReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="radio"
                    name="warrantyReplacementPolicy"
                    value="CONTINUE_ORIGINAL"
                    disabled={isReadOnly || warrantyPolicyMutation.isPending}
                    checked={warrantyPolicyDraft === 'CONTINUE_ORIGINAL'}
                    onChange={() => setWarrantyPolicyDraft('CONTINUE_ORIGINAL')}
                    className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-nx-ink block">
                      Continúa la garantía original
                    </span>
                    <span className="text-xs text-nx-ink-2 block leading-relaxed">
                      El reemplazo mantiene la fecha de vencimiento de la garantía inicial.
                    </span>
                  </div>
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                    warrantyPolicyDraft === 'RESTART'
                      ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/30'
                      : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                  } ${isReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="radio"
                    name="warrantyReplacementPolicy"
                    value="RESTART"
                    disabled={isReadOnly || warrantyPolicyMutation.isPending}
                    checked={warrantyPolicyDraft === 'RESTART'}
                    onChange={() => setWarrantyPolicyDraft('RESTART')}
                    className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-nx-ink block">
                      Empieza una garantía nueva
                    </span>
                    <span className="text-xs text-nx-ink-2 block leading-relaxed">
                      Al entregar el reemplazo, corre un plazo completo nuevo desde esa fecha.
                    </span>
                  </div>
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                    warrantyPolicyDraft === 'NONE'
                      ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/30'
                      : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                  } ${isReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="radio"
                    name="warrantyReplacementPolicy"
                    value="NONE"
                    disabled={isReadOnly || warrantyPolicyMutation.isPending}
                    checked={warrantyPolicyDraft === 'NONE'}
                    onChange={() => setWarrantyPolicyDraft('NONE')}
                    className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-nx-ink block">
                      Sin garantía
                    </span>
                    <span className="text-xs text-nx-ink-2 block leading-relaxed">
                      El reemplazo se entrega sin garantía nueva y no admite reclamos posteriores.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* 9B. Reemplazos permitidos por unidad vendida */}
            <div className="pt-4 border-t border-nx-border space-y-2.5">
              <div>
                <p className="text-xs font-semibold text-nx-ink">
                  Reemplazos permitidos por unidad vendida
                </p>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  Cuántas veces se puede reemplazar una misma unidad vendida (hasta 10). En «Sin límite» no se restringe.
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label="Reemplazos permitidos por unidad vendida"
              >
                {([1, 2, 3] as const).map((preset) => {
                  const isSelected =
                    !warrantyMaxCustomMode && warrantyMaxDraft === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={isReadOnly || warrantyPolicyMutation.isPending}
                      onClick={() => {
                        setWarrantyMaxCustomMode(false);
                        setWarrantyMaxDraft(preset);
                        setWarrantyMaxCustomInput(String(preset));
                        setWarrantyMaxError(null);
                      }}
                      className={`min-h-[38px] min-w-[44px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2 hover:text-nx-ink'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={isReadOnly || warrantyPolicyMutation.isPending}
                  onClick={() => {
                    setWarrantyMaxCustomMode(false);
                    setWarrantyMaxDraft(null);
                    setWarrantyMaxCustomInput('');
                    setWarrantyMaxError(null);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    !warrantyMaxCustomMode && warrantyMaxDraft === null
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                      : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2 hover:text-nx-ink'
                  }`}
                >
                  Sin límite
                </button>

                <button
                  type="button"
                  disabled={isReadOnly || warrantyPolicyMutation.isPending}
                  onClick={() => {
                    setWarrantyMaxCustomMode(true);
                    if (!warrantyMaxCustomInput) {
                      setWarrantyMaxCustomInput(
                        warrantyMaxDraft !== null ? String(warrantyMaxDraft) : '4',
                      );
                    }
                    setWarrantyMaxError(null);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    warrantyMaxCustomMode
                      ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                      : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2 hover:text-nx-ink'
                  }`}
                >
                  Otro
                </button>
              </div>

              {warrantyMaxCustomMode && (
                <div className="max-w-xs space-y-1 pt-1">
                  <label
                    htmlFor="warranty-max-replacements-input"
                    className="block text-xs font-medium text-nx-ink-2"
                  >
                    Cantidad máxima (1 a 10)
                  </label>
                  <input
                    id="warranty-max-replacements-input"
                    type="number"
                    inputMode="numeric"
                    step={1}
                    disabled={isReadOnly || warrantyPolicyMutation.isPending}
                    value={warrantyMaxCustomInput}
                    onChange={(e) => {
                      setWarrantyMaxCustomInput(e.target.value);
                      setWarrantyMaxError(null);
                    }}
                    placeholder="Ej. 5"
                    className={`w-full h-11 px-3 rounded-xl border text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none disabled:bg-nx-surface-2 ${
                      warrantyMaxError
                        ? 'border-red-500 bg-red-50/20 dark:bg-red-950/40'
                        : 'border-nx-border-strong bg-nx-surface focus:border-purple-600'
                    }`}
                  />
                  {warrantyMaxError && (
                    <p className="text-xs text-red-700 dark:text-red-300 font-medium">
                      {warrantyMaxError}
                    </p>
                  )}
                </div>
              )}

              {!warrantyMaxCustomMode && warrantyMaxError && (
                <p className="text-xs text-red-700 dark:text-red-300 font-medium">
                  {warrantyMaxError}
                </p>
              )}
            </div>

            {/* 9C. Al llegar al límite */}
            <div className="pt-4 border-t border-nx-border space-y-2.5">
              <div>
                <p className="text-xs font-semibold text-nx-ink">
                  Al llegar al límite
                </p>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  {effectiveWarrantyMaxDraft === null
                    ? 'Aplica cuando definís un límite de reemplazos por unidad vendida.'
                    : 'Definí qué ocurre si una unidad ya alcanzó el límite de reemplazos permitidos.'}
                </p>
              </div>

              <div
                className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${
                  effectiveWarrantyMaxDraft === null ? 'opacity-60' : ''
                }`}
                role="radiogroup"
                aria-label="Al llegar al límite"
              >
                <label
                  className={`p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    warrantyLimitActionDraft === 'REQUIRE_AUTHORIZATION'
                      ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/30'
                      : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                  } ${
                    isReadOnly || effectiveWarrantyMaxDraft === null
                      ? 'cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name="warrantyLimitAction"
                    value="REQUIRE_AUTHORIZATION"
                    disabled={
                      isReadOnly ||
                      warrantyPolicyMutation.isPending ||
                      effectiveWarrantyMaxDraft === null
                    }
                    checked={warrantyLimitActionDraft === 'REQUIRE_AUTHORIZATION'}
                    onChange={() =>
                      setWarrantyLimitActionDraft('REQUIRE_AUTHORIZATION')
                    }
                    className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-nx-ink block">
                      Permitir con autorización del encargado
                    </span>
                    <span className="text-xs text-nx-ink-2 block leading-relaxed">
                      El encargado puede aprobar un reemplazo adicional ingresando su PIN y el motivo.
                    </span>
                  </div>
                </label>

                <label
                  className={`p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    warrantyLimitActionDraft === 'BLOCK'
                      ? 'border-purple-600 bg-purple-50/60 dark:bg-purple-950/30'
                      : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                  } ${
                    isReadOnly || effectiveWarrantyMaxDraft === null
                      ? 'cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name="warrantyLimitAction"
                    value="BLOCK"
                    disabled={
                      isReadOnly ||
                      warrantyPolicyMutation.isPending ||
                      effectiveWarrantyMaxDraft === null
                    }
                    checked={warrantyLimitActionDraft === 'BLOCK'}
                    onChange={() => setWarrantyLimitActionDraft('BLOCK')}
                    className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
                  />
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-nx-ink block">
                      Bloquear
                    </span>
                    <span className="text-xs text-nx-ink-2 block leading-relaxed">
                      Impide aprobar más reemplazos sobre esa unidad cuando ya llegó al límite.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {!isReadOnly && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={
                    warrantyPolicyMutation.isPending || !hasWarrantyPolicyChanges
                  }
                  onClick={handleSaveWarrantyPolicy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {warrantyPolicyMutation.isPending ? (
                    <CircleNotch size={14} className="animate-spin" />
                  ) : (
                    <FloppyDisk size={14} weight="bold" />
                  )}
                  <span>Guardar política de garantías</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Advertencia de política sensible */}
      {pendingSensitiveChange && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 animate-scaleUp">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-300">
              <Warning size={28} weight="fill" />
              <h3 className="text-sm font-semibold text-nx-ink">
                {pendingSensitiveChange.title}
              </h3>
            </div>
            <p className="text-xs text-nx-ink-2 leading-relaxed">
              {pendingSensitiveChange.warning}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingSensitiveChange(null)}
                className="px-3.5 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSensitive}
                className="px-4 py-2 text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-xl"
              >
                Comprendo el riesgo, activar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Crear / Editar Banco */}
      {isBankModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-nx-surface rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4 animate-scaleUp">
            <h3 className="text-sm font-semibold text-nx-ink">
              {editingBank ? 'Editar banco' : 'Registrar nuevo banco'}
            </h3>

            <form onSubmit={handleSaveBank} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                  Nombre del banco *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. BAC Credomatic, BANPRO, LAFISE"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full text-xs py-2 px-3 border border-nx-border-strong rounded-xl focus:outline-none focus:ring-1 focus:ring-nx-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                  Código o sigla (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej. BAC, BP, LAF"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="w-full text-xs py-2 px-3 border border-nx-border-strong rounded-xl uppercase font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsBankModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={bankMutation.isPending}
                  className="px-4 py-2 text-xs font-medium bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl"
                >
                  {bankMutation.isPending ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
