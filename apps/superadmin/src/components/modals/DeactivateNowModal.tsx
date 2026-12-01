import React, { useState, useEffect } from 'react';
import { WarningOctagon, XCircle } from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import {
  useDeactivateNowProduct,
  BusinessProductType,
  getProductLabel,
} from '../../hooks/useBusinessProducts';

interface DeactivateNowModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  productType: BusinessProductType;
  isTrial?: boolean;
}

export const DeactivateNowModal: React.FC<DeactivateNowModalProps> = ({
  isOpen,
  onClose,
  businessId,
  businessName,
  productType,
  isTrial = false,
}) => {
  const deactivateNowMutation = useDeactivateNowProduct();
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason(isTrial ? 'Prueba gratis finalizada por el administrador' : '');
    }
  }, [isOpen, isTrial]);

  const label = getProductLabel(productType);
  const isReasonValid = reason.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReasonValid || deactivateNowMutation.isPending) return;

    try {
      await deactivateNowMutation.mutateAsync({
        businessId,
        productType,
        dto: {
          reason: reason.trim(),
        },
      });
      onClose();
    } catch {
      // Handled by toast in mutation
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isTrial ? `Terminar prueba — ${label}` : `Corte inmediato — ${label}`}
      subtitle={
        isTrial
          ? `Finalizar la prueba gratis de ${label} en ${businessName}`
          : `Desactivación inmediata para ${businessName}`
      }
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-red-800">
            <WarningOctagon size={18} weight="fill" className="text-red-600 shrink-0" />
            <span>
              {isTrial ? 'Fin inmediato de la prueba gratis' : 'Interrupción inmediata de servicio'}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-red-900/90">
            {isTrial ? (
              <>
                Al confirmar, la prueba gratis de <strong>{label}</strong> termina hoy y el módulo
                se desactiva para este negocio.
              </>
            ) : (
              <>
                Esta acción desactivará el producto <strong>al instante</strong>, revocando el
                acceso a {label} de inmediato sin esperar al fin del período ya pagado.
              </>
            )}
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-800 mb-1">
            {isTrial ? 'Motivo (obligatorio)' : 'Motivo obligatorio del corte inmediato'}{' '}
            <span className="text-red-500">*</span>
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            required
            placeholder={
              isTrial
                ? 'Ej. El cliente decidió no continuar con la prueba'
                : 'Escribí el motivo para auditoría...'
            }
            className="w-full p-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600"
          />
          <span className="text-xs text-gray-500 mt-1 block">
            Este motivo quedará guardado en la auditoría del negocio.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!isReasonValid || deactivateNowMutation.isPending}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
          >
            <XCircle size={15} weight="bold" />
            <span>
              {deactivateNowMutation.isPending
                ? 'Procesando...'
                : isTrial
                ? 'Terminar prueba'
                : 'Ejecutar corte inmediato'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
