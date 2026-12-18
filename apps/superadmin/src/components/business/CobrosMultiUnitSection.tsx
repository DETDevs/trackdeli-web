import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  PencilSimple,
  Power,
  WarningCircle,
  Buildings,
  GraduationCap,
  Drop,
  CheckCircle,
  CircleNotch,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import apiClient from '../../lib/apiClient';
import { Modal } from '../ui/Modal';
import type { CobrosVertical } from '../../hooks/useBusinessProducts';
import {
  useCobrosUnits,
  useCreateCobrosUnit,
  useUpdateCobrosUnit,
  extractCobrosApiError,
  type CobrosUnitItem,
} from '../../hooks/useCobrosUnits';

const VERTICAL_OPTIONS: Array<{ value: CobrosVertical; label: string }> = [
  { value: 'COLEGIO', label: 'Colegio' },
  { value: 'AGUA', label: 'Comité de agua' },
  { value: 'GENERICO', label: 'Genérico' },
];

function getVerticalLabel(vertical: CobrosVertical): string {
  return VERTICAL_OPTIONS.find((v) => v.value === vertical)?.label || 'Colegio';
}

function VerticalBadge({ vertical }: { vertical: CobrosVertical }) {
  const Icon =
    vertical === 'AGUA' ? Drop : vertical === 'GENERICO' ? Buildings : GraduationCap;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
      <Icon size={12} weight="bold" />
      <span>{getVerticalLabel(vertical)}</span>
    </span>
  );
}

interface UnitFormState {
  name: string;
  verticalType: CobrosVertical;
  receiptPrefix: string;
  studentPrefix: string;
  receiptTitle: string;
  receiptTaxId: string;
  receiptPhone: string;
  receiptAddress: string;
  receiptFooter: string;
  isDefault: boolean;
}

function buildEmptyUnitForm(defaultVertical: CobrosVertical): UnitFormState {
  return {
    name: '',
    verticalType: defaultVertical,
    receiptPrefix: '',
    studentPrefix: defaultVertical === 'COLEGIO' ? 'A' : 'C',
    receiptTitle: '',
    receiptTaxId: '',
    receiptPhone: '',
    receiptAddress: '',
    receiptFooter: '',
    isDefault: false,
  };
}

function buildUnitFormFromItem(unit: CobrosUnitItem): UnitFormState {
  return {
    name: unit.name || '',
    verticalType: unit.verticalType || 'COLEGIO',
    receiptPrefix: unit.receiptPrefix || '',
    studentPrefix: unit.studentPrefix || (unit.verticalType === 'COLEGIO' ? 'A' : 'C'),
    receiptTitle: unit.receiptTitle || '',
    receiptTaxId: unit.receiptTaxId || '',
    receiptPhone: unit.receiptPhone || '',
    receiptAddress: unit.receiptAddress || '',
    receiptFooter: unit.receiptFooter || '',
    isDefault: Boolean(unit.isDefault),
  };
}

interface CobrosMultiUnitSectionProps {
  businessId: string;
  cobrosMultiUnitEnabled: boolean;
  defaultVertical?: CobrosVertical | null;
}

export const CobrosMultiUnitSection: React.FC<CobrosMultiUnitSectionProps> = ({
  businessId,
  cobrosMultiUnitEnabled,
  defaultVertical,
}) => {
  const queryClient = useQueryClient();
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingUnitId, setTogglingUnitId] = useState<string | null>(null);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<CobrosUnitItem | null>(null);
  const [form, setForm] = useState<UnitFormState>(() =>
    buildEmptyUnitForm(defaultVertical || 'GENERICO'),
  );
  const [modalError, setModalError] = useState<string | null>(null);

  // Solo consulta /cobros/units cuando multi-unidad está activo (0 llamadas si está apagado)
  const unitsQuery = useCobrosUnits(businessId, cobrosMultiUnitEnabled, true);
  const createUnitMutation = useCreateCobrosUnit(businessId);
  const updateUnitMutation = useUpdateCobrosUnit(businessId);

  const toggleMultiUnitMutation = useMutation({
    mutationFn: async (nextVal: boolean) => {
      const { data } = await apiClient.patch(`/superadmin/businesses/${businessId}`, {
        cobrosMultiUnitEnabled: nextVal,
      });
      return data;
    },
    onSuccess: (_data, nextVal) => {
      setToggleError(null);
      setActionError(null);
      toast.success(
        nextVal
          ? 'Múltiples unidades de cobro activadas'
          : 'Múltiples unidades de cobro desactivadas',
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-cobros-units', businessId] });
    },
    onError: (err: any) => {
      const msg = extractCobrosApiError(
        err,
        'No se pudo cambiar la configuración de múltiples unidades de cobro.',
      );
      setToggleError(msg);
      toast.error(msg);
    },
  });

  const handleToggleMultiUnit = () => {
    setToggleError(null);
    toggleMultiUnitMutation.mutate(!cobrosMultiUnitEnabled);
  };

  const openCreateModal = () => {
    setEditingUnit(null);
    setForm(buildEmptyUnitForm('GENERICO'));
    setModalError(null);
    setActionError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (unit: CobrosUnitItem) => {
    setEditingUnit(unit);
    setForm(buildUnitFormFromItem(unit));
    setModalError(null);
    setActionError(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (createUnitMutation.isPending || updateUnitMutation.isPending) return;
    setIsModalOpen(false);
    setEditingUnit(null);
    setModalError(null);
  };

  const handleVerticalChange = (nextVertical: CobrosVertical) => {
    setForm((prev) => {
      const prevAutoPrefix = prev.verticalType === 'COLEGIO' ? 'A' : 'C';
      const shouldUpdateStudentPrefix =
        !editingUnit &&
        (prev.studentPrefix.trim() === '' || prev.studentPrefix.toUpperCase() === prevAutoPrefix);
      return {
        ...prev,
        verticalType: nextVertical,
        studentPrefix: shouldUpdateStudentPrefix
          ? nextVertical === 'COLEGIO'
            ? 'A'
            : 'C'
          : prev.studentPrefix,
      };
    });
  };

  const handleSubmitUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setModalError('El nombre de la unidad es obligatorio.');
      return;
    }

    const trimmedPrefix = form.receiptPrefix.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,10}$/.test(trimmedPrefix)) {
      setModalError(
        'El prefijo de recibo debe tener entre 1 y 10 caracteres (letras, números o guion).',
      );
      return;
    }

    const trimmedStudentPrefix = form.studentPrefix.trim().toUpperCase();
    if (trimmedStudentPrefix && !/^[A-Z0-9-]{1,10}$/.test(trimmedStudentPrefix)) {
      setModalError(
        'El prefijo de código debe tener entre 1 y 10 caracteres (letras, números o guion).',
      );
      return;
    }

    const payload = {
      name: trimmedName,
      verticalType: form.verticalType,
      receiptPrefix: trimmedPrefix,
      studentPrefix:
        trimmedStudentPrefix || (form.verticalType === 'COLEGIO' ? 'A' : 'C'),
      receiptTitle: form.receiptTitle.trim() || null,
      receiptTaxId: form.receiptTaxId.trim() || null,
      receiptPhone: form.receiptPhone.trim() || null,
      receiptAddress: form.receiptAddress.trim() || null,
      receiptFooter: form.receiptFooter.trim() || null,
      isDefault: form.isDefault,
    };

    try {
      if (editingUnit) {
        await updateUnitMutation.mutateAsync({
          unitId: editingUnit.id,
          dto: payload,
        });
        toast.success(`Unidad «${trimmedName}» actualizada`);
      } else {
        await createUnitMutation.mutateAsync(payload);
        toast.success(`Unidad «${trimmedName}» creada`);
      }
      setIsModalOpen(false);
      setEditingUnit(null);
      setModalError(null);
    } catch (err: any) {
      const msg = extractCobrosApiError(
        err,
        editingUnit
          ? 'No se pudo actualizar la unidad de cobro.'
          : 'No se pudo crear la unidad de cobro.',
      );
      setModalError(msg);
      toast.error(msg);
    }
  };

  const handleToggleUnitActive = async (unit: CobrosUnitItem) => {
    setActionError(null);
    setTogglingUnitId(unit.id);
    try {
      await updateUnitMutation.mutateAsync({
        unitId: unit.id,
        dto: { isActive: !unit.isActive },
      });
      toast.success(
        unit.isActive
          ? `Unidad «${unit.name}» desactivada`
          : `Unidad «${unit.name}» reactivada`,
      );
    } catch (err: any) {
      const msg = extractCobrosApiError(
        err,
        unit.isActive
          ? 'No se pudo desactivar la unidad de cobro.'
          : 'No se pudo reactivar la unidad de cobro.',
      );
      setActionError(msg);
      toast.error(msg);
    } finally {
      setTogglingUnitId(null);
    }
  };

  const units = unitsQuery.data?.data ?? [];
  const activeCount = units.filter((u) => u.isActive).length;
  const isSavingModal = createUnitMutation.isPending || updateUnitMutation.isPending;

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs sm:text-sm text-nx-ink focus:outline-none focus:border-nx-ink';

  return (
    <div className="py-4 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-nx-ink">
            Múltiples unidades de cobro
          </p>
          <p className="text-[13px] text-nx-ink-2 mt-0.5 leading-relaxed">
            Permite cobrar varios rubros o entidades (por ejemplo, Colegio y Parroquia)
            desde una misma caja, cada una con su prefijo de recibo y reglas propias.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={cobrosMultiUnitEnabled}
          aria-label="Múltiples unidades de cobro"
          disabled={toggleMultiUnitMutation.isPending}
          onClick={handleToggleMultiUnit}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
            toggleMultiUnitMutation.isPending
              ? 'opacity-60 cursor-not-allowed'
              : 'cursor-pointer'
          } ${cobrosMultiUnitEnabled ? 'bg-nx-btn-primary-bg' : 'bg-nx-border-strong'}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
              cobrosMultiUnitEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {toggleError && (
        <div
          role="alert"
          data-testid="cobros-multi-unit-toggle-error"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
        >
          <WarningCircle
            size={16}
            weight="fill"
            className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
          />
          <p className="leading-relaxed">{toggleError}</p>
        </div>
      )}

      {cobrosMultiUnitEnabled && (
        <div className="p-4 rounded-xl bg-nx-surface-2/60 border border-nx-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs sm:text-sm font-semibold text-nx-ink">
                Unidades de cobro ({activeCount}{' '}
                {activeCount === 1 ? 'activa' : 'activas'})
              </h4>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                Cada unidad tiene su vertical, encabezado y numeración de recibo independiente.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer self-start sm:self-auto shrink-0"
            >
              <Plus size={14} weight="bold" />
              <span>Nueva unidad</span>
            </button>
          </div>

          {actionError && (
            <div
              role="alert"
              data-testid="cobros-unit-action-error"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
            >
              <WarningCircle
                size={16}
                weight="fill"
                className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
              />
              <p className="leading-relaxed">{actionError}</p>
            </div>
          )}

          {unitsQuery.isLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
              <CircleNotch size={16} className="animate-spin" />
              <span>Cargando unidades de cobro...</span>
            </div>
          ) : unitsQuery.isError ? (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
              <span>
                {extractCobrosApiError(
                  unitsQuery.error,
                  'No se pudieron cargar las unidades de cobro.',
                )}
              </span>
              <button
                type="button"
                onClick={() => unitsQuery.refetch()}
                className="px-2.5 py-1 rounded-lg border border-red-300 dark:border-red-700 font-semibold cursor-pointer shrink-0"
              >
                Reintentar
              </button>
            </div>
          ) : units.length === 0 ? (
            <p className="text-xs text-nx-ink-2 py-2">
              Todavía no hay unidades registradas. Creá la primera unidad con el botón «Nueva unidad».
            </p>
          ) : (
            <div className="space-y-2">
              {units.map((unit) => {
                const isRowBusy = togglingUnitId === unit.id;
                return (
                  <div
                    key={unit.id}
                    data-testid={`superadmin-cobros-unit-${unit.receiptPrefix}`}
                    className={`p-3.5 rounded-xl border bg-nx-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      unit.isActive
                        ? 'border-nx-border'
                        : 'border-nx-border opacity-70'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-nx-ink truncate">
                          {unit.name}
                        </span>
                        <VerticalBadge vertical={unit.verticalType} />
                        {unit.isDefault && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-nx-accent-soft text-nx-accent-ink border border-nx-accent-border">
                            <CheckCircle size={12} weight="fill" />
                            <span>Predeterminada</span>
                          </span>
                        )}
                        {!unit.isActive && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-3 border border-nx-border">
                            Inactiva
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-nx-ink-2">
                        <span>
                          Recibo:{' '}
                          <strong className="font-mono text-nx-ink">
                            {unit.receiptPrefix}
                          </strong>
                        </span>
                        <span>
                          Código:{' '}
                          <strong className="font-mono text-nx-ink">
                            {unit.studentPrefix}
                          </strong>
                        </span>
                        {unit.receiptTitle && unit.receiptTitle !== unit.name && (
                          <span className="truncate">
                            Encabezado: {unit.receiptTitle}
                          </span>
                        )}
                        {unit.receiptTaxId && (
                          <span>RUC: {unit.receiptTaxId}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => openEditModal(unit)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink transition-colors cursor-pointer"
                      >
                        <PencilSimple size={14} />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleToggleUnitActive(unit)}
                        className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          unit.isActive
                            ? 'border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                            : 'border-nx-border-strong text-nx-ink hover:bg-nx-surface-2'
                        }`}
                      >
                        <Power size={14} />
                        <span>
                          {isRowBusy
                            ? 'Guardando...'
                            : unit.isActive
                              ? 'Desactivar'
                              : 'Reactivar'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal Crear / Editar unidad de cobro */}
      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editingUnit ? 'Editar unidad de cobro' : 'Nueva unidad de cobro'}
        subtitle={
          editingUnit
            ? `Ajustá los datos de recibo y la vertical de «${editingUnit.name}».`
            : 'Definí el nombre, la vertical y el prefijo de recibo de la nueva unidad.'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitUnit} className="space-y-4">
          {modalError && (
            <div
              role="alert"
              data-testid="cobros-unit-modal-error"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
            >
              <WarningCircle
                size={16}
                weight="fill"
                className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
              />
              <p className="leading-relaxed">{modalError}</p>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label
                htmlFor="sa-unit-name"
                className="block text-xs font-semibold text-nx-ink mb-1"
              >
                Nombre de la unidad *
              </label>
              <input
                id="sa-unit-name"
                type="text"
                maxLength={120}
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. Parroquia"
                className={inputClass}
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-nx-ink mb-1.5">
                Vertical *
              </span>
              <div className="flex flex-wrap gap-1.5">
                {VERTICAL_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleVerticalChange(opt.value)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      form.verticalType === opt.value
                        ? 'border-nx-ink bg-nx-surface-2 text-nx-ink ring-1 ring-nx-ink'
                        : 'border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sa-unit-receipt-prefix"
                  className="block text-xs font-semibold text-nx-ink mb-1"
                >
                  Prefijo de recibo *
                </label>
                <input
                  id="sa-unit-receipt-prefix"
                  type="text"
                  maxLength={10}
                  required
                  value={form.receiptPrefix}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      receiptPrefix: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="Ej. PAR"
                  className={`${inputClass} font-mono uppercase`}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Único entre unidades activas (1 a 10 caracteres).
                </p>
              </div>

              <div>
                <label
                  htmlFor="sa-unit-student-prefix"
                  className="block text-xs font-semibold text-nx-ink mb-1"
                >
                  Prefijo de código
                </label>
                <input
                  id="sa-unit-student-prefix"
                  type="text"
                  maxLength={10}
                  value={form.studentPrefix}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      studentPrefix: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder={form.verticalType === 'COLEGIO' ? 'A' : 'C'}
                  className={`${inputClass} font-mono uppercase`}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Ej. A para alumnos o C para clientes.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-nx-border space-y-3">
              <p className="text-xs font-semibold text-nx-ink">
                Datos del recibo (opcional)
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sa-unit-receipt-title"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    Encabezado del recibo
                  </label>
                  <input
                    id="sa-unit-receipt-title"
                    type="text"
                    maxLength={180}
                    value={form.receiptTitle}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, receiptTitle: e.target.value }))
                    }
                    placeholder="Por defecto usa el nombre"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="sa-unit-receipt-tax-id"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    RUC / identificación
                  </label>
                  <input
                    id="sa-unit-receipt-tax-id"
                    type="text"
                    maxLength={60}
                    value={form.receiptTaxId}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, receiptTaxId: e.target.value }))
                    }
                    placeholder="Ej. J0310000012345"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sa-unit-receipt-phone"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    Teléfono
                  </label>
                  <input
                    id="sa-unit-receipt-phone"
                    type="text"
                    maxLength={40}
                    value={form.receiptPhone}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, receiptPhone: e.target.value }))
                    }
                    placeholder="Ej. 2255-0000"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    htmlFor="sa-unit-receipt-address"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    Dirección
                  </label>
                  <input
                    id="sa-unit-receipt-address"
                    type="text"
                    maxLength={500}
                    value={form.receiptAddress}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, receiptAddress: e.target.value }))
                    }
                    placeholder="Dirección que aparece en el recibo"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sa-unit-receipt-footer"
                  className="block text-xs font-medium text-nx-ink-2 mb-1"
                >
                  Pie del recibo
                </label>
                <textarea
                  id="sa-unit-receipt-footer"
                  rows={2}
                  maxLength={500}
                  value={form.receiptFooter}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, receiptFooter: e.target.value }))
                  }
                  placeholder="Mensaje opcional al final del recibo"
                  className="w-full p-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs sm:text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isDefault}
                disabled={Boolean(editingUnit && !editingUnit.isActive)}
                onChange={(e) =>
                  setForm((p) => ({ ...p, isDefault: e.target.checked }))
                }
                className="w-4 h-4 rounded border-nx-border-strong"
              />
              <span className="text-xs font-medium text-nx-ink">
                Marcar como unidad predeterminada
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              disabled={isSavingModal}
              onClick={closeModal}
              className="h-9 px-4 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSavingModal}
              className="h-9 px-4 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
            >
              {isSavingModal
                ? 'Guardando...'
                : editingUnit
                  ? 'Guardar cambios'
                  : 'Crear unidad'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
