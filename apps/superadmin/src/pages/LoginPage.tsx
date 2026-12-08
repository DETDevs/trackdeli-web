import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeSlash, ArrowRight, ShieldCheck } from '@phosphor-icons/react';
import { useAuthStore } from '../lib/auth';

export const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { login, isLoading } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!email || !password) {
      setErrorMsg('Por favor completá todos los campos');
      return;
    }

    try {
      await login(email.trim(), password);
      navigate('/');
    } catch (err: any) {
      setErrorMsg(err.message || 'Credenciales inválidas');
    }
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center bg-nx-bg p-4 font-sans">
      <div className="w-full max-w-md bg-nx-surface rounded-2xl border border-nx-border p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center font-bold text-lg mb-4 shadow-sm">
            TD
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-nx-accent mb-1">
            <ShieldCheck size={16} weight="fill" />
            <span>ACCESO EXCLUSIVO</span>
          </div>
          <h1 className="text-xl font-semibold text-nx-ink">TrackDeli SuperAdmin</h1>
          <p className="text-xs text-nx-ink-2 mt-1">
            Panel de control global y administración
          </p>
        </div>

        {errorMsg && (
          <div className="mb-6 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800/60 text-xs text-red-700 dark:text-red-400">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1.5">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="superadmin@trackdeli.com"
              required
              className="w-full h-11 px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1.5">
              Contraseña
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
                className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-nx-border-strong bg-nx-surface text-sm text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3 hover:text-nx-ink transition-colors"
              >
                {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-11 mt-2 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-medium flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-xs"
          >
            {isLoading ? (
              <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
            ) : (
              <>
                <span>Ingresar</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-nx-border text-center">
          <p className="text-xs text-nx-ink-3">
            TrackDeli Global Management System · 2026
          </p>
        </div>
      </div>
    </div>
  );
};
