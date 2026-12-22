import React, { useEffect, useState } from 'react';
import { X, CircleNotch, Eye, EyeSlash, Key } from '@phosphor-icons/react';
import { changeMyPassword, parseApiError } from 'api-client';
import { toast } from 'react-hot-toast';
import { useAuthStore } from '../../store/auth.store';
import { useSocketStore } from '../../store/socket.store';

interface ChangeMyPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ChangeMyPasswordModal: React.FC<ChangeMyPasswordModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setErrorMessage(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!currentPassword) {
      setErrorMessage('Ingresá tu contraseña actual.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMessage('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword.length > 128) {
      setErrorMessage('La nueva contraseña no puede superar los 128 caracteres.');
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMessage('La nueva contraseña debe ser distinta a la actual.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Las contraseñas nuevas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await changeMyPassword({
        currentPassword,
        newPassword,
      });

      useAuthStore
        .getState()
        .setTokens(res.accessToken, res.refreshToken, res.user, res.branches);

      const socket = useSocketStore.getState().socket;
      if (socket) {
        socket.auth = { token: res.accessToken };
        socket.disconnect().connect();
      }

      toast.success('Contraseña actualizada correctamente.');
      resetForm();
      onClose();
    } catch (err: any) {
      const errCode = err?.response?.data?.code;
      const status = err?.response?.status;
      if (errCode === 'CURRENT_PASSWORD_INVALID') {
        setErrorMessage('La contraseña actual no es correcta.');
      } else if (errCode === 'SAME_PASSWORD') {
        setErrorMessage('La nueva contraseña debe ser distinta a la actual.');
      } else if (status === 429) {
        setErrorMessage('Hiciste demasiados intentos. Esperá un minuto e intentá de nuevo.');
      } else {
        setErrorMessage(parseApiError(err, 'No se pudo cambiar la contraseña.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-my-password-title"
        data-testid="change-my-password-modal"
        onClick={(e) => e.stopPropagation()}
        className="bg-nx-surface border border-nx-border rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-nx-border pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-nx-surface-2 border border-nx-border text-nx-ink-2 flex items-center justify-center shrink-0">
              <Key size={18} weight="regular" />
            </div>
            <div className="min-w-0">
              <h3
                id="change-my-password-title"
                className="text-base font-semibold text-nx-ink leading-tight"
              >
                Cambiar mi contraseña
              </h3>
              <p className="text-xs text-nx-ink-2 mt-0.5 leading-snug">
                Se cerrarán las demás sesiones abiertas en otros dispositivos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-nx-ink-3 hover:text-nx-ink rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            data-testid="change-my-password-error"
            className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs rounded-xl p-3 leading-snug"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="my-current-password"
              className="block text-xs font-medium text-nx-ink-2 mb-1.5"
            >
              Contraseña actual *
            </label>
            <div className="relative">
              <input
                id="my-current-password"
                data-testid="my-current-password-input"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={isSubmitting}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Escribí tu contraseña actual"
                className="w-full min-h-[42px] border border-nx-border-strong bg-nx-surface text-nx-ink rounded-xl px-3 py-2 pr-10 text-sm focus:outline-none focus:border-nx-ink transition-colors disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? 'Ocultar contraseña actual' : 'Mostrar contraseña actual'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
              >
                {showCurrent ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="my-new-password"
              className="block text-xs font-medium text-nx-ink-2 mb-1.5"
            >
              Nueva contraseña *
            </label>
            <div className="relative">
              <input
                id="my-new-password"
                data-testid="my-new-password-input"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={128}
                disabled={isSubmitting}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Mínimo 6 caracteres"
                className="w-full min-h-[42px] border border-nx-border-strong bg-nx-surface text-nx-ink rounded-xl px-3 py-2 pr-10 text-sm focus:outline-none focus:border-nx-ink transition-colors disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
              >
                {showNew ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="text-xs text-nx-ink-3 mt-1">
              Usá al menos 6 caracteres y una clave distinta a la actual.
            </p>
          </div>

          <div>
            <label
              htmlFor="my-confirm-password"
              className="block text-xs font-medium text-nx-ink-2 mb-1.5"
            >
              Confirmar nueva contraseña *
            </label>
            <div className="relative">
              <input
                id="my-confirm-password"
                data-testid="my-confirm-password-input"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={128}
                disabled={isSubmitting}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Repetí la nueva contraseña"
                className={`w-full min-h-[42px] border bg-nx-surface text-nx-ink rounded-xl px-3 py-2 pr-10 text-sm focus:outline-none transition-colors disabled:opacity-60 ${
                  confirmPassword && confirmPassword !== newPassword
                    ? 'border-red-400 dark:border-red-700 focus:border-red-500'
                    : 'border-nx-border-strong focus:border-nx-ink'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm ? 'Ocultar confirmación de contraseña' : 'Mostrar confirmación de contraseña'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
              >
                {showConfirm ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {confirmPassword && confirmPassword !== newPassword && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                Las contraseñas nuevas no coinciden.
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[42px] px-4 py-2 border border-nx-border-strong rounded-xl text-sm font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="change-my-password-submit-btn"
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[42px] px-5 py-2 bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-sm font-medium rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {isSubmitting && <CircleNotch size={15} className="animate-spin" />}
              <span>{isSubmitting ? 'Guardando...' : 'Guardar contraseña'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
