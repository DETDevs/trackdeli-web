import { Outlet, useLocation, useNavigate, Navigate } from 'react-router-dom';
import {
  WarningCircle,
  WhatsappLogo,
} from '@phosphor-icons/react';
import { useAuthStore } from '../store/auth.store';
import { useSocketStore } from '../store/socket.store';
import { motion, AnimatePresence } from 'framer-motion';
import { useOrderNotifications } from '../hooks/useOrderNotifications';
import { useQuery } from '@tanstack/react-query';
import { getAuthMe, getMyBusiness, getPosTransferPendingCount } from 'api-client';
import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-hot-toast';
import { useMyProducts } from '../hooks/useMyProducts';
import { usePosWebAccess } from '../hooks/usePosWebAccess';
import { DeliveryAccessBlocked } from '../components/DeliveryAccessBlocked';
import { WebAccessDisabledView } from '../components/pos/WebAccessDisabledView';
import { Header } from '../components/layout/Header';
import { Sidebar } from '../components/layout/Sidebar';
import { ChangeMyPasswordModal } from '../components/account/ChangeMyPasswordModal';
import { MembershipBanner } from '../components/notifications/MembershipBanner';
import { MembershipStatusModal } from '../components/notifications/MembershipStatusModal';
import { NotificationCenterDrawer } from '../components/notifications/NotificationCenterDrawer';
import { useNotificationCenterStore } from '../store/notificationCenter.store';
import { isRestaurantSalonBusiness } from '../utils/salonVertical';
import {
  CUSTOMIZABLE_ROLES,
  canAccessAdminRoute,
  getDefaultAllowedAdminRoute,
  hasModuleAccess,
  type RouteAccessContext,
} from '../utils/userPermissions';

const decodeTokenBusinessId = (token: string | null): string | null => {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    const payload = JSON.parse(json);
    return payload?.businessId || null;
  } catch {
    return null;
  }
};

const PermissionDeniedRedirect: React.FC<{ to: string }> = ({ to }) => {
  const firedRef = useRef(false);
  useEffect(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      toast.error('No tenés permiso para acceder a esta sección.');
    }
  }, []);
  return <Navigate to={to} replace />;
};

export const AppLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useAuthStore(state => state.logout);
  const user = useAuthStore(state => state.user);
  const branches = useAuthStore(state => state.branches);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [paymentRequiredMessage, setPaymentRequiredMessage] = useState<string | null>(null);

  // 406a: Cargar la fuente Inter solo dentro del panel autenticado (cero llamadas a Google Fonts desde /login)
  useEffect(() => {
    const id = 'nexol-admin-inter-font';
    if (typeof document === 'undefined' || document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;450;500;600&display=swap';
    document.head.appendChild(link);
  }, []);

  // Sincronización periódica / en foco de /auth/me para refrescar permisos sin cerrar sesión
  const { data: authMeData } = useQuery({
    queryKey: ['auth', 'me', user?.id, user?.businessId],
    queryFn: getAuthMe,
    enabled: Boolean(user?.id && user?.role !== 'PREVENTISTA'),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  useEffect(() => {
    if (authMeData) {
      useAuthStore.getState().syncAuthMe(authMeData);
    }
  }, [authMeData]);

  // Estado de colapso del menú lateral recordado en localStorage
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    const saved = localStorage.getItem('trackdeli_sidebar_collapsed');
    if (saved !== null) {
      return saved === 'true';
    }
    return window.innerWidth < 1280;
  });

  const toggleSidebar = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('trackdeli_sidebar_collapsed', String(next));
      return next;
    });
  };

  const { data: business, isLoading: isLoadingBusiness } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    enabled:
      user?.role !== 'PREVENTISTA' &&
      (user?.role !== 'VENDEDOR' ||
        Boolean(
          user?.permissions?.enabled &&
            Object.keys(user?.permissions?.overrides?.modules || {}).length > 0,
        )),
    staleTime: 60000,
    retry: false,
  });

  useEffect(() => {
    if (business && business.id === user?.businessId) {
      useAuthStore.getState().syncBusinessFlags({
        id: business.id,
        ...(business.sharedCatalogEnabled !== undefined
          ? { sharedCatalogEnabled: Boolean(business.sharedCatalogEnabled) }
          : {}),
        ...(business.userPermissionsEnabled !== undefined
          ? { userPermissionsEnabled: Boolean(business.userPermissionsEnabled) }
          : {}),
      });
    }
  }, [
    business?.id,
    business?.sharedCatalogEnabled,
    business?.userPermissionsEnabled,
    user?.businessId,
  ]);

  const isRestaurant = isRestaurantSalonBusiness(business, (user as any)?.business);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    setPaymentRequiredMessage(null);
  }, [user?.businessId]);

  useEffect(() => {
    const handlePaymentRequired = (e: Event) => {
      const customEvent = e as CustomEvent;
      const msg = customEvent.detail?.message || 'Tu membresía está vencida o requiere pago.';
      setPaymentRequiredMessage(msg);
    };
    const handleBranchSwitched = () => {
      setPaymentRequiredMessage(null);
    };

    window.addEventListener('trackdeli:payment_required', handlePaymentRequired);
    window.addEventListener('trackdeli:branch_switched', handleBranchSwitched);
    return () => {
      window.removeEventListener('trackdeli:payment_required', handlePaymentRequired);
      window.removeEventListener('trackdeli:branch_switched', handleBranchSwitched);
    };
  }, []);

  // 240b ajuste: Sincronización entre pestañas ante cambio de sucursal o logout en otra pestaña
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      // 1. Cierre de sesión en otra pestaña -> redirigir al login
      if (
        (e.key === 'trackdeli_access_token' && !e.newValue) ||
        (e.key === 'auth-storage' && !e.newValue)
      ) {
        logout();
        navigate('/login');
        return;
      }

      if (e.key === 'auth-storage' && e.newValue) {
        try {
          const newData = JSON.parse(e.newValue);
          const oldData = e.oldValue ? JSON.parse(e.oldValue) : null;

          if (
            (oldData?.state?.isAuthenticated && !newData?.state?.isAuthenticated) ||
            (newData?.state && !newData.state.user)
          ) {
            logout();
            navigate('/login');
            return;
          }

          const oldBizId = oldData?.state?.user?.businessId || user?.businessId;
          const newBizId = newData?.state?.user?.businessId;
          if (oldBizId && newBizId && oldBizId !== newBizId) {
            window.location.reload();
            return;
          }
        } catch {}
      }

      if (e.key === 'trackdeli_access_token' && e.newValue && e.oldValue) {
        const oldBizId = decodeTokenBusinessId(e.oldValue) || user?.businessId;
        const newBizId = decodeTokenBusinessId(e.newValue);
        if (oldBizId && newBizId && oldBizId !== newBizId) {
          window.location.reload();
          return;
        }
        // 398c: Si el token rotó en otra pestaña para la misma sucursal (ej. cambio de contraseña),
        // reconectar el socket local sin recargar ni perder estado.
        if (e.newValue !== e.oldValue) {
          const sock = useSocketStore.getState().socket;
          if (sock) {
            sock.auth = { token: e.newValue };
            sock.disconnect().connect();
          }
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [logout, navigate, user?.businessId]);

  const isMembershipInactive =
    business?.businessType !== 'EMPRESA_RIDERS' && (
      business?.isActive === false ||
      business?.membership?.status === 'EXPIRED' ||
      Boolean(paymentRequiredMessage)
    );

  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isPosManager = isSuperAdmin || user?.role === 'ENCARGADO';

  const {
    data: productsData,
    isLoading: isLoadingProducts,
    hasPreventa: productHasPreventa,
    hasPreventaHistory,
    hasCobros: productHasCobros,
  } = useMyProducts(!isSuperAdmin);

  const {
    webAdminEnabled,
    webBillingEnabled,
    canCobrar,
    isLoading: isLoadingPosAccess,
  } = usePosWebAccess();

  const isPreventista = user?.role === 'PREVENTISTA';
  const hasPreventa = isSuperAdmin || productHasPreventa;
  const canSeePreventaMenu = Boolean(
    isPosManager && (hasPreventa || hasPreventaHistory),
  );

  const isDeliveryActive =
    isSuperAdmin ||
    productsData?.products?.DELIVERY?.status === 'ACTIVE';

  const isPosActive =
    isSuperAdmin ||
    productsData?.products?.POS?.status === 'ACTIVE' ||
    (business as any)?.hasPOS === true;

  const isCobrosActive = isSuperAdmin || productHasCobros;
  const isCobrosOnly = Boolean(
    !isSuperAdmin && productHasCobros && !isPosActive && !isDeliveryActive,
  );

  const hasCarteraCobro =
    isSuperAdmin ||
    productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE' ||
    (business as any)?.hasCarteraCobro === true;

  const membershipAlert = useNotificationCenterStore((s) => s.membership);
  const tracksBatches = Boolean(
    (business as any)?.tracksBatches || (user as any)?.business?.tracksBatches,
  );

  useEffect(() => {
    if (!user?.id || isPreventista || isCobrosOnly) return;
    const notifCtx = {
      hasPos: isPosActive,
      hasCartera: hasCarteraCobro,
      tracksBatches,
    };

    useNotificationCenterStore
      .getState()
      .fetchNotifications(true, notifCtx)
      .catch(() => {});

    const interval = setInterval(() => {
      useNotificationCenterStore
        .getState()
        .fetchNotifications(true, notifCtx)
        .catch(() => {});
    }, 3 * 60 * 1000);

    const handleFocus = () => {
      useNotificationCenterStore
        .getState()
        .fetchNotifications(false, notifCtx)
        .catch(() => {});
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user?.id, user?.businessId, isPreventista, isCobrosOnly, isPosActive, hasCarteraCobro, tracksBatches]);

  const activeBranch = branches?.find(b => b.id === user?.businessId);
  const businessName = activeBranch?.name || business?.name || productsData?.businessName;

  useOrderNotifications(isDeliveryActive);

  const roleLabels: Record<string, string> = {
    ENCARGADO: 'Encargado',
    CAJERO: 'Cajero',
    VENDEDOR: 'Vendedor',
    PREVENTISTA: 'Preventista',
    REPARTIDOR: 'Repartidor',
    SUPERADMIN: 'Super Admin',
  };

  const isOrgOwner = Boolean(user?.isOrgOwner || activeBranch?.isOwner);
  const hasOrganization = Boolean(
    user?.organizationId || activeBranch?.organizationId,
  );
  const canSeeTransfers = Boolean(
    isPosActive &&
      webAdminEnabled &&
      hasOrganization &&
      hasModuleAccess(user, 'inventory', 'VIEW', isPosManager || isOrgOwner),
  );

  const { data: pendingTransfersData } = useQuery({
    queryKey: ['pos', 'transfers', 'pending-count', user?.businessId],
    queryFn: () => getPosTransferPendingCount(),
    enabled: canSeeTransfers,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const pendingTransfersCount = pendingTransfersData?.pendingCount ?? 0;

  const roleLabel = isOrgOwner
    ? 'Dueño'
    : user?.role
      ? (roleLabels[user.role] || user.role)
      : 'Usuario';

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // 0. Bloque explícito para PREVENTISTA (sin encabezado de escritorio, sin /businesses/me/products ni menú del POS)
  if (isPreventista) {
    const isAllowedPreventistaRoute =
      location.pathname.startsWith('/preventa/inicio') ||
      location.pathname.startsWith('/preventa/pedido') ||
      location.pathname.startsWith('/preventa/mis-pedidos');
    if (!isAllowedPreventistaRoute) {
      return <Navigate to="/preventa/inicio" replace />;
    }
    return (
      <div className="min-h-[100dvh] w-full bg-nx-bg font-sans antialiased text-nx-ink">
        <Outlet />
      </div>
    );
  }

  if (!isSuperAdmin && (isLoadingProducts || (isPosActive && isLoadingPosAccess))) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-nx-bg">
        <div className="w-8 h-8 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-nx-ink-2 font-medium tracking-tight">
          Verificando suscripciones del negocio...
        </p>
      </div>
    );
  }

  // Si no tiene activo ni Delivery ni POS ni Preventa ni Cobros, bloquear acceso
  if (!isDeliveryActive && !isPosActive && !hasPreventa && !hasPreventaHistory && !isCobrosActive) {
    return (
      <DeliveryAccessBlocked
        businessName={business?.name || productsData?.businessName}
        onLogout={handleLogout}
      />
    );
  }

  const isPosRoute = location.pathname.startsWith('/pos');
  const isCajero = user?.role === 'CAJERO';
  const isVendedor = user?.role === 'VENDEDOR';
  const isPosCobrar = location.pathname === '/pos/cobrar';
  const isFullscreen =
    (isPosCobrar &&
      (new URLSearchParams(location.search).get('fullscreen') === 'true' ||
        localStorage.getItem('pos_fullscreen') === 'true'));

  // 0.5. Aislamiento completo para negocios con solo NEXOL Cobros (Ticket 360b)
  if (isCobrosOnly) {
    // El rol VENDEDOR no tiene acceso a NEXOL Cobros
    if (isVendedor) {
      return (
        <DeliveryAccessBlocked
          businessName={business?.name || productsData?.businessName}
          onLogout={handleLogout}
        />
      );
    }

    const isAllowedCobrosRoute = isCajero
      ? location.pathname === '/cobros' ||
        location.pathname === '/cobros/configuracion'
      : location.pathname === '/cobros' ||
        location.pathname.startsWith('/cobros/') ||
        location.pathname === '/team';

    if (!isAllowedCobrosRoute) {
      return <Navigate to="/cobros" replace />;
    }
  }

  const canCajeroSeePreventaEntregas = Boolean(isCajero && hasPreventa);
  const useCustomRouteGuards = Boolean(
    !isCobrosOnly &&
      user?.permissions?.enabled &&
      !isOrgOwner &&
      CUSTOMIZABLE_ROLES.has(String(user?.role || '').toUpperCase()),
  );

  const routeAccessCtx: RouteAccessContext = {
    user,
    isPosActive,
    isDeliveryActive,
    webAdminEnabled,
    webBillingEnabled,
    hasCarteraCobro,
    isRestaurant,
    canSeeTransfers,
    canSeePreventa: canSeePreventaMenu,
    canSeePreventaEntregas: canCajeroSeePreventaEntregas,
    businessType: business?.businessType,
  };

  const isDeniedByCustomPermissions =
    useCustomRouteGuards &&
    !isLoadingBusiness &&
    !canAccessAdminRoute(location.pathname, routeAccessCtx);

  const fallbackPermRoute = isDeniedByCustomPermissions
    ? getDefaultAllowedAdminRoute(routeAccessCtx)
    : null;

  if (isDeniedByCustomPermissions && fallbackPermRoute && fallbackPermRoute !== location.pathname) {
    return <PermissionDeniedRedirect to={fallbackPermRoute} />;
  }

  // 1. Reglas de ruta por rol (activas cuando permisos por usuario está apagado o rol no personalizable)
  if (!useCustomRouteGuards) {
    const isAllowedCajeroPos =
      isPosCobrar ||
      location.pathname.startsWith('/pos/tables') ||
      location.pathname.startsWith('/pos/inventory') ||
      location.pathname.startsWith('/pos/sales') ||
      location.pathname.startsWith('/pos/quotes') ||
      location.pathname.startsWith('/pos/cash-registers') ||
      (canCajeroSeePreventaEntregas && location.pathname === '/preventa/entregas') ||
      location.pathname === '/settings';
    if (!isCobrosOnly && isCajero && !isAllowedCajeroPos) {
      return <Navigate to="/pos/cobrar" replace />;
    }

    // Vendedor solo accede a Proformas en web admin
    if (!isCobrosOnly && isVendedor && !location.pathname.startsWith('/pos/quotes')) {
      return <Navigate to="/pos/quotes" replace />;
    }

    // Rutas /preventa/* solo visibles para ENCARGADO/SUPERADMIN cuando el negocio tiene (o tuvo) PREVENTA,
    // o /preventa/entregas para CAJERO cuando PREVENTA está activo
    const isCajeroAllowedPreventaRoute =
      canCajeroSeePreventaEntregas && location.pathname === '/preventa/entregas';
    if (location.pathname.startsWith('/preventa') && !canSeePreventaMenu && !isCajeroAllowedPreventaRoute) {
      return <Navigate to={isPosActive ? '/pos/dashboard' : '/dashboard'} replace />;
    }

    // Salón (/pos/tables) solo abre en negocios de rubro restaurante (y no taller)
    if (location.pathname.startsWith('/pos/tables') && !isLoadingBusiness && !isRestaurant) {
      return <Navigate to={isCajero ? '/pos/cobrar' : '/pos/dashboard'} replace />;
    }

    // Traslados (/pos/transfers) solo para negocios de grupo y rol ENCARGADO/dueño/SUPERADMIN
    if (location.pathname.startsWith('/pos/transfers') && !canSeeTransfers) {
      return <Navigate to={isCajero ? '/pos/cobrar' : '/pos/dashboard'} replace />;
    }
  }

  // 2. Modo pantalla completa para POS en Cobrar
  if (isPosCobrar && isFullscreen) {
    return (
      <div className="h-[100dvh] w-full bg-nx-bg overflow-hidden">
        <Outlet />
      </div>
    );
  }

  // Si el negocio solo tiene POS y el acceso web básico está apagado
  if (
    isPosActive &&
    !isDeliveryActive &&
    !webAdminEnabled &&
    !location.pathname.startsWith('/preventa')
  ) {
    return (
      <WebAccessDisabledView
        isFullScreen={true}
        hasDelivery={false}
        onLogout={handleLogout}
      />
    );
  }

  const pageVariants = {
    initial: { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4 },
  };

  // Mantener una sola clave de animación para las pestañas administrativas de Preventa
  // y evitar el parpadeo/cambio de pantalla completo al cambiar entre sub-secciones.
  const isPreventaAdminRoute =
    location.pathname.startsWith('/preventa/') &&
    !location.pathname.startsWith('/preventa/inicio') &&
    !location.pathname.startsWith('/preventa/pedido') &&
    !location.pathname.startsWith('/preventa/mis-pedidos');
  const pageMotionKey = isPreventaAdminRoute ? 'preventa-admin' : location.pathname;

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-nx-bg font-sans antialiased text-nx-ink">
      {/* 1. Barra superior fija estilo POS desktop (oculta en celular/tablet cuando está en /pos/cobrar para evitar encabezados apilados) */}
      <div className={isPosCobrar ? 'hidden lg:block shrink-0' : 'shrink-0'}>
        <Header
          onOpenMobileMenu={() => setSidebarOpen(true)}
          onOpenChangePassword={() => setChangePasswordOpen(true)}
          businessName={businessName}
          activeBranchName={activeBranch?.name}
          user={user}
          roleLabel={roleLabel}
          branches={branches}
          isPosActive={isPosActive}
          isCobrosOnly={isCobrosOnly}
        />
      </div>

      {/* Banner anticipado / período de gracia de membresía */}
      <MembershipBanner />

      {/* Banner de advertencia si la membresía está inactiva */}
      {isMembershipInactive && !membershipAlert?.shouldShowTopBanner && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-800/60 px-4 lg:px-6 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200 z-20 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
            <div className="truncate">
              <span className="font-semibold">Membresía inactiva o pago pendiente: </span>
              <span className="text-amber-800 dark:text-amber-200">
                {paymentRequiredMessage || 'Tu suscripción ha vencido. Contacta al soporte para renovar y habilitar todas las operaciones.'}
              </span>
            </div>
          </div>
          <a
            href={`https://wa.me/50588068133?text=Hola,%20deseo%20activar/renovar%20la%20membres%C3%ADa%20de%20mi%20negocio%20(${encodeURIComponent(business?.name || 'mi negocio')})%20en%20TrackDeli`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg transition-colors shadow-xs shrink-0 self-end sm:self-auto"
          >
            <WhatsappLogo size={14} weight="fill" />
            <span>Contactar Soporte</span>
          </a>
        </div>
      )}

      {/* 2. Cuerpo: Menú lateral izquierdo y contenido principal */}
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          isCollapsed={isCollapsed}
          onToggleCollapse={toggleSidebar}
          mobileOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          onOpenChangePassword={() => setChangePasswordOpen(true)}
          onLogout={handleLogout}
          user={user}
          roleLabel={roleLabel}
          business={business}
          businessName={businessName}
          isPosActive={isPosActive}
          webAdminEnabled={webAdminEnabled}
          webBillingEnabled={webBillingEnabled}
          canCobrar={canCobrar}
          isPosManager={isPosManager}
          isCajero={isCajero}
          isVendedor={isVendedor}
          isRestaurant={isRestaurant}
          isDeliveryActive={isDeliveryActive}
          hasCarteraCobro={hasCarteraCobro}
          canSeePreventa={canSeePreventaMenu}
          canSeePreventaEntregas={canCajeroSeePreventaEntregas}
          isPreventista={isPreventista}
          canSeeTransfers={canSeeTransfers}
          pendingTransfersCount={pendingTransfersCount}
          isCobrosOnly={isCobrosOnly}
        />

        <main
          className={`flex-1 overflow-x-hidden min-w-0 bg-nx-bg ${
            isPosCobrar ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={pageMotionKey}
              initial="initial"
              animate="animate"
              exit="exit"
              variants={pageVariants}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className={isPosCobrar ? 'h-full lg:p-4' : 'p-4 lg:p-6 min-h-full'}
            >
              {isPosRoute && !webAdminEnabled ? (
                <WebAccessDisabledView
                  isFullScreen={false}
                  hasDelivery={isDeliveryActive}
                  onLogout={handleLogout}
                />
              ) : (
                <Outlet />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {!isCobrosOnly && <NotificationCenterDrawer />}
      <MembershipStatusModal />
      <ChangeMyPasswordModal
        isOpen={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />
    </div>
  );
};
