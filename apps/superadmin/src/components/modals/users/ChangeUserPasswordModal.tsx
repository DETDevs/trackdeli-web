import React, { useState } from 'react';
import { X, CircleNotch, Eye, EyeSlash, Key, Copy, Check, Sparkle } from '@phosphor-icons/react';
import { useResetSuperAdminUserPassword } from '../../../hooks/useSuperAdminUsers';
import { type AdminUser } from 'api-client';
import { toast } from 'react-hot-toast';

interface ChangeUserPasswordModalProps {
  isOpen: boolean;
  user: AdminUser | null;
  onClose: () => void;
}

export const ChangeUserPasswordModal: React.FC<ChangeUserPasswordModalProps> = ({
  isOpen,
  user,
  onClose,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successPassword, setSuccessPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const resetMutation = useResetSuperAdminUserPassword();

  if (!isOpen || !user) return null;

  const generatePassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let result = 'Pass-';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(result);
    setConfirmPassword(result);
  };

  const handleClose = () => {
    setNewPassword('');
    setConfirmPassword('');
    setErrorMessage(null);
    setSuccessPassword(null);
    setCopied(false);
    onClose();
  };

  const isMatching = newPassword.length >= 6 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 6) {
      setErrorMessage('La contraseña debe tener al menos 6 caracteres');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Las contraseñas no coinciden');
      return;
    }

    try {
      await resetMutation.mutateAsync({
        id: user.id,
        data: { newPassword },
      });
      setSuccessPassword(newPassword);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Error al cambiar la contraseña';
      setErrorMessage(msg);
    }
  };

  const handleCopy = () => {
    if (!successPassword) return;
    navigator.clipboard.writeText(successPassword);
    setCopied(true);
    toast.success('Contraseña copiada');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-nx-border pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center">
              <Key size={18} weight="regular" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-nx-ink">Cambiar Contraseña</h3>
              <p className="text-xs text-nx-ink-2">Para {user.name}</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={resetMutation.isPending}
            className="p-1.5 text-nx-ink-3 hover:text-nx-ink rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {successPassword ? (
          <div className="space-y-4">
            <div className="bg-green-50 dark:bg-emerald-950/40 border border-green-200 dark:border-emerald-800/60 text-green-800 dark:text-emerald-200 text-xs rounded-lg p-3">
              ¡Contraseña actualizada exitosamente! Compártela con el usuario para su inicio de sesión.
            </div>

            <div className="bg-nx-surface-2 border border-nx-border-strong rounded-xl p-4 flex flex-col items-center justify-center gap-2">
              <span className="text-xs uppercase tracking-wider text-nx-ink-3 font-medium">
                Nueva contraseña
              </span>
              <span className="font-mono text-xl font-bold tracking-wider text-nx-ink select-all px-3 py-1 bg-nx-surface border border-nx-border-strong rounded-lg shadow-xs">
                {successPassword}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                  copied
                    ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-400 border border-green-200 dark:border-emerald-800/60'
                    : 'bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink'
                }`}
              >
                {copied ? (
                  <>
                    <Check size={16} weight="bold" />
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy size={16} weight="regular" />
                    <span>Copiar Contraseña</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-2 border-t border-nx-border flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="w-full sm:w-auto px-5 py-2 bg-nx-surface-2 hover:bg-nx-border text-nx-ink text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="bg-nx-surface-2 border border-nx-border rounded-lg p-3 text-xs text-nx-ink-2">
              Usuario: <span className="font-semibold text-nx-ink">{user.name}</span> (
              <span className="font-mono text-nx-ink-2">{user.email}</span>)
            </div>

            {errorMessage && (
              <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400 text-xs rounded-lg p-3">
                {errorMessage}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-nx-ink-2 uppercase tracking-wide">
                  Nueva contraseña <span className="text-red-500 dark:text-red-400">*</span>
                </label>
                <button
                  type="button"
                  onClick={generatePassword}
                  className="text-xs text-nx-accent hover:text-nx-accent-ink font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkle size={12} />
                  Generar
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Mínimo 6 caracteres"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full border border-nx-border-strong rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:border-nx-ink transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
                >
                  {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 uppercase tracking-wide mb-1">
                Confirmar nueva contraseña <span className="text-red-500 dark:text-red-400">*</span>
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="Repite la nueva contraseña"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none transition-colors ${
                  confirmPassword && confirmPassword !== newPassword
                    ? 'border-red-300 dark:border-red-800/60 focus:border-red-500'
                    : 'border-nx-border-strong focus:border-nx-ink'
                }`}
              />
              {confirmPassword && confirmPassword !== newPassword && (
                <p className="text-xs text-red-500 dark:text-red-400 mt-1">Las contraseñas no coinciden</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
              <button
                type="button"
                onClick={handleClose}
                disabled={resetMutation.isPending}
                className="px-4 py-2 border border-nx-border-strong rounded-lg text-sm text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!isMatching || resetMutation.isPending}
                className="px-5 py-2 bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed text-nx-btn-primary-ink text-sm font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {resetMutation.isPending && (
                  <CircleNotch size={14} className="animate-spin" />
                )}
                <span>Guardar contraseña</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
