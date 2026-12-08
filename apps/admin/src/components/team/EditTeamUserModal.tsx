import React, { useEffect, useState } from 'react';
import { X, CircleNotch, PencilSimple } from '@phosphor-icons/react';
import { parseApiError, type AdminUser } from 'api-client';
import { useUpdatePosUser } from '../../hooks/useAdminUsers';

interface EditTeamUserModalProps {
  isOpen: boolean;
  user: AdminUser | null;
  currentUserId?: string;
  isOrgOwner?: boolean;
  twoStepSaleEnabled?: boolean;
  onClose: () => void;
}

export const EditTeamUserModal: React.FC<EditTeamUserModalProps> = ({
  isOpen,
  user,
  currentUserId,
  isOrgOwner = false,
  twoStepSaleEnabled = false,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<string>('CAJERO');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateMutation = useUpdatePosUser();

  useEffect(() => {
    if (isOpen && user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setRole(user.role || 'CAJERO');
      setErrorMessage(null);
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const isSelf = Boolean(currentUserId && user.id === currentUserId);
  const canChangeRole = !isSelf && !user.isOrgOwner;

  const roleOptions: Array<{ value: string; label: string }> = [];
  if (isOrgOwner) {
    roleOptions.push({ value: 'ENCARGADO', label: 'Encargado (Administra la sucursal)' });
  }
  roleOptions.push({ value: 'CAJERO', label: 'Cajero (Cobra en el punto de venta)' });
  if (twoStepSaleEnabled || user.role === 'VENDEDOR') {
    roleOptions.push({
      value: 'VENDEDOR',
      label: 'Vendedor de mostrador (Arma pedidos y los envía a caja)',
    });
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('Ingresá el nombre completo del usuario.');
      return;
    }

    const payload: { name: string; phone?: string; role?: string } = {
      name: trimmedName,
      phone: phone.trim(),
    };

    if (canChangeRole && role && role !== user.role) {
      if (role === 'ENCARGADO' && !isOrgOwner) {
        setErrorMessage('No tenés permiso para asignar el rol Encargado.');
        return;
      }
      payload.role = role;
    }

    try {
      await updateMutation.mutateAsync({ id: user.id, data: payload });
      onClose();
    } catch (err: any) {
      setErrorMessage(parseApiError(err, 'No se pudo actualizar el usuario.'));
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-nx-border pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center">
              <PencilSimple size={17} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-nx-ink">Editar usuario</h3>
              <p className="text-xs text-nx-ink-2">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={updateMutation.isPending}
            className="p-1.5 text-nx-ink-3 hover:text-nx-ink rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs rounded-lg p-3">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Nombre completo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Teléfono (opcional)
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+505 8888-9999"
              className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          {canChangeRole && (
            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                Rol en la sucursal *
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm bg-nx-surface focus:outline-none focus:border-nx-ink transition-colors cursor-pointer"
              >
                {roleOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              disabled={updateMutation.isPending}
              className="px-4 py-2 border border-nx-border-strong rounded-lg text-sm text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="px-5 py-2 bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-sm font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
            >
              {updateMutation.isPending && <CircleNotch size={14} className="animate-spin" />}
              <span>Guardar cambios</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
