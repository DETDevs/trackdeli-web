import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import { Button, Input } from 'ui';
import { CheckCircle, WarningCircle } from '@phosphor-icons/react';
import { toast } from 'react-hot-toast';

export const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const login = useAuthStore(state => state.login);
  const isLoading = useAuthStore(state => state.isLoading);

  useEffect(() => {
    const notice =
      sessionStorage.getItem('branch_revoked_notice') ||
      (searchParams.get('reason') === 'branch_revoked'
        ? 'Ya no tenés acceso a esta sucursal. Iniciá sesión de nuevo.'
        : null);

    if (notice) {
      setRevokedNotice(notice);
      sessionStorage.removeItem('branch_revoked_notice');
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setRevokedNotice(null);
    
    if (!email || !password) {
      setError('Por favor, ingresa tu email y contraseña.');
      return;
    }

    try {
      await login(email, password);
      toast.success('¡Bienvenido de vuelta!');
      navigate('/');
    } catch (err: any) {
      const apiCode = err?.response?.data?.code;
      const apiMsg = err?.response?.data?.message;
      const readableMsg = Array.isArray(apiMsg) ? apiMsg.join('. ') : typeof apiMsg === 'string' ? apiMsg : '';
      if (apiCode === 'PREVENTA_INACTIVE' || (err?.response?.status === 403 && readableMsg)) {
        setError(readableMsg || 'El módulo de preventa no está activo en este negocio. Hablá con tu encargado.');
      } else {
        setError('Credenciales incorrectas.');
      }
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 min-h-screen bg-nx-bg">
      <div className="bg-gray-900 dark:bg-nx-bg dark:border-r dark:border-nx-border text-white p-12 flex flex-col justify-between hidden md:flex">
        <div>
          <div className="w-10 h-10 bg-white text-gray-900 rounded-lg flex items-center justify-center font-bold text-lg mb-2">
            TD
          </div>
          <div className="font-semibold text-lg">TrackDeli</div>
        </div>

        <div>
          <h2 className="text-3xl font-display font-medium leading-tight mb-8">
            Tu negocio, <br />
            en tiempo real.
          </h2>
          <div className="space-y-4">
            <div className="flex items-center gap-3 text-gray-300">
              <CheckCircle size={20} weight="fill" className="text-brand-500" />
              <span>Ventas e inventario al día</span>
            </div>
            <div className="flex items-center gap-3 text-gray-300">
              <CheckCircle size={20} weight="fill" className="text-brand-500" />
              <span>Cierres de caja y reportes</span>
            </div>
            <div className="flex items-center gap-3 text-gray-300">
              <CheckCircle size={20} weight="fill" className="text-brand-500" />
              <span>Delivery y repartidores en vivo</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-nx-surface p-8 md:p-12 flex flex-col items-center justify-center relative">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <h1 className="text-2xl font-semibold text-nx-ink mb-1">Bienvenido</h1>
            <p className="text-sm text-nx-ink-3">Ingresa a tu cuenta para continuar</p>
          </div>

          {revokedNotice && (
            <div className="mb-6 p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <WarningCircle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" weight="fill" />
              <span>{revokedNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input 
              label="Email"
              type="email" 
              placeholder="nombre@empresa.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading}
              autoComplete="email"
            />
            
            <Input 
              label="Contraseña"
              type="password" 
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isLoading}
              autoComplete="current-password"
            />

            {error && (
              <div className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 px-3 py-2 rounded-md">
                {error}
              </div>
            )}

            <Button 
              type="submit" 
              className="w-full mt-2 min-h-[44px]" 
              disabled={isLoading}
            >
              {isLoading ? 'Ingresando...' : 'Ingresar'}
            </Button>
          </form>

          <div className="mt-8 text-center text-sm text-nx-ink-2">
            ¿No tenés cuenta?{' '}
            <a href="#" className="inline-flex items-center min-h-[44px] px-1.5 text-nx-ink font-medium hover:underline">
              Contactar soporte
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
