import React from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppLayout } from "../layouts/AppLayout";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { useAuthStore } from "../store/auth.store";

import { isLoginTransitionActive } from "../utils/loginTransition";
import { ChunkLoadErrorBoundary } from "../components/common/ChunkLoadErrorBoundary";

const LoginPage = React.lazy(() =>
  import("../pages/LoginPage").then((m) => ({ default: m.LoginPage }))
);
import { DashboardPage } from "../pages/DashboardPage";
import { OrdersPage } from "../pages/OrdersPage";
import { CreateOrderPage } from "../pages/CreateOrderPage";
import { OrderDetailPage } from "../pages/OrderDetailPage";
import { StaffPage } from "../pages/StaffPage";
import { TeamPage } from "../pages/TeamPage";
import { ReportsPage } from "../pages/ReportsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { ClientsPage } from "../pages/ClientsPage";
import { CustomersPage } from "../pages/CustomersPage";
import { CommissionsPage } from "../pages/CommissionsPage";
import { InviteCodesPage } from "../pages/InviteCodesPage";

import { PosDashboardPage } from "../pages/pos/PosDashboardPage";
import { PosSalesPage } from "../pages/pos/PosSalesPage";
import { PosAnalyticsPage } from "../pages/pos/PosAnalyticsPage";
import { PosInventoryPage } from "../pages/pos/PosInventoryPage";
import { PosPurchasesPage } from "../pages/pos/PosPurchasesPage";
import { PosTransfersPage } from "../pages/pos/PosTransfersPage";
import { PosTablesPage } from "../pages/pos/PosTablesPage";
import { PosTableOrderPage } from "../pages/pos/PosTableOrderPage";
import { PosCashRegistersPage } from "../pages/pos/PosCashRegistersPage";
import { PosCobrarPage } from "../pages/pos/PosCobrarPage";
import { PosQuotesPage } from "../pages/pos/PosQuotesPage";
import { PosPromotionsPage } from "../pages/pos/PosPromotionsPage";
import { PosLabelsPage } from "../pages/pos/PosLabelsPage";
import { FinancesPage } from "../pages/FinancesPage";
import { PreventaHomePage } from "../pages/preventa/PreventaHomePage";
import { PreventaNewOrderPage } from "../pages/preventa/PreventaNewOrderPage";
import { PreventaMisPedidosPage } from "../pages/preventa/PreventaMisPedidosPage";
import { PreventaAdminLayout } from "../components/preventa/PreventaAdminLayout";
import { PreventaClientesPage } from "../pages/preventa/PreventaClientesPage";
import { PreventaRutasPage } from "../pages/preventa/PreventaRutasPage";
import { PreventaBodegaPage } from "../pages/preventa/PreventaBodegaPage";
import { PreventaEntregasPage } from "../pages/preventa/PreventaEntregasPage";
import { PreventaReportesPage } from "../pages/preventa/PreventaReportesPage";
import { PreventaSellersPage } from "../pages/preventa/PreventaSellersPage";
import { PreventaSettingsPage } from "../pages/preventa/PreventaSettingsPage";
import { CobrosLayout } from "../components/cobros/CobrosLayout";
import { CobrosHomePage } from "../pages/cobros/CobrosHomePage";
import { CobrosPoliciesPage } from "../pages/cobros/CobrosPoliciesPage";
import { useMyProducts } from "../hooks/useMyProducts";
import { usePosWebAccess } from "../hooks/usePosWebAccess";
import {
  CUSTOMIZABLE_ROLES,
  getDefaultAllowedAdminRoute,
} from "../utils/userPermissions";

const PublicRoute = ({ children }: { children: React.ReactNode }) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  if (isAuthenticated && !isLoginTransitionActive()) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const RootIndex = () => {
  const user = useAuthStore((state) => state.user);
  const {
    data: productsData,
    isLoading,
    isCobrosOnly,
    hasSessionProducts,
    hasPreventa,
  } = useMyProducts(user?.role !== 'PREVENTISTA');
  const { webAdminEnabled, webBillingEnabled } = usePosWebAccess();

  // Preventista va directo a su pantalla móvil de preventa (Ticket 320b)
  if (user?.role === 'PREVENTISTA') {
    return <Navigate to="/preventa/inicio" replace />;
  }

  if (isLoading && !hasSessionProducts) {
    return null;
  }

  // Negocio solo NEXOL Cobros redirige a /cobros (encargado y cajero)
  if (isCobrosOnly && user?.role !== 'VENDEDOR') {
    return <Navigate to="/cobros" replace />;
  }

  const isDeliveryActive = productsData?.products?.DELIVERY?.status === 'ACTIVE';
  const isPosActive = productsData?.products?.POS?.status === 'ACTIVE';
  const hasCarteraCobro = productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE';

  // Con permisos por usuario activos y excepciones, elegir el primer destino permitido sin disparar aviso de bloqueo
  if (
    user?.permissions?.enabled &&
    !user.isOrgOwner &&
    CUSTOMIZABLE_ROLES.has(String(user.role || '').toUpperCase()) &&
    Object.keys(user.permissions.overrides?.modules || {}).length > 0
  ) {
    const target = getDefaultAllowedAdminRoute({
      user,
      isPosActive,
      isDeliveryActive,
      webAdminEnabled,
      webBillingEnabled,
      hasCarteraCobro,
      isRestaurant: false,
      canSeeTransfers: false,
      canSeePreventa: hasPreventa,
      canSeePreventaEntregas: user.role === 'CAJERO' && hasPreventa,
    });
    return <Navigate to={target} replace />;
  }

  // Vendedor va directo a Proformas (VENDEDOR no ve NEXOL Cobros)
  if (user?.role === 'VENDEDOR') {
    return <Navigate to="/pos/quotes" replace />;
  }

  // Cajero va directo al POS en pantalla completa (Ticket 251b)
  if (user?.role === 'CAJERO') {
    return <Navigate to="/pos/cobrar" replace />;
  }

  if (isLoading) {
    return null;
  }

  if (!isDeliveryActive && isPosActive) {
    return <Navigate to="/pos/dashboard" replace />;
  }

  return <Navigate to="/dashboard" replace />;
};

const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <PublicRoute>
        <ChunkLoadErrorBoundary>
          <React.Suspense
            fallback={<div style={{ minHeight: "100dvh", background: "#0E2A10" }} />}
          >
            <LoginPage />
          </React.Suspense>
        </ChunkLoadErrorBoundary>
      </PublicRoute>
    ),
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <RootIndex /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "orders", element: <OrdersPage /> },
      { path: "orders/new", element: <CreateOrderPage /> },
      { path: "orders/:id", element: <OrderDetailPage /> },
      { path: "clients", element: <ClientsPage /> },
      { path: "customers", element: <CustomersPage /> },
      { path: "customers/:id", element: <CustomersPage /> },
      { path: "team", element: <TeamPage /> },
      { path: "staff", element: <StaffPage /> },
      { path: "invites", element: <InviteCodesPage /> },
      { path: "reports", element: <ReportsPage /> },
      { path: "commissions", element: <CommissionsPage /> },
      { path: "settings", element: <SettingsPage /> },
      // Módulos POS (Backoffice de consulta - Ticket 144b)
      { path: "pos/dashboard", element: <PosDashboardPage /> },
      { path: "pos/sales", element: <PosSalesPage /> },
      { path: "pos/analytics", element: <PosAnalyticsPage /> },
      { path: "pos/inventory", element: <PosInventoryPage /> },
      { path: "pos/labels", element: <PosLabelsPage /> },
      { path: "pos/promotions", element: <PosPromotionsPage /> },
      { path: "pos/purchases", element: <PosPurchasesPage /> },
      { path: "pos/transfers", element: <PosTransfersPage /> },
      { path: "pos/tables", element: <PosTablesPage /> },
      { path: "pos/tables/:id", element: <PosTableOrderPage /> },
      { path: "pos/cash-registers", element: <PosCashRegistersPage /> },
      { path: "pos/reports", element: <ReportsPage /> },
      { path: "pos/cobrar", element: <PosCobrarPage /> },
      { path: "pos/quotes", element: <PosQuotesPage /> },
      { path: "finances", element: <FinancesPage /> },
      { path: "pos/finances", element: <Navigate to="/finances" replace /> },
      // Módulo Preventa (Tickets 320b / 321b / 322b / 323b / 324b — sin usePosWebDevice)
      { path: "preventa/inicio", element: <PreventaHomePage /> },
      { path: "preventa/pedido/nuevo", element: <PreventaNewOrderPage /> },
      { path: "preventa/mis-pedidos", element: <PreventaMisPedidosPage /> },
      {
        path: "preventa",
        element: <PreventaAdminLayout />,
        children: [
          { index: true, element: <Navigate to="/preventa/clientes" replace /> },
          { path: "clientes", element: <PreventaClientesPage /> },
          { path: "rutas", element: <PreventaRutasPage /> },
          { path: "rutas/:id", element: <PreventaRutasPage /> },
          { path: "bodega", element: <PreventaBodegaPage /> },
          { path: "entregas", element: <PreventaEntregasPage /> },
          { path: "reportes", element: <PreventaReportesPage /> },
          { path: "vendedores", element: <PreventaSellersPage /> },
          { path: "configuracion", element: <PreventaSettingsPage /> },
        ],
      },
      // Módulo NEXOL Cobros (Ticket 360b)
      {
        path: "cobros",
        element: <CobrosLayout />,
        children: [
          { index: true, element: <CobrosHomePage /> },
          { path: "configuracion", element: <CobrosPoliciesPage /> },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <RootIndex />,
  },
], {
  future: {
    v7_normalizeFormMethod: true,
    v7_fetcherPersist: true,
    v7_partialHydration: true,
    v7_relativeSplatPath: true,
    v7_skipActionErrorRevalidation: true,
  }
});

export default router;
