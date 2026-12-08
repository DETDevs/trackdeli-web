import React, { useState } from 'react';
import { X, Tag, Plus, Check, PencilSimple } from '@phosphor-icons/react';
import { ExpenseCategory } from '../../types/finances';
import {
  useCreateExpenseCategory,
  useUpdateExpenseCategory,
} from '../../hooks/useFinances';

interface ManageExpenseCategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: ExpenseCategory[];
}

const PRESET_COLORS = [
  '#3B82F6', // Blue
  '#10B981', // Emerald
  '#8B5CF6', // Purple
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#06B6D4', // Cyan
  '#EC4899', // Pink
  '#64748B', // Slate
];

export const ManageExpenseCategoriesModal: React.FC<ManageExpenseCategoriesModalProps> = ({
  isOpen,
  onClose,
  categories,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [error, setError] = useState<string | null>(null);

  const createCategoryMutation = useCreateExpenseCategory();
  const updateCategoryMutation = useUpdateExpenseCategory();

  if (!isOpen) return null;

  const handleStartCreate = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setColor(PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)]);
    setError(null);
    setIsCreating(true);
  };

  const handleStartEdit = (cat: ExpenseCategory) => {
    setIsCreating(false);
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setColor(cat.color || PRESET_COLORS[0]);
    setError(null);
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingCategory(null);
    setName('');
    setDescription('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre de la categoría es obligatorio');
      return;
    }

    setError(null);

    if (editingCategory) {
      await updateCategoryMutation.mutateAsync({
        id: editingCategory.id,
        dto: {
          name: name.trim(),
          description: description.trim() || undefined,
          color,
        },
      });
      setEditingCategory(null);
    } else {
      await createCategoryMutation.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        color,
      });
      setIsCreating(false);
    }

    setName('');
    setDescription('');
  };

  const handleToggleActive = async (cat: ExpenseCategory) => {
    await updateCategoryMutation.mutateAsync({
      id: cat.id,
      dto: { isActive: !cat.isActive },
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-scale-in flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-nx-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center">
              <Tag size={18} weight="bold" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-nx-ink">Categorías de Gastos</h3>
              <p className="text-xs text-nx-ink-2">Organiza tus costos operativos</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Formulario de creación o edición */}
          {(isCreating || editingCategory) && (
            <form
              onSubmit={handleSubmit}
              className="p-4 rounded-xl bg-nx-surface-2 border border-nx-border space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-nx-ink">
                  {editingCategory ? 'Editar Categoría' : 'Nueva Categoría'}
                </span>
                <button
                  type="button"
                  onClick={handleCancelForm}
                  className="text-xs text-nx-ink-3 hover:text-nx-ink"
                >
                  Cancelar
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">Nombre *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: Alquiler, Servicios Básicos, Salarios..."
                  autoFocus
                  required
                  className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface focus:outline-none focus:border-nx-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                  Descripción (opcional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalles sobre lo que agrupa esta categoría"
                  className="w-full h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface focus:outline-none focus:border-nx-ink"
                />
              </div>

              {/* Selector de color */}
              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1.5">Color</label>
                <div className="flex items-center gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                        color === c ? 'scale-115 ring-2 ring-nx-ink ring-offset-2' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-rose-600 dark:text-rose-300 font-medium">{error}</p>}

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={
                    createCategoryMutation.isPending || updateCategoryMutation.isPending
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <Check size={13} weight="bold" />
                  <span>{editingCategory ? 'Actualizar' : 'Guardar'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Botón para añadir si no está abierto el formulario */}
          {!isCreating && !editingCategory && (
            <button
              onClick={handleStartCreate}
              className="w-full py-2.5 border-2 border-dashed border-nx-border-strong hover:border-nx-border-strong rounded-xl text-xs font-semibold text-nx-ink-2 hover:text-nx-ink flex items-center justify-center gap-1.5 transition-colors cursor-pointer bg-nx-surface"
            >
              <Plus size={14} weight="bold" />
              <span>Añadir nueva categoría</span>
            </button>
          )}

          {/* Lista de categorías */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-nx-ink-3 uppercase tracking-wider block">
              Categorías registradas ({categories.length})
            </span>

            {categories.length === 0 ? (
              <p className="text-xs text-nx-ink-3 italic py-4 text-center">
                Aún no has registrado ninguna categoría.
              </p>
            ) : (
              <div className="divide-y divide-nx-border rounded-xl border border-nx-border bg-nx-surface overflow-hidden">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-nx-surface-2/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color || '#3B82F6' }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold truncate ${
                              cat.isActive ? 'text-nx-ink' : 'text-nx-ink-3 line-through'
                            }`}
                          >
                            {cat.name}
                          </span>
                          {!cat.isActive && (
                            <span className="text-xs text-nx-ink-3 bg-nx-surface-2 px-1.5 py-0.5 rounded">
                              Inactiva
                            </span>
                          )}
                        </div>
                        {cat.description && (
                          <p className="text-xs text-nx-ink-3 truncate">{cat.description}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleStartEdit(cat)}
                        className="p-1.5 text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <PencilSimple size={14} />
                      </button>
                      <button
                        onClick={() => handleToggleActive(cat)}
                        className={`text-xs font-semibold px-2 py-1 rounded-md transition-colors ${
                          cat.isActive
                            ? 'text-nx-ink-2 hover:bg-nx-surface-2'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                        }`}
                      >
                        {cat.isActive ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-nx-border flex justify-end shrink-0 bg-nx-surface-2/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 rounded-xl transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
