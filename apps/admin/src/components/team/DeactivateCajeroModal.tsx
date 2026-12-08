import React from 'react';
import { X, Warning, CircleNotch, Lock, LockOpen } from '@phosphor-icons/react';
import { useUpdateAdminUserStatus } from '../../hooks/useAdminUsers';
import { type AdminUser } from 'api-client';

interface DeactivateCajeroModalProps {
  isOpen: boolean;
  user: AdminUser | null;
  onClose: () => void;
}

export const DeactivateCajeroModal: React.FC<DeactivateCajeroModalProps> = ({
  isOpen,
  user,
  onClose,
}) => {
  const statusMutation = useUpdateAdminUserStatus();

  if (!isOpen || !user) return null;

  const willDeactivate = user.isActive;
  const roleName =
    user.role === 'ENCARGADO'
      ? 'Encargado'
      : user.role === 'VENDEDOR'
        ? 'Vendedor'
        : user.role === 'CAJERO'
          ? 'Cajero'
          : 'Usuario';

  const handleConfirm = async () => {
    try {
      await statusMutation.mutateAsync({
        id: user.id,
        data: { isActive: !user.isActive },
      });
      onClose();
    } catch {
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-nx-border pb-3">
          <div className="flex items-center gap-2">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center ${
                willDeactivate
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300'
                  : 'bg-green-50 dark:bg-emerald-950/40 text-green-600 dark:text-emerald-300'
              }`}
            >
              {willDeactivate ? (
                <Warning size={18} weight="regular" />
              ) : (
                <LockOpen size={18} weight="regular" />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold text-nx-ink">
                {willDeactivate ? `¿Desactivar ${roleName}?` : `¿Activar ${roleName}?`}
              </h3>
              <p className="text-xs text-nx-ink-2">{user.name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={statusMutation.isPending}
            className="p-1.5 text-nx-ink-3 hover:text-nx-ink rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <p className="text-xs text-nx-ink-2 leading-relaxed">
            {willDeactivate ? (
              <>
                ¿Estás seguro de que deseas desactivar a{' '}
                <span className="font-semibold text-nx-ink">{user.name}</span> (
                <span className="font-mono text-nx-ink-2">{user.email}</span>)?
                <br />
                <br />
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  El usuario no podrá iniciar sesión en el punto de venta (POS) mientras permanezca inactivo.
                </span>
              </>
            ) : (
              <>
                ¿Deseas reactivar a{' '}
                <span className="font-semibold text-nx-ink">{user.name}</span>?
                <br />
                Podrá volver a iniciar sesión y operar en el punto de venta (POS).
              </>
            )}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
          <button
            type="button"
            onClick={onClose}
            disabled={statusMutation.isPending}
            className="px-4 py-2 border border-nx-border-strong rounded-lg text-sm text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={statusMutation.isPending}
            className={`px-5 py-2 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
              willDeactivate
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-green-600 hover:bg-green-700'
            }`}
          >
            {statusMutation.isPending && (
              <CircleNotch size={14} className="animate-spin" />
            )}
            {willDeactivate ? (
              <>
                <Lock size={15} />
                <span>Desactivar {roleName.toLowerCase()}</span>
              </>
            ) : (
              <>
                <LockOpen size={15} />
                <span>Activar {roleName.toLowerCase()}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
