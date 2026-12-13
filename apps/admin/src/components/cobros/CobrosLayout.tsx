import React, { useEffect } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';

const BLOCKED_COBROS_ROLES = new Set([
  'VENDEDOR',
  'PREVENTISTA',
  'REPARTIDOR',
  'WAITER',
]);

/**
 * Protección para rutas /cobros/*.
 * - Sin COBROS activo o para roles no permitidos (ej. VENDEDOR): redirige al inicio normal.
 * - Ante 403 COBROS_DISABLED en tiempo real: invalida productos y redirige al inicio normal.
 */
export const CobrosLayout: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isBlockedRole = Boolean(user?.role && BLOCKED_COBROS_ROLES.has(user.role));

  const { hasCobros, hasSessionProducts, isLoading } = useMyProducts(!isSuperAdmin);

  useEffect(() => {
    const handleCobrosDisabled = () => {
      queryClient.invalidateQueries({ queryKey: ['businesses', 'me', 'products'] });
      navigate('/', { replace: true });
    };
    window.addEventListener('trackdeli:cobros_disabled', handleCobrosDisabled);
    return () => {
      window.removeEventListener('trackdeli:cobros_disabled', handleCobrosDisabled);
    };
  }, [navigate, queryClient]);

  if (isBlockedRole) {
    return <Navigate to="/" replace />;
  }

  if (!isSuperAdmin && isLoading && !hasSessionProducts) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isSuperAdmin && !hasCobros) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};
