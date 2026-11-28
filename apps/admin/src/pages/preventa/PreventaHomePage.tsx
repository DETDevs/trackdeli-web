import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  MapPinLine,
  SignOut,
  CircleNotch,
  WarningCircle,
  Storefront,
} from '@phosphor-icons/react';
import { getPreventaSettings } from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';

export const PreventaHomePage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { data: productsData } = useMyProducts(true);

  // Valida que PREVENTA siga activo en el API (sin invocar usePosWebDevice ni WebBillingGuard)
  const { isLoading, error } = useQuery({
    queryKey: ['preventa', 'home-check', user?.businessId],
    queryFn: () => getPreventaSettings(),
    retry: false,
    staleTime: 15000,
    refetchOnWindowFocus: true,
  });

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const errCode = (error as any)?.response?.data?.code;
  const errMessage = (error as any)?.response?.data?.message;
  const isProductInactive = productsData?.products?.PREVENTA?.status === 'INACTIVE';
  const isInactive = errCode === 'PREVENTA_INACTIVE' || isProductInactive;

  const businessName =
    productsData?.businessName ||
    (user as any)?.business?.name ||
    'Tu negocio';

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] bg-[#FAFAFA] flex flex-col items-center justify-center p-6 text-gray-500">
        <CircleNotch size={24} className="animate-spin text-gray-700 mb-3" />
        <p className="text-xs font-medium">Preparando tu espacio de preventa…</p>
      </div>
    );
  }

  if (isInactive) {
    return (
      <div className="min-h-[100dvh] bg-[#FAFAFA] flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <WarningCircle size={26} weight="fill" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-gray-900">
              Módulo de preventa inactivo
            </h1>
            <p className="text-[13px] text-gray-600 leading-relaxed">
              {typeof errMessage === 'string' && errMessage.trim()
                ? errMessage
                : 'El módulo de preventa no está activo en este negocio. Hablá con tu encargado.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <SignOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAFAFA] flex flex-col">
      {/* Encabezado compacto móvil sin barra de escritorio */}
      <header className="bg-white border-b border-gray-200 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center shrink-0">
            <Storefront size={18} weight="bold" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate leading-tight">
              {businessName}
            </p>
            <p className="text-xs text-gray-500 leading-tight mt-0.5">Preventa</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="min-h-[44px] px-3 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <SignOut size={15} />
          <span>Salir</span>
        </button>
      </header>

      {/* Cuerpo principal optimizado para 360 px */}
      <main className="flex-1 p-4 flex flex-col gap-4 max-w-md w-full mx-auto">
        <section className="bg-white rounded-2xl border border-gray-200/80 p-5 space-y-2">
          <p className="text-xs font-medium text-gray-500">{businessName}</p>
          <h1 className="text-lg font-semibold text-gray-900 leading-snug">
            Hola, {user?.name || 'vendedor'}
          </h1>
          <p className="text-[13px] text-gray-600 leading-relaxed">
            Tu ruta de hoy va a aparecer aquí.
          </p>
        </section>

        <section className="bg-white rounded-2xl border border-gray-200/80 p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-700 flex items-center justify-center mx-auto">
            <MapPinLine size={24} />
          </div>
          <div className="space-y-1">
            <h2 className="text-[15px] font-semibold text-gray-900">Mi ruta de hoy</h2>
            <p className="text-[13px] text-gray-500 leading-relaxed">
              Cuando se habiliten las rutas y clientes, vas a poder levantar pedidos y registrar tus visitas desde esta pantalla.
            </p>
          </div>
        </section>
      </main>

      {/* Navegación inferior propia de Preventa (sin nada del POS) */}
      <nav
        aria-label="Navegación de preventa"
        className="bg-white border-t border-gray-200 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0"
      >
        <div className="max-w-md mx-auto flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-gray-100 text-xs font-semibold text-gray-900">
            <MapPinLine size={16} weight="bold" />
            <span>Inicio</span>
          </span>
        </div>
      </nav>
    </div>
  );
};
