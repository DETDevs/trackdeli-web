import React, { useState } from 'react';
import { X, Scales, FloppyDisk, WarningCircle } from '@phosphor-icons/react';
import { createPosUnit, type PosUnit } from 'api-client';

interface CreateUnitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (unit: PosUnit) => void;
  businessId?: string;
}

export const CreateUnitModal: React.FC<CreateUnitModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  businessId,
}) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [allowsDecimals, setAllowsDecimals] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();

    if (!cleanCode) {
      setError('El código de la unidad es obligatorio.');
      return;
    }
    if (cleanCode.length > 10) {
      setError('El código no puede superar los 10 caracteres.');
      return;
    }
    if (!cleanName) {
      setError('El nombre de la unidad es obligatorio.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const created = await createPosUnit(
        {
          code: cleanCode,
          name: cleanName,
          allowsDecimals,
        },
        businessId,
      );
      setCode('');
      setName('');
      setAllowsDecimals(false);
      onCreated(created);
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'No se pudo crear la unidad de medida. Verificá que el código no esté repetido.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-nx-surface rounded-2xl shadow-xl overflow-hidden border border-nx-border-strong">
        <div className="flex items-center justify-between p-4 border-b border-nx-border bg-nx-surface-2/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-xs">
              <Scales size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-nx-ink">Nueva unidad de medida</h3>
              <p className="text-xs text-nx-ink-2">Creá una unidad personalizada para el catálogo</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2 text-xs text-red-800 dark:text-red-200">
              <WarningCircle size={16} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-nx-ink mb-1">
              Código corto <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Ej. ROLLO, DOC, MT"
              maxLength={10}
              className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs font-mono font-bold text-nx-ink uppercase focus:outline-none focus:border-purple-600"
              autoFocus
            />
            <p className="mt-1 text-xs text-nx-ink-2">Máximo 10 letras o números.</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-nx-ink mb-1">
              Nombre descriptivo <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Rollo, Docena, Metro"
              maxLength={100}
              className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-purple-600"
            />
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer hover:bg-nx-surface-2">
            <input
              type="checkbox"
              checked={allowsDecimals}
              onChange={(e) => setAllowsDecimals(e.target.checked)}
              className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong mt-0.5"
            />
            <div className="text-xs">
              <span className="font-semibold text-nx-ink block">
                Se vende por peso o medida (acepta decimales)
              </span>
              <span className="text-nx-ink-2 block mt-0.5">
                Permite registrar cantidades fraccionarias en ventas e inventario (ej. 0.5 o 2.75).
              </span>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[40px] px-4 rounded-xl bg-purple-600 text-white hover:bg-purple-700 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{isSubmitting ? 'Guardando...' : 'Guardar unidad'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
