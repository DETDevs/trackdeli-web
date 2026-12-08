import React, { useEffect, useState } from 'react';
import {
  X,
  CircleNotch,
  Eye,
  EyeSlash,
  Sparkle,
  UserCheck,
  Tag,
  Info,
  Storefront,
} from '@phosphor-icons/react';
import { useCreateAdminUser } from '../../hooks/useAdminUsers';
import { parseApiError, type AdminUser } from 'api-client';

interface CreateCajeroModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AdminUser, initialPassword: string) => void;
  twoStepSaleEnabled?: boolean;
  hasPreventa?: boolean;
  isOrgOwner?: boolean;
  initialRole?: 'ENCARGADO' | 'CAJERO' | 'VENDEDOR';
}

export const CreateCajeroModal: React.FC<CreateCajeroModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  twoStepSaleEnabled = false,
  hasPreventa = false,
  isOrgOwner = false,
  initialRole = 'CAJERO',
}) => {
  const resolveInitialRole = (): 'ENCARGADO' | 'CAJERO' | 'VENDEDOR' => {
    if (initialRole === 'ENCARGADO' && isOrgOwner) return 'ENCARGADO';
    if (initialRole === 'VENDEDOR') return 'VENDEDOR';
    return 'CAJERO';
  };

  const [role, setRole] = useState<'ENCARGADO' | 'CAJERO' | 'VENDEDOR'>(resolveInitialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const createMutation = useCreateAdminUser();

  useEffect(() => {
    if (isOpen) {
      setRole(resolveInitialRole());
      setErrorMessage(null);
    }
  }, [isOpen, initialRole, isOrgOwner]);

  if (!isOpen) return null;

  const generatePassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let result =
      role === 'ENCARGADO' ? 'Enc-' : role === 'VENDEDOR' ? 'Ven-' : 'Caj-';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPassword(result);
  };

  const validateEmail = (val: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();
    const trimmedPassword = password.trim();

    if (!trimmedName) {
      setErrorMessage('Ingresá el nombre completo del usuario.');
      return;
    }

    if (!trimmedEmail || !validateEmail(trimmedEmail)) {
      setErrorMessage('Ingresá un correo electrónico válido.');
      return;
    }

    if (!trimmedPassword || trimmedPassword.length < 6) {
      setErrorMessage('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    const assignedRole = role === 'ENCARGADO' && !isOrgOwner ? 'CAJERO' : role;

    try {
      const createdUser = await createMutation.mutateAsync({
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone || undefined,
        password: trimmedPassword,
        role: assignedRole,
      });

      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole(resolveInitialRole());
      setErrorMessage(null);

      onSuccess(createdUser, trimmedPassword);
    } catch (err: any) {
      setErrorMessage(parseApiError(err, 'Ocurrió un error al registrar el usuario.'));
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-nx-border pb-3">
          <div>
            <h3 className="text-base font-semibold text-nx-ink">
              {role === 'ENCARGADO' ? 'Agregar encargado' : 'Agregar usuario'}
            </h3>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              {role === 'ENCARGADO'
                ? 'Creá una cuenta de encargado para administrar esta sucursal'
                : twoStepSaleEnabled
                  ? 'Creá una cuenta para que un cajero o vendedor opere en el punto de venta'
                  : 'Creá una cuenta para operar en el punto de venta'}
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={createMutation.isPending}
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
            <label className="block text-xs font-medium text-nx-ink-2 uppercase tracking-wide mb-1.5">
              Rol del usuario <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {isOrgOwner && (
                <button
                  type="button"
                  id="role-encargado"
                  onClick={() => setRole('ENCARGADO')}
                  className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer flex items-start gap-2 sm:col-span-2 ${
                    role === 'ENCARGADO'
                      ? 'border-purple-700 bg-purple-700 text-white shadow-xs'
                      : 'border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2'
                  }`}
                >
                  <Storefront size={16} className="shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Encargado</p>
                    <p className={role === 'ENCARGADO' ? 'text-purple-100 text-xs' : 'text-nx-ink-2 text-xs'}>
                      Administra esta sucursal
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                id="role-cajero"
                onClick={() => setRole('CAJERO')}
                className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer flex items-start gap-2 ${
                  role === 'CAJERO'
                    ? 'border-nx-ink bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                    : 'border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2'
                }`}
              >
                <UserCheck size={16} className="shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Cajero</p>
                  <p className={role === 'CAJERO' ? 'text-nx-ink-3 text-xs' : 'text-nx-ink-2 text-xs'}>
                    Cobra en POS
                  </p>
                </div>
              </button>

              <button
                type="button"
                id="role-vendedor"
                onClick={() => setRole('VENDEDOR')}
                className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer flex items-start gap-2 ${
                  role === 'VENDEDOR'
                    ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                    : 'border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2'
                }`}
              >
                <Tag size={16} className="shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Vendedor de mostrador</p>
                  <p className={role === 'VENDEDOR' ? 'text-amber-100 text-xs' : 'text-nx-ink-2 text-xs'}>
                    Toma pedidos en el local y los manda a caja
                  </p>
                </div>
              </button>
            </div>

            {role === 'VENDEDOR' && (
              <div className="mt-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
                <Info size={15} className="shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" weight="fill" />
                <p className="text-xs leading-relaxed">
                  Toma pedidos en el local y los manda a caja. No cobra ni ve costos.
                </p>
              </div>
            )}

            {hasPreventa && (
              <p className="mt-2 text-xs text-nx-ink-2">
                Los vendedores de ruta se crean en Preventa → Vendedores.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 uppercase tracking-wide mb-1">
              Nombre completo <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="Ej. Juan Pérez"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 uppercase tracking-wide mb-1">
              Correo electrónico <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              required
              placeholder="usuario@tunegocio.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 uppercase tracking-wide mb-1">
              Teléfono (opcional)
            </label>
            <input
              type="tel"
              placeholder="+505 8888-9999"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-nx-ink-2 uppercase tracking-wide">
                Contraseña inicial <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={generatePassword}
                className="text-xs text-nx-accent hover:text-brand-700 font-medium inline-flex items-center gap-1 cursor-pointer"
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-nx-border-strong rounded-lg px-3 py-2 pr-10 text-sm focus:outline-none focus:border-nx-ink transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="text-xs text-nx-ink-2 mt-1">
              Podrás ver y copiar la contraseña una vez creado el usuario.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              disabled={createMutation.isPending}
              className="px-4 py-2 border border-nx-border-strong rounded-lg text-sm text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="px-5 py-2 bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-sm font-medium rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
            >
              {createMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>
                {role === 'ENCARGADO'
                  ? 'Crear encargado'
                  : role === 'VENDEDOR'
                    ? 'Crear vendedor de mostrador'
                    : 'Crear cajero'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
