import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  Tag,
  PencilSimple,
  Trash,
  Check,
  WarningCircle,
  ShieldCheck,
} from '@phosphor-icons/react';
import {
  PosCategory,
  type WarrantyUnit,
  getPosCategories,
  createPosCategory,
  updatePosCategory,
  deletePosCategory,
} from 'api-client';
import { useAuthStore } from '../../../store/auth.store';
import {
  isPharmacyIndustry,
  inferIsMedicineCategoryFromName,
} from '../../../utils/productIndustryRules';

interface CategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCategoriesChanged: () => void;
  onCategoryCreated?: (category: PosCategory) => void;
  warrantiesEnabled?: boolean;
  isPharmacy?: boolean;
}

const PRESET_COLORS = [
  '#3B82F6', // Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#06B6D4', // Cyan
  '#64748B', // Slate
];

export const CategoriesModal: React.FC<CategoriesModalProps> = ({
  isOpen,
  onClose,
  onCategoriesChanged,
  onCategoryCreated,
  warrantiesEnabled,
  isPharmacy,
}) => {
  const user = useAuthStore((s) => s.user);
  const showWarranty =
    warrantiesEnabled !== undefined
      ? Boolean(warrantiesEnabled)
      : Boolean(user?.business?.warrantiesEnabled);
  const showPharmacyCategoryType =
    isPharmacy !== undefined
      ? Boolean(isPharmacy)
      : isPharmacyIndustry((user as any)?.business);

  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3B82F6');
  const [isMedicineCategory, setIsMedicineCategory] = useState(true);
  const isMedicineCategoryTouchedRef = useRef(false);
  const [warrantyEnabled, setWarrantyEnabled] = useState(false);
  const [warrantyDuration, setWarrantyDuration] = useState('');
  const [warrantyUnit, setWarrantyUnit] = useState<WarrantyUnit | ''>('MONTHS');
  const [warrantyTerms, setWarrantyTerms] = useState('');
  const [warrantyRequiresSerial, setWarrantyRequiresSerial] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Deletion confirm state
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadCategories = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getPosCategories();
      setCategories(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'No se pudieron cargar las categorías.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadCategories();
      resetForm();
    }
  }, [isOpen]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setColor('#3B82F6');
    setIsMedicineCategory(true);
    isMedicineCategoryTouchedRef.current = false;
    setWarrantyEnabled(false);
    setWarrantyDuration('');
    setWarrantyUnit('MONTHS');
    setWarrantyTerms('');
    setWarrantyRequiresSerial(false);
    setError(null);
    setSuccess(null);
    setDeletingId(null);
  };

  const handleStartEdit = (cat: PosCategory) => {
    setEditingId(cat.id);
    setName(cat.name);
    setColor(cat.color || '#3B82F6');
    setIsMedicineCategory(cat.isMedicineCategory !== false);
    isMedicineCategoryTouchedRef.current = true;
    setWarrantyEnabled(Boolean(cat.warrantyEnabled));
    setWarrantyDuration(
      cat.warrantyDuration !== undefined && cat.warrantyDuration !== null
        ? String(cat.warrantyDuration)
        : '',
    );
    setWarrantyUnit(cat.warrantyUnit || 'MONTHS');
    setWarrantyTerms(cat.warrantyTerms || '');
    setWarrantyRequiresSerial(Boolean(cat.warrantyRequiresSerial));
    setError(null);
    setSuccess(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('El nombre de la categoría es obligatorio.');
      return;
    }

    const payload: {
      name: string;
      color: string;
      isMedicineCategory?: boolean;
      warrantyEnabled?: boolean;
      warrantyDuration?: number | null;
      warrantyUnit?: WarrantyUnit | null;
      warrantyTerms?: string | null;
      warrantyRequiresSerial?: boolean;
    } = { name: trimmed, color };

    if (showPharmacyCategoryType) {
      payload.isMedicineCategory = isMedicineCategory;
    }

    // 358c: solo enviar campos de garantía cuando el módulo está activo
    if (showWarranty) {
      if (warrantyEnabled) {
        const durStr = warrantyDuration.trim();
        const durNum = Number(durStr);
        if (!durStr || !Number.isInteger(durNum) || durNum <= 0) {
          setError('Indicá un plazo de garantía entero mayor a 0.');
          return;
        }
        if (warrantyUnit !== 'DAYS' && warrantyUnit !== 'MONTHS') {
          setError('Seleccioná la unidad del plazo de garantía (días o meses).');
          return;
        }
        payload.warrantyEnabled = true;
        payload.warrantyDuration = durNum;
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

    setIsSaving(true);
    setError(null);
    setSuccess(null);

    try {
      if (editingId) {
        await updatePosCategory(editingId, payload);
        setSuccess('Categoría actualizada correctamente.');
      } else {
        const created = await createPosCategory(payload);
        setSuccess('Categoría creada correctamente.');
        if (onCategoryCreated && created) {
          resetForm();
          await loadCategories();
          onCategoriesChanged();
          onCategoryCreated(created);
          return;
        }
      }
      resetForm();
      await loadCategories();
      onCategoriesChanged();
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'No se pudo guardar la categoría.';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setIsSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await deletePosCategory(id);
      setSuccess('Categoría eliminada.');
      setDeletingId(null);
      await loadCategories();
      onCategoriesChanged();
    } catch (err: any) {
      if (err?.response?.data?.code === 'CATEGORY_HAS_PRODUCTS' || err?.response?.status === 409) {
        setError(
          err?.response?.data?.message ||
            'No se puede eliminar la categoría porque tiene productos asignados. Cambia de categoría sus productos primero.',
        );
      } else {
        setError(err?.response?.data?.message || 'No se pudo eliminar la categoría.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[65] overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div className="relative bg-nx-surface rounded-2xl shadow-xl border border-nx-border w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-sm">
              <Tag size={20} weight="duotone" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-nx-ink">
                Administrar categorías
              </h2>
              <p className="text-xs text-nx-ink-2">
                Crea, edita o elimina las categorías de tus productos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 flex items-center justify-center rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
            aria-label="Cerrar modal"
          >
            <X size={20} />
          </button>
        </div>

        {/* Mensajes de error o éxito */}
        {error && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
            <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
            <p className="leading-snug">{error}</p>
          </div>
        )}
        {success && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            <Check size={18} className="shrink-0 text-emerald-600 dark:text-emerald-300 mt-0.5" />
            <p className="leading-snug">{success}</p>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Formulario de creación / edición */}
          <form onSubmit={handleSave} className="p-4 bg-nx-surface-2/70 border border-nx-border rounded-2xl space-y-3">
            <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
              {editingId ? 'Editar categoría' : 'Nueva categoría'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                Nombre de la categoría <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setName(nextName);
                  if (
                    showPharmacyCategoryType &&
                    !editingId &&
                    !isMedicineCategoryTouchedRef.current
                  ) {
                    setIsMedicineCategory(inferIsMedicineCategoryFromName(nextName));
                  }
                }}
                placeholder="Ej. Bebidas, Carnes, Abarrotes..."
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 shadow-2xs"
                maxLength={60}
                required
              />
            </div>

            {/* Casilla de farmacia: ¿Es de medicamentos? (373c) */}
            {showPharmacyCategoryType && (
              <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-nx-border-strong bg-nx-surface cursor-pointer">
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-nx-ink">
                    Es de medicamentos
                  </span>
                  <span className="block text-xs text-nx-ink-2 mt-0.5">
                    Los productos nuevos en esta categoría se cargan como
                    medicamento. Desmarcala para insumos, curación, higiene o
                    accesorios.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={isMedicineCategory}
                  onChange={(e) => {
                    isMedicineCategoryTouchedRef.current = true;
                    setIsMedicineCategory(e.target.checked);
                  }}
                  className="w-5 h-5 mt-0.5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
                />
              </label>
            )}

            {/* Selector de color */}
            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1.5">
                Color de identificación
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      color.toLowerCase() === c.toLowerCase()
                        ? 'border-nx-ink scale-110 shadow-xs ring-2 ring-purple-400'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            {/* Sección Garantía (solo si el módulo Garantías está activo) */}
            {showWarranty && (
              <div className="pt-2 border-t border-nx-border space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck size={16} className="text-purple-700 dark:text-purple-300 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-nx-ink">Garantía</p>
                      <p className="text-xs text-nx-ink-2">
                        Aplica por defecto a los productos de esta categoría
                      </p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      aria-label="Activar garantía en categoría"
                      checked={warrantyEnabled}
                      onChange={(e) => {
                        setWarrantyEnabled(e.target.checked);
                        setError(null);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-nx-border-strong peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-nx-border-strong after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600" />
                  </label>
                </div>

                {warrantyEnabled && (
                  <div className="space-y-3 pl-0 sm:pl-2">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="cat-warranty-duration"
                          className="block text-xs font-medium text-nx-ink-2 mb-1"
                        >
                          Plazo <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="cat-warranty-duration"
                          type="number"
                          min={1}
                          step={1}
                          value={warrantyDuration}
                          onChange={(e) => {
                            setWarrantyDuration(e.target.value);
                            setError(null);
                          }}
                          placeholder="Ej. 12"
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cat-warranty-unit"
                          className="block text-xs font-medium text-nx-ink-2 mb-1"
                        >
                          Unidad <span className="text-red-500">*</span>
                        </label>
                        <select
                          id="cat-warranty-unit"
                          value={warrantyUnit}
                          onChange={(e) => {
                            setWarrantyUnit(e.target.value as WarrantyUnit | '');
                            setError(null);
                          }}
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                        >
                          <option value="">Elegí unidad</option>
                          <option value="DAYS">Días</option>
                          <option value="MONTHS">Meses</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="cat-warranty-terms"
                        className="block text-xs font-medium text-nx-ink-2 mb-1"
                      >
                        Condiciones (opcional)
                      </label>
                      <textarea
                        id="cat-warranty-terms"
                        rows={2}
                        value={warrantyTerms}
                        onChange={(e) => setWarrantyTerms(e.target.value)}
                        placeholder="Ej. Cubre defectos de fábrica. No aplica por mal uso o golpe."
                        className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 resize-y"
                      />
                    </div>

                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={warrantyRequiresSerial}
                        onChange={(e) => setWarrantyRequiresSerial(e.target.checked)}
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

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={isSaving || !name.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white hover:bg-purple-700 font-semibold text-xs transition-colors shadow-2xs disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {editingId ? (
                  <>
                    <Check size={16} weight="bold" />
                    <span>Guardar cambios</span>
                  </>
                ) : (
                  <>
                    <Plus size={16} weight="bold" />
                    <span>Agregar categoría</span>
                  </>
                )}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          {/* Listado de categorías */}
          <div>
            <h3 className="text-xs font-bold text-nx-ink-2 mb-2.5">
              Categorías registradas ({categories.length})
            </h3>

            {isLoading ? (
              <div className="py-8 text-center text-xs text-nx-ink-2">
                <div className="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                Cargando categorías...
              </div>
            ) : categories.length === 0 ? (
              <p className="text-xs text-nx-ink-2 italic py-4 text-center">
                No hay categorías creadas aún.
              </p>
            ) : (
              <div className="space-y-2">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-nx-border bg-nx-surface hover:bg-nx-surface-2/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color || '#94A3B8' }}
                      />
                      <span className="text-xs font-semibold text-nx-ink truncate">
                        {cat.name}
                      </span>
                      {showPharmacyCategoryType && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                            cat.isMedicineCategory === false
                              ? 'bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong'
                              : 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-800/60'
                          }`}
                        >
                          {cat.isMedicineCategory === false
                            ? 'Insumos'
                            : 'Medicamentos'}
                        </span>
                      )}
                      {showWarranty && cat.warrantyEnabled && cat.warrantyDuration && cat.warrantyUnit && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60 text-xs font-medium">
                          Garantía: {cat.warrantyDuration}{' '}
                          {cat.warrantyUnit === 'DAYS'
                            ? cat.warrantyDuration === 1
                              ? 'día'
                              : 'días'
                            : cat.warrantyDuration === 1
                              ? 'mes'
                              : 'meses'}
                          {cat.warrantyRequiresSerial ? ' · Serie' : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(cat)}
                        className="w-11 h-11 flex items-center justify-center rounded-xl text-nx-ink-2 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/60 transition-colors"
                        title="Editar nombre y color"
                        aria-label="Editar"
                      >
                        <PencilSimple size={18} />
                      </button>

                      {deletingId === cat.id ? (
                        <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/40 p-1 rounded-xl border border-red-200 dark:border-red-800/60">
                          <span className="text-xs text-red-700 dark:text-red-300 font-medium px-2">¿Eliminar?</span>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat.id)}
                            disabled={isSaving}
                            className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(null)}
                            className="min-h-[36px] px-2 rounded-lg bg-nx-surface border border-nx-border-strong text-nx-ink-2 text-xs font-medium hover:bg-nx-surface-2"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingId(cat.id);
                            setError(null);
                          }}
                          className="w-11 h-11 flex items-center justify-center rounded-xl text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
                          title="Eliminar categoría"
                          aria-label="Eliminar"
                        >
                          <Trash size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-nx-border flex justify-end bg-nx-surface-2/50">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 transition-colors shadow-2xs"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

