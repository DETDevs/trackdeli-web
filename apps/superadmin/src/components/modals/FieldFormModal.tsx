import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';

export interface FieldFormValues {
  label: string;
  // 'LIST' (208c) solo se ofrece a los campos de negocio (allowListType); el editor de industrias no lo usa.
  dataType: 'TEXT' | 'NUMBER' | 'SELECT' | 'BOOLEAN' | 'DATE';
  options: string[];
  isRequired: boolean;
  isSearchable: boolean;
  showInPos: boolean;
  /** 208c: solo se envía para campos LIST. */
  allowCreateInline?: boolean;
}

interface FieldFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  initialValues?: FieldFormValues;
  isEditMode?: boolean;
  isKeyLocked?: boolean;
  isLoading?: boolean;
  /** 208c: ofrece el tipo "Lista (con opciones editables)" (campos de negocio). */
  allowListType?: boolean;
  onSubmit: (values: FieldFormValues) => void;
}

export const FieldFormModal: React.FC<FieldFormModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  initialValues,
  isEditMode,
  isKeyLocked,
  isLoading,
  allowListType,
  onSubmit,
}) => {
  const [label, setLabel] = useState('');
  const [dataType, setDataType] = useState<'TEXT' | 'NUMBER' | 'SELECT' | 'BOOLEAN' | 'DATE' | 'LIST'>('TEXT');
  const [optionsStr, setOptionsStr] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [isSearchable, setIsSearchable] = useState(false);
  const [showInPos, setShowInPos] = useState(false);
  const [allowCreateInline, setAllowCreateInline] = useState(true);

  useEffect(() => {
    if (isOpen) {
      if (initialValues) {
        setLabel(initialValues.label);
        setDataType(initialValues.dataType as typeof dataType);
        setOptionsStr(initialValues.options?.join(', ') || '');
        setIsRequired(initialValues.isRequired);
        setIsSearchable(initialValues.isSearchable);
        setShowInPos(initialValues.showInPos);
        setAllowCreateInline(initialValues.allowCreateInline ?? true);
      } else {
        setLabel('');
        setDataType('TEXT');
        setOptionsStr('');
        setIsRequired(false);
        setIsSearchable(false);
        setShowInPos(false);
        setAllowCreateInline(true);
      }
    }
  }, [isOpen, initialValues]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label) return;

    onSubmit({
      label,
      dataType: dataType as FieldFormValues['dataType'],
      options: dataType === 'SELECT' ? optionsStr.split(',').map(s => s.trim()).filter(Boolean) : [],
      isRequired,
      isSearchable,
      showInPos,
      ...(dataType === 'LIST' ? { allowCreateInline } : {}),
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-nx-ink-2 mb-1">Etiqueta del campo *</label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
            disabled={isKeyLocked && isEditMode}
            className={`w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink ${isKeyLocked && isEditMode ? 'bg-nx-surface-2' : ''}`}
          />
          {isKeyLocked && isEditMode && (
             <p className="text-xs text-nx-ink-3 mt-1">La etiqueta y tipo están bloqueados porque este campo ya tiene datos asociados.</p>
          )}
        </div>
        <div>
          <label className="block text-xs font-medium text-nx-ink-2 mb-1">Tipo de dato *</label>
          <select
            value={dataType}
            onChange={(e) => setDataType(e.target.value as any)}
            required
            disabled={isEditMode}
            className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink disabled:bg-nx-surface-2"
          >
            <option value="TEXT">Texto corto</option>
            <option value="NUMBER">Número</option>
            <option value="SELECT">Lista (Selector)</option>
            <option value="BOOLEAN">Si/No (Switch)</option>
            <option value="DATE">Fecha</option>
            {(allowListType || dataType === 'LIST') && (
              <option value="LIST">Lista (con opciones editables)</option>
            )}
          </select>
        </div>

        {dataType === 'LIST' && (
          <label className="flex items-start gap-2 text-sm text-nx-ink-2">
            <input
              type="checkbox"
              checked={allowCreateInline}
              onChange={(e) => setAllowCreateInline(e.target.checked)}
              className="mt-0.5 rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink"
            />
            <span>
              Permitir agregar al vuelo
              <span className="block text-xs text-nx-ink-3">
                Desde el POS se podrán crear opciones nuevas al registrar un producto.
              </span>
            </span>
          </label>
        )}

        {dataType === 'SELECT' && (
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">Opciones (separadas por coma) *</label>
            <input
              type="text"
              value={optionsStr}
              onChange={(e) => setOptionsStr(e.target.value)}
              required={dataType === 'SELECT'}
              placeholder="Opción 1, Opción 2, Opción 3"
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            />
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-nx-border">
          <label className="flex items-center gap-2 text-sm text-nx-ink-2">
            <input type="checkbox" checked={isRequired} onChange={e => setIsRequired(e.target.checked)} className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink" />
            Campo obligatorio
          </label>
          <label className="flex items-center gap-2 text-sm text-nx-ink-2">
            <input type="checkbox" checked={isSearchable} onChange={e => setIsSearchable(e.target.checked)} className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink" />
            Buscable (en la lista de negocios)
          </label>
          <label className="flex items-center gap-2 text-sm text-nx-ink-2">
            <input type="checkbox" checked={showInPos} onChange={e => setShowInPos(e.target.checked)} className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink" />
            Mostrar en el perfil dentro del POS
          </label>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-nx-border">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-nx-border-strong text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="px-4 py-2 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-colors"
          >
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
};
