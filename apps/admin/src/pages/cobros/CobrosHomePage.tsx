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
import { getCobrosVocabulary } from '../../utils/cobrosVocabulary';

function getVerticalMeta(vertical?: string | null) {
  const vocab = getCobrosVocabulary(vertical);
  switch (vocab.vertical) {
    case 'AGUA':
      return { label: vocab.homeBadgeLabel, Icon: Drop };
    case 'GENERICO':
      return { label: vocab.homeBadgeLabel, Icon: Buildings };
    case 'COLEGIO':
    default:
      return { label: vocab.homeBadgeLabel, Icon: GraduationCap };
  }
}

export const CobrosHomePage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const { data: productsData, cobrosVertical, cobrosMultiUnitEnabled, cobrosUnits } =
    useMyProducts(user?.role !== 'SUPERADMIN');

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
          {cobrosMultiUnitEnabled && cobrosUnits.length > 0 && (
            <div
              data-testid="cobros-home-units"
              className="flex items-center gap-1.5 flex-wrap mt-2"
            >
              <span className="text-xs text-nx-ink-2">Unidades:</span>
              {cobrosUnits.map((unit) => (
                <span
                  key={unit.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink border border-nx-border"
                >
                  <span>{unit.name}</span>
                  <span className="font-mono text-nx-ink-2">
                    ({unit.receiptPrefix})
                  </span>
                </span>
              ))}
            </div>
          )}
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
