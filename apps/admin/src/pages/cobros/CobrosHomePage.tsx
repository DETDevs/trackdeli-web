import React from 'react';
import { Link } from 'react-router-dom';
import {
  GraduationCap,
  Drop,
  Buildings,
  ChartBar,
  SlidersHorizontal,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';

function getVerticalMeta(vertical?: string | null) {
  switch (vertical) {
    case 'AGUA':
      return { label: 'Agua', Icon: Drop };
    case 'GENERICO':
      return { label: 'Cobros recurrentes', Icon: Buildings };
    case 'COLEGIO':
    default:
      return { label: 'Colegio', Icon: GraduationCap };
  }
}

export const CobrosHomePage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const { data: productsData, cobrosVertical } = useMyProducts(
    user?.role !== 'SUPERADMIN',
  );

  const activeBranch = branches?.find((b) => b.id === user?.businessId);
  const businessName =
    activeBranch?.name ||
    productsData?.businessName ||
    user?.business?.name ||
    'NEXOL Cobros';

  const { label: verticalLabel, Icon: VerticalIcon } =
    getVerticalMeta(cobrosVertical);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight truncate">
              {businessName}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-nx-accent-soft text-nx-accent-ink border border-nx-accent-border">
              <VerticalIcon size={14} weight="bold" />
              <span>{verticalLabel}</span>
            </span>
          </div>
          <p className="text-sm text-nx-ink-2 mt-1">
            Panel de control y consulta de NEXOL Cobros
          </p>
        </div>

        <Link
          to="/cobros/configuracion"
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs sm:text-sm font-medium text-nx-ink transition-colors self-start sm:self-auto"
        >
          <SlidersHorizontal size={16} />
          <span>Ver políticas</span>
        </Link>
      </div>

      <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 sm:p-12 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink-2">
          <ChartBar size={28} weight="duotone" />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h2 className="text-base font-semibold text-nx-ink">
            Resumen de cobros
          </h2>
          <p className="text-sm text-nx-ink-2 leading-relaxed">
            Acá vas a ver lo cobrado, la mora y los próximos vencimientos.
          </p>
        </div>
      </div>
    </div>
  );
};
