import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  CreditCard,
  Receipt,
  ChartBar,
  Wallet,
  ShieldCheck,
  Lock,
} from '@phosphor-icons/react';
import { useAuthStore } from '../store/auth.store';
import { useQuery } from '@tanstack/react-query';
import { getMyBusiness } from 'api-client';
import { useMyProducts } from '../hooks/useMyProducts';
import { usePosWebAccess } from '../hooks/usePosWebAccess';
import { PayablesTab } from '../components/finances/PayablesTab';
import { ExpensesTab } from '../components/finances/ExpensesTab';
import { IncomeStatementTab } from '../components/finances/IncomeStatementTab';
import { ReceivablesNotice } from '../components/finances/ReceivablesNotice';
import { useUserPermissions } from '../utils/userPermissions';

export type FinanceTabKey = 'payables' | 'expenses' | 'income-statement' | 'receivables';

export const FinancesPage: React.FC = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const perms = useUserPermissions();
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isLegacyManager = isSuperAdmin || user?.role === 'ENCARGADO';
  const isAllowedRole = perms.canView('expenses_finances', isLegacyManager);
  const canViewCosts = perms.canViewCosts;

  const [activeTab, setActiveTab] = useState<FinanceTabKey>('payables');
  const [payablesDeepLink, setPayablesDeepLink] = useState<{
    onlyOverdue: boolean;
    ts: number;
  }>({ onlyOverdue: false, ts: 0 });
  const [receivablesDeepLink, setReceivablesDeepLink] = useState<{
    filter: 'ALL' | 'OVERDUE' | 'DUE_SOON' | 'CURRENT';
    ts: number;
  }>({ filter: 'ALL', ts: 0 });

  useEffect(() => {
    const st = (location.state as any) || null;
    if (!st) return;
    const ts = st._notifTs || Date.now();
    if (st.tab === 'receivables') {
      setActiveTab('receivables');
      const rawFilter = String(st.filter || 'ALL').toUpperCase();
      const mappedFilter =
        rawFilter === 'OVERDUE' || rawFilter === 'DUE_SOON' || rawFilter === 'CURRENT'
          ? rawFilter
          : 'ALL';
      setReceivablesDeepLink({ filter: mappedFilter, ts });
    } else if (st.tab === 'payables') {
      setActiveTab('payables');
      setPayablesDeepLink({ onlyOverdue: Boolean(st.onlyOverdue), ts });
    } else if (st.tab === 'expenses' || st.tab === 'income-statement') {
      setActiveTab(st.tab);
    }
  }, [location.state]);

  // Negocio y moneda
  const { data: business } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 60000,
  });

  const currency = (business as any)?.currency || 'NIO';

  // Productos y control de acceso web (Ticket 166)
  const { data: productsData, isLoading: isLoadingProducts } = useMyProducts(!isSuperAdmin);
  const { webAdminEnabled } = usePosWebAccess();

  const hasCarteraCobro =
    isSuperAdmin ||
    productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE' ||
    (business as any)?.hasCarteraCobro === true;

  // Validación de permiso de usuario por rol (Ticket 166 / Fase 1)
  if (!isAllowedRole) {
    return (
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 max-w-lg mx-auto text-center space-y-3 mt-12 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
          <ShieldCheck size={26} weight="duotone" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">Acceso restringido</h3>
        <p className="text-xs text-nx-ink-2 leading-relaxed">
          No tienes permisos para acceder al módulo de Finanzas. Esta sección es exclusiva
          para el Encargado o Administrador del negocio.
        </p>
      </div>
    );
  }

  // Validación de acceso web básico (Ticket 166)
  if (!isSuperAdmin && !webAdminEnabled) {
    return (
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 max-w-lg mx-auto text-center space-y-3 mt-12 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center mx-auto">
          <Lock size={26} weight="duotone" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">Acceso Web deshabilitado</h3>
        <p className="text-xs text-nx-ink-2 leading-relaxed">
          El acceso administrativo web está inactivo para este negocio. Consulta con el soporte para habilitarlo.
        </p>
      </div>
    );
  }

  // Validación de contratación del add-on Finanzas (CARTERA_COBRO)
  if (!isLoadingProducts && !hasCarteraCobro) {
    return (
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 max-w-lg mx-auto text-center space-y-3 mt-12 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center mx-auto">
          <Lock size={26} weight="duotone" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">Módulo Finanzas no contratado</h3>
        <p className="text-xs text-nx-ink-2 leading-relaxed">
          Tu negocio no tiene activo el módulo de Finanzas (Cuentas por pagar, Gastos, Estado de resultados y Cartera). Contacta a soporte para activarlo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12 max-w-7xl mx-auto">
      {/* Header de la página */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">Finanzas</h1>
          <p className="text-xs text-nx-ink-2 mt-0.5">
            Cuentas por pagar a proveedores, registro de gastos y estado de resultados
          </p>
        </div>
      </div>

      {/* Navegación por pestañas */}
      <div className="border-b border-nx-border-strong">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1">
          {[
            {
              id: 'payables' as const,
              label: 'Por pagar',
              icon: <CreditCard size={16} weight="regular" className="shrink-0" />,
            },
            {
              id: 'expenses' as const,
              label: 'Gastos',
              icon: <Receipt size={16} weight="regular" className="shrink-0" />,
            },
            ...(canViewCosts
              ? [
                  {
                    id: 'income-statement' as const,
                    label: 'Estado de resultados',
                    icon: <ChartBar size={16} weight="regular" className="shrink-0" />,
                  },
                ]
              : []),
            {
              id: 'receivables' as const,
              label: 'Por cobrar',
              icon: <Wallet size={16} weight="regular" className="shrink-0" />,
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 sm:px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'border-nx-ink text-nx-ink'
                    : 'border-transparent text-nx-ink-2 hover:text-nx-ink hover:border-nx-border-strong'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido de la pestaña activa */}
      <div>
        {activeTab === 'payables' && (
          <PayablesTab
            currency={currency}
            initialOnlyOverdue={payablesDeepLink.onlyOverdue}
            filterTrigger={payablesDeepLink.ts}
          />
        )}
        {activeTab === 'expenses' && <ExpensesTab currency={currency} />}
        {activeTab === 'income-statement' && canViewCosts && (
          <IncomeStatementTab currency={currency} />
        )}
        {activeTab === 'receivables' && (
          <ReceivablesNotice
            currency={currency}
            initialFilter={receivablesDeepLink.filter}
            filterTrigger={receivablesDeepLink.ts}
          />
        )}
      </div>
    </div>
  );
};
