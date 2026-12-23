import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient, type AuthUser } from 'api-client';
import { useAppTheme } from 'ui';
import { WarningCircle } from '@phosphor-icons/react';
import { toast } from 'react-hot-toast';
import { useAuthStore } from '../store/auth.store';
import { LoginStorefrontScene } from '../components/login/LoginStorefrontScene';
import { beginLoginTransition, endLoginTransition } from '../utils/loginTransition';
import './LoginPage.css';

type FacadePhase = 'cerrado' | 'cargando' | 'error' | 'abierto' | 'saliendo';

const LOGIN_PHRASES: ReadonlyArray<readonly [string, string]> = [
  ['Vos vendé.', 'Nosotros llevamos la cuenta.'],
  ['Aquí', 'cada córdoba cuenta.'],
  ['Cuentas claras,', 'caja cuadrada.'],
];

const PHRASE_STORAGE_KEY = 'nexol_login_phrase_idx';
let visitPhraseIndex: number | null = null;

function getVisitPhraseIndex(): number {
  if (visitPhraseIndex !== null) {
    return visitPhraseIndex;
  }
  let idx = 0;
  try {
    const raw = localStorage.getItem(PHRASE_STORAGE_KEY);
    const parsed = Number(raw || 0);
    idx = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) % LOGIN_PHRASES.length : 0;
    localStorage.setItem(PHRASE_STORAGE_KEY, String((idx + 1) % LOGIN_PHRASES.length));
  } catch {
    idx = 0;
  }
  visitPhraseIndex = idx;
  return idx;
}

function getGreetingByHour(): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Buenos días';
  if (h >= 12 && h < 18) return 'Buenas tardes';
  return 'Buenas noches';
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function resolveShowPosScene(user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'PREVENTISTA') return false;
  const activeProducts = user.business?.activeProducts;
  if (Array.isArray(activeProducts)) {
    return activeProducts.includes('POS');
  }
  return false;
}

const AWNING_STRIPS = Array.from({ length: 18 }, (_, i) => i);
const WHATSAPP_URL = `https://wa.me/50587140989?text=${encodeURIComponent(
  'Hola NEXOL, necesito ayuda para entrar a mi cuenta.',
)}`;

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [revokedNotice, setRevokedNotice] = useState<string | null>(null);

  const [phrase] = useState<readonly [string, string]>(() => LOGIN_PHRASES[getVisitPhraseIndex()]);
  const [greeting] = useState<string>(() => getGreetingByHour());
  const [phase, setPhase] = useState<FacadePhase>('cerrado');
  const [showPosScene, setShowPosScene] = useState(false);

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { resolvedTheme, setTheme } = useAppTheme();

  const login = useAuthStore((state) => state.login);
  const isLoading = useAuthStore((state) => state.isLoading);

  const isDark = resolvedTheme === 'dark';
  const isBusy = isLoading || phase === 'cargando' || phase === 'abierto' || phase === 'saliendo';

  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);
  const timersRef = useRef<number[]>([]);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const clearPendingTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleDelay = useCallback((ms: number) => {
    return new Promise<void>((resolve) => {
      const id = window.setTimeout(() => {
        timersRef.current = timersRef.current.filter((t) => t !== id);
        resolve();
      }, ms);
      timersRef.current.push(id);
    });
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearPendingTimers();
      endLoginTransition();
    };
  }, [clearPendingTimers]);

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

  const triggerErrorAnimation = useCallback((focusTarget: 'email' | 'password' = 'password') => {
    setPhase('cerrado');
    window.requestAnimationFrame(() => {
      if (!isMountedRef.current) return;
      setPhase('error');
    });
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      if (!isMountedRef.current) return;
      if (focusTarget === 'email') {
        emailInputRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
        passwordInputRef.current?.select();
      }
    }, 50);
    timersRef.current.push(id);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isBusy) {
      return;
    }

    setError('');
    setRevokedNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Ingresá tu correo y contraseña.');
      triggerErrorAnimation(!trimmedEmail ? 'email' : 'password');
      return;
    }

    isSubmittingRef.current = true;
    beginLoginTransition();
    setPhase('cargando');

    try {
      await login(trimmedEmail, password);
      if (!isMountedRef.current) return;

      const loggedUser = useAuthStore.getState().user;
      setShowPosScene(resolveShowPosScene(loggedUser));

      // Calentar productos del negocio en paralelo mientras sube la cortina, sin agregar espera extra
      if (loggedUser && loggedUser.role !== 'PREVENTISTA') {
        void queryClient
          .prefetchQuery({
            queryKey: ['businesses', 'me', 'products', loggedUser.businessId],
            queryFn: async () => {
              const res = await apiClient.get('/businesses/me/products');
              return res.data;
            },
            staleTime: 30000,
          })
          .catch(() => {});
      }

      if (prefersReducedMotion()) {
        endLoginTransition();
        toast.success('¡Bienvenido de vuelta!');
        navigate('/', { replace: true });
        return;
      }

      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 640;
      const shutterMs = isMobileViewport ? 640 : 1150;
      const fadeMs = isMobileViewport ? 140 : 180;

      setPhase('abierto');
      await scheduleDelay(shutterMs);
      if (!isMountedRef.current) return;

      setPhase('saliendo');
      await scheduleDelay(fadeMs);
      if (!isMountedRef.current) return;

      endLoginTransition();
      toast.success('¡Bienvenido de vuelta!');
      navigate('/', { replace: true });
    } catch (err: any) {
      endLoginTransition();
      isSubmittingRef.current = false;
      if (!isMountedRef.current) return;

      const apiCode = err?.response?.data?.code;
      const apiMsg = err?.response?.data?.message;
      const readableMsg = Array.isArray(apiMsg)
        ? apiMsg.join('. ')
        : typeof apiMsg === 'string'
          ? apiMsg
          : '';

      if (
        apiCode === 'PREVENTA_INACTIVE' ||
        apiCode === 'WEB_ACCESS_DISABLED' ||
        apiCode === 'SESSION_REVOKED' ||
        (err?.response?.status === 403 && readableMsg)
      ) {
        setError(
          readableMsg ||
            'El módulo de preventa no está activo en este negocio. Hablá con tu encargado.',
        );
      } else if (err?.response?.status === 429) {
        setError(readableMsg || 'Demasiados intentos. Esperá un momento y volvé a intentar.');
      } else {
        setError('Credenciales incorrectas.');
      }
      triggerErrorAnimation('password');
    }
  };

  return (
    <div
      data-testid="login-fachada"
      data-phase={phase}
      className={`login-fachada ${isDark ? 'login-dark' : 'login-light'} login-f-${phase}`}
    >
      {/* Escena interior del negocio (se revela cuando sube la cortina) */}
      <LoginStorefrontScene showPosScene={showPosScene} />

      {/* Sombra interior que se aclara al abrir */}
      <div
        aria-hidden="true"
        className="login-sombra"
        style={{ position: 'absolute', inset: 0, background: '#0A200E', opacity: 0, zIndex: 1 }}
      />

      {/* Cortina metálica */}
      <div
        data-testid="login-cortina"
        className="login-cortina"
      >
        <div
          aria-hidden="true"
          className="login-luz"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(ellipse 58% 80% at 50% 0%, var(--lf-glow), transparent 72%)',
            pointerEvents: 'none',
          }}
        />

        <div className="login-cortina-inner">
          {/* Frase pintada sobre la cortina */}
          <h1 data-testid="login-phrase" className="login-titulo login-frase">
            <span className="login-r1" style={{ display: 'block' }}>
              {phrase[0]}
            </span>
            <span className="login-r2" style={{ display: 'block', color: 'var(--lf-paint2)' }}>
              {phrase[1]}
            </span>
          </h1>

          {/* Tarjeta central de acceso */}
          <div
            data-testid="login-card"
            className="login-tarjeta"
          >
            <form onSubmit={handleSubmit} noValidate className="login-form">
              <h2 className="login-saludo">{greeting}</h2>

              {revokedNotice && (
                <div role="status" data-testid="login-revoked-notice" className="login-notice">
                  <WarningCircle size={18} weight="fill" style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>{revokedNotice}</span>
                </div>
              )}

              <div className="login-field-group">
                <label htmlFor="login-correo" className="login-label">
                  Correo
                </label>
                <div className="login-field">
                  <input
                    id="login-correo"
                    ref={emailInputRef}
                    name="email"
                    type="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                    disabled={isBusy}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="usuario@minegocio.com"
                    className="login-input"
                  />
                </div>
              </div>

              <div className="login-field-group">
                <label htmlFor="login-clave" className="login-label">
                  Contraseña
                </label>
                <div className="login-field login-field-pass">
                  <input
                    id="login-clave"
                    ref={passwordInputRef}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isBusy}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Tu contraseña"
                    className="login-input"
                  />
                  <button
                    type="button"
                    data-testid="login-toggle-password"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="login-toggle-pass"
                  >
                    {showPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>

              {error && (
                <p role="alert" data-testid="login-error-msg" className="login-error">
                  {error}
                </p>
              )}

              <button
                type="submit"
                data-testid="login-submit-btn"
                disabled={isBusy}
                className="login-boton"
              >
                {isBusy && phase !== 'abierto' && phase !== 'saliendo' ? (
                  <span style={{ display: 'inline-flex', gap: '10px', alignItems: 'center' }}>
                    Abriendo
                    <span aria-hidden="true" style={{ display: 'inline-flex', gap: '4px' }}>
                      <span
                        className="login-punto"
                        style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10210A' }}
                      />
                      <span
                        className="login-punto"
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: '#10210A',
                          animationDelay: '0.15s',
                        }}
                      />
                      <span
                        className="login-punto"
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: '#10210A',
                          animationDelay: '0.3s',
                        }}
                      />
                    </span>
                  </span>
                ) : (
                  <span>Abrir mi negocio</span>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Barra inferior y manija de la cortina */}
        <div aria-hidden="true" className="login-cortina-barra" />
        <div aria-hidden="true" className="login-cortina-manija" />
      </div>

      {/* Letrero verde superior */}
      <header data-testid="login-header" className="login-header">
        <div className="login-titulo login-brand">NEXOL</div>
        <button
          type="button"
          data-testid="login-theme-btn"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          className="login-theme-btn"
        >
          {isDark ? 'Modo claro' : 'Modo oscuro'}
        </button>
      </header>

      {/* Toldo de 18 tiras */}
      <div aria-hidden="true" className="login-toldo">
        {AWNING_STRIPS.map((idx) => (
          <div
            key={idx}
            className="login-tira"
            style={{
              background: idx % 2 === 0 ? '#4E9A22' : '#F6F4E6',
              animationDelay: `${idx * 22}ms`,
            }}
          />
        ))}
      </div>

      {/* Acera inferior */}
      <footer data-testid="login-footer" className="login-footer">
        <a
          href={WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="login-support-link"
          className="login-footer-link"
        >
          ¿No podés entrar? Escribinos al +505 8714 0989
        </a>
        <span>Hecho en Nicaragua.</span>
      </footer>
    </div>
  );
};
