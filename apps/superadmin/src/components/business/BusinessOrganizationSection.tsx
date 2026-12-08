import React from 'react';
import { Link } from 'react-router-dom';
import {
  Buildings,
  Storefront,
  Crown,
  ArrowRight,
  CircleNotch,
  Plus,
} from '@phosphor-icons/react';
import { useOrganization } from '../../hooks/useOrganizations';

interface BusinessOrganizationSectionProps {
  business: {
    id: string;
    name: string;
    organizationId?: string | null;
    organization?: {
      id: string;
      name: string;
    } | null;
    industryId?: string | null;
    industry?: {
      id: string;
      name: string;
      code?: string;
    } | null;
    businessType?: string | null;
  };
  onAddBranch?: () => void;
}

export const BusinessOrganizationSection: React.FC<BusinessOrganizationSectionProps> = ({
  business,
  onAddBranch,
}) => {
  // Usa directamente el organizationId devuelto por el API (sin N+1 sobre todas las organizaciones)
  const directOrgId = business.organizationId || business.organization?.id || null;
  const { data: currentOrg, isLoading } = useOrganization(directOrgId);

  const branchCount = currentOrg?.businesses?.length ?? 0;
  const ownerCount = currentOrg?.owners?.length ?? 0;
  const orgRubroName = currentOrg?.industry?.name || business.industry?.name || null;
  const canAddBranch = Boolean(onAddBranch && business.businessType !== 'EMPRESA_RIDERS');

  return (
    <div className="bg-white rounded-xl border border-gray-200/80 p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-[15px] font-semibold text-gray-900 leading-tight flex items-center gap-2">
              <Buildings size={18} className="text-gray-700 shrink-0" />
              <span>Empresa y sucursales</span>
            </h3>

            {isLoading && directOrgId ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
                <CircleNotch size={12} className="animate-spin" />
                <span>Cargando...</span>
              </span>
            ) : currentOrg ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800 border border-gray-200 flex-wrap">
                <span>{currentOrg.name}</span>
                {orgRubroName && (
                  <span className="text-gray-600 font-normal">· {orgRubroName}</span>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                Independiente
              </span>
            )}
          </div>

          {currentOrg ? (
            <div className="flex items-center gap-4 flex-wrap text-xs text-gray-600 pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <Storefront size={14} className="text-gray-400" />
                <span>
                  {branchCount} {branchCount === 1 ? 'sucursal' : 'sucursales'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Crown size={14} className="text-amber-500" weight="fill" />
                <span>
                  {ownerCount} {ownerCount === 1 ? 'dueño' : 'dueños'}
                </span>
              </span>
              <span className="text-gray-500">
                Administrá sucursales, dueños y accesos desde el detalle del grupo.
              </span>
            </div>
          ) : (
            <p className="text-xs text-gray-500 max-w-xl">
              Este negocio opera de forma independiente. Si agregás una sucursal, se creará automáticamente un grupo con el mismo rubro y ambos locales quedarán vinculados.
            </p>
          )}
        </div>

        <div className="shrink-0 flex items-center gap-2 flex-wrap">
          {canAddBranch && (
            <button
              type="button"
              onClick={onAddBranch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus size={14} weight="bold" />
              <span>Agregar sucursal</span>
            </button>
          )}
          {currentOrg ? (
            <Link
              to={`/organizations/${currentOrg.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-900 transition-colors"
            >
              <span>Ver grupo</span>
              <ArrowRight size={14} />
            </Link>
          ) : (
            <Link
              to="/organizations"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-900 transition-colors"
            >
              <span>Ir a Grupos</span>
              <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
