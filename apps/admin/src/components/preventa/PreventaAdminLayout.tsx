import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';
import { PreventaLayoutContext, PreventaSubNav } from './PreventaSubNav';

function getPreventaSubtitle(pathname: string): string {
  if (pathname.startsWith('/preventa/clientes')) {
    return 'Clientes asignados a tus rutas de preventa y nuevos clientes registrados en calle.';
  }
  if (pathname.startsWith('/preventa/rutas')) {
    return 'Organizá las rutas por vendedor, los días de visita y el orden de los clientes.';
  }
  if (pathname.startsWith('/preventa/bodega')) {
    return 'Prepará pedidos, ajustá faltantes e imprimí listas de carga y hojas de pedido.';
  }
  if (pathname.startsWith('/preventa/entregas')) {
    return 'Cuando regrese el camión, registrá qué recibió cada cliente y cómo pagó. Así se genera el comprobante normal de venta.';
  }
  if (pathname.startsWith('/preventa/reportes')) {
    return 'Consultá ventas por vendedor, cumplimiento de visitas, cartera por ruta, productos y faltantes.';
  }
  if (pathname.startsWith('/preventa/vendedores')) {
    return 'Creá y administrá los vendedores en ruta y reasigná sus rutas cuando sea necesario.';
  }
  if (pathname.startsWith('/preventa/configuracion')) {
    return 'Definí las reglas generales de entrega, precios, crédito y visitas para preventa.';
  }
  return 'Administrá clientes, rutas, bodega, entregas y reportes de preventa.';
}

/**
 * Layout persistente para las pestañas administrativas de Preventa.
 * Mantiene el encabezado y la barra de pestañas fijos sin remontar ni parpadear al cambiar de sección.
 */
export const PreventaAdminLayout: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isCajero = user?.role === 'CAJERO';
  const { isPreventaReadOnly } = useMyProducts(user?.role !== 'SUPERADMIN');

  // CAJERO solo entra a /preventa/entregas con su encabezado propio, sin pestañas de encargado
  if (isCajero) {
    return <Outlet />;
  }

  return (
    <PreventaLayoutContext.Provider value={true}>
      <div className="max-w-7xl mx-auto space-y-5">
        <PreventaSubNav
          subtitle={getPreventaSubtitle(location.pathname)}
          isReadOnly={isPreventaReadOnly}
          forceRender={true}
        />
        <Outlet />
      </div>
    </PreventaLayoutContext.Provider>
  );
};
