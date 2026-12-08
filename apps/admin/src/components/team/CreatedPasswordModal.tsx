import React, { useState } from 'react';
import { Copy, Check, X, ShieldCheck } from '@phosphor-icons/react';
import { type AdminUser } from 'api-client';
import { toast } from 'react-hot-toast';

interface CreatedPasswordModalProps {
  isOpen: boolean;
  user: AdminUser | null;
  password: string | null;
  onClose: () => void;
}

export const CreatedPasswordModal: React.FC<CreatedPasswordModalProps> = ({
  isOpen,
  user,
  password,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !user || !password) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(password);
    setCopied(true);
    toast.success('Contraseña copiada al portapapeles');
    setTimeout(() => setCopied(false), 2500);
  };

  const roleLabel =
    user.role === 'ENCARGADO'
      ? 'Encargado'
      : user.role === 'VENDEDOR'
        ? 'Vendedor de mostrador'
        : user.role === 'CAJERO'
          ? 'Cajero'
          : 'Usuario';

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-nx-border pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-green-50 dark:bg-emerald-950/40 text-green-600 dark:text-emerald-300 flex items-center justify-center">
              <ShieldCheck size={20} weight="regular" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-nx-ink">{roleLabel} creado</h3>
              <p className="text-xs text-nx-ink-2">Credenciales de acceso a NEXOL POS</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-nx-ink-3 hover:text-nx-ink rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <p className="text-xs text-nx-ink-2">
            <span className="font-semibold text-nx-ink">{user.name}</span> (
            <span className="font-mono text-nx-ink-2">{user.email}</span>) quedó registrado como{' '}
            <span className="font-semibold text-nx-ink">{roleLabel}</span>. Compartile esta contraseña para iniciar sesión:
          </p>

          <div className="bg-nx-surface-2 border border-nx-border-strong rounded-xl p-4 flex flex-col items-center justify-center gap-2">
            <span className="text-xs uppercase tracking-wider text-nx-ink-3 font-medium">
              Contraseña inicial
            </span>
            <span className="font-mono text-xl font-bold tracking-wider text-nx-ink select-all px-3 py-1 bg-nx-surface border border-nx-border-strong rounded-lg shadow-xs">
              {password}
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                copied
                  ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-300 border border-green-200 dark:border-emerald-800/60'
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

          <p className="text-xs text-nx-ink-2 text-center">
            Guardá o compartí esta contraseña con el usuario. Siempre podés restablecerla si la olvida.
          </p>
        </div>

        <div className="pt-2 border-t border-nx-border flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2 bg-nx-surface-2 hover:bg-nx-border text-nx-ink text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            Entendido, cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
