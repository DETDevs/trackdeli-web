import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Buildings,
  Storefront,
  Crown,
  UserCheck,
  Plus,
  Trash,
  WarningCircle,
  CircleNotch,
  MagnifyingGlass,
  ArrowSquareOut,
  Stack,
  CheckCircle,
  Eye,
} from '@phosphor-icons/react';
import type { SharedCatalogActivationResult } from 'api-client';
import { TopBar } from '../components/layout/TopBar';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import {
  CreateBusinessWizardModal,
  type CreatedBusinessSummary,
} from '../components/modals/CreateBusinessWizardModal';
import { BusinessCredentialsModal } from '../components/modals/BusinessCredentialsModal';
import {
  useOrganization,
  useDeleteOrganization,
  useSetBusinessOrganization,
  useAddOrganizationOwner,
  useRemoveOrganizationOwner,
  useGrantOrganizationAccess,
  useRevokeOrganizationAccess,
  useActivateSharedCatalog,
} from '../hooks/useOrganizations';
import { useBusinesses, type BusinessItem } from '../hooks/useBusinesses';
import { useSuperAdminUsers } from '../hooks/useSuperAdminUsers';
import { getMembershipPillInfo, formatDueText } from '../utils/membershipDates';
import { formatCurrency } from '../utils/format';

const SALE_MODALITY_SHORT: Record<string, string> = {
  MEMBRESIA_MENSUAL: 'Membresía mensual',
  MEMBRESIA: 'Membresía mensual',
  PAGO_UNICO_SISTEMA: 'Pago único',
  SOLO_SISTEMA: 'Pago único',
  COMBO_COMPLETO: 'Combo completo',
  COMBO_PARCIAL: 'Combo parcial',
};

const PRODUCT_SHORT_LABEL: Record<string, string> = {
  POS: 'POS',
  CARTERA_COBRO: 'Finanzas',
  DELIVERY: 'Delivery',
  CITAS: 'Citas',
  PREVENTA: 'Preventa',
  COBROS: 'NEXOL Cobros',
};

const ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Mismo rol (Encargado)' },
  { value: 'ENCARGADO', label: 'Encargado' },
  { value: 'CAJERO', label: 'Cajero' },
  { value: 'VENDEDOR', label: 'Vendedor' },
];

function formatAccessRole(role?: string | null): string {
  switch (role) {
    case 'CAJERO':
      return 'Cajero';
    case 'VENDEDOR':
      return 'Vendedor';
    case 'ENCARGADO':
    default:
      return 'Encargado';
  }
}

export const OrganizationDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: org, isLoading, isError } = useOrganization(id);
  const { data: allBusinesses = [] } = useBusinesses();
  const { data: allUsers = [] } = useSuperAdminUsers();

  const deleteOrgMutation = useDeleteOrganization();
  const setBusinessOrgMutation = useSetBusinessOrganization();
  const addOwnerMutation = useAddOrganizationOwner();
  const removeOwnerMutation = useRemoveOrganizationOwner();
  const grantAccessMutation = useGrantOrganizationAccess();
  const revokeAccessMutation = useRevokeOrganizationAccess();
  const activateSharedCatalogMutation = useActivateSharedCatalog();

  // Modal eliminar grupo
  const [isDeleteOrgOpen, setIsDeleteOrgOpen] = useState(false);
  const [deleteOrgError, setDeleteOrgError] = useState<string | null>(null);

  // Catálogo compartido (vista previa y activación)
  const [sharedCatalogResult, setSharedCatalogResult] =
    useState<SharedCatalogActivationResult | null>(null);
  const [isActivateConfirmOpen, setIsActivateConfirmOpen] = useState(false);

  // Modales de sucursales
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [selectedBranchToLink, setSelectedBranchToLink] = useState('');
  const [branchToUnlink, setBranchToUnlink] = useState<{ id: string; name: string } | null>(null);
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [createdCredentials, setCreatedCredentials] =
    useState<CreatedBusinessSummary | null>(null);

  // Modales de dueños
  const [isAddOwnerOpen, setIsAddOwnerOpen] = useState(false);
  const [ownerUserId, setOwnerUserId] = useState('');
  const [ownerToRemove, setOwnerToRemove] = useState<{ userId: string; name: string } | null>(null);

  // Modales de accesos
  const [isGrantAccessOpen, setIsGrantAccessOpen] = useState(false);
  const [grantUserId, setGrantUserId] = useState('');
  const [grantBusinessId, setGrantBusinessId] = useState('');
  const [grantRole, setGrantRole] = useState('');
  const [accessToRevoke, setAccessToRevoke] = useState<{
    id: string;
    userName: string;
    branchName: string;
  } | null>(null);

  const enrichedById = useMemo(() => {
    const map = new Map<string, BusinessItem>();
    allBusinesses.forEach((b) => map.set(b.id, b));
    return map;
  }, [allBusinesses]);

  const orgBusinesses = org?.businesses || [];
  const orgOwners = org?.owners || [];
  const orgAccesses = org?.accesses || [];

  const orgBusinessIds = useMemo(
    () => new Set(orgBusinesses.map((b) => b.id)),
    [orgBusinesses],
  );

  const ownerUserIds = useMemo(
    () => new Set(orgOwners.map((o) => o.userId)),
    [orgOwners],
  );

  // Negocios elegibles para vincular: SIN grupo y estrictamente del MISMO rubro
  const eligibleBusinessesToLink = useMemo(() => {
    const orgIndustryId = org?.industry?.id || null;
    const term = linkSearch.trim().toLowerCase();
    return allBusinesses.filter((b) => {
      if (b.organizationId) return false;
      if (orgBusinessIds.has(b.id)) return false;
      const bizIndustryId = b.industry?.id || null;
      if (!bizIndustryId) return false;
      if (orgIndustryId && bizIndustryId !== orgIndustryId) return false;
      if (term && !b.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [allBusinesses, org?.industry?.id, orgBusinessIds, linkSearch]);

  // Encargados activos de alguna sucursal del grupo
  const orgEncargados = useMemo(
    () =>
      allUsers.filter(
        (u) =>
          u.role === 'ENCARGADO' &&
          u.isActive &&
          Boolean(u.businessId && orgBusinessIds.has(u.businessId)),
      ),
    [allUsers, orgBusinessIds],
  );

  // Candidatos a dueño (encargados activos del grupo que aún no son dueños)
  const eligibleOwners = useMemo(
    () => orgEncargados.filter((u) => !ownerUserIds.has(u.id)),
    [orgEncargados, ownerUserIds],
  );

  // Sucursales disponibles para dar acceso al encargado elegido
  const selectedEncargado = orgEncargados.find((u) => u.id === grantUserId);
  const existingUserAccessBizIds = useMemo(
    () =>
      new Set(
        orgAccesses.filter((a) => a.userId === grantUserId).map((a) => a.businessId),
      ),
    [orgAccesses, grantUserId],
  );

  const availableBranchesForGrant = useMemo(() => {
    if (!selectedEncargado) return [];
    return orgBusinesses.filter(
      (b) =>
        b.id !== selectedEncargado.businessId &&
        !existingUserAccessBizIds.has(b.id),
    );
  }, [orgBusinesses, selectedEncargado, existingUserAccessBizIds]);

  const getBranchName = (businessId?: string | null) => {
    if (!businessId) return '—';
    return (
      orgBusinesses.find((b) => b.id === businessId)?.name ||
      enrichedById.get(businessId)?.name ||
      '—'
    );
  };

  // Handlers
  const handleLinkBranchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !selectedBranchToLink) return;
    try {
      await setBusinessOrgMutation.mutateAsync({
        businessId: selectedBranchToLink,
        organizationId: id,
      });
      setIsLinkModalOpen(false);
      setSelectedBranchToLink('');
      setLinkSearch('');
    } catch {}
  };

  const handleConfirmUnlinkBranch = async () => {
    if (!branchToUnlink) return;
    try {
      await setBusinessOrgMutation.mutateAsync({
        businessId: branchToUnlink.id,
        organizationId: null,
      });
      setBranchToUnlink(null);
    } catch {}
  };

  const handleAddOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !ownerUserId) return;
    try {
      await addOwnerMutation.mutateAsync({
        organizationId: id,
        userId: ownerUserId,
      });
      setIsAddOwnerOpen(false);
      setOwnerUserId('');
    } catch {}
  };

  const handleConfirmRemoveOwner = async () => {
    if (!id || !ownerToRemove) return;
    try {
      await removeOwnerMutation.mutateAsync({
        organizationId: id,
        userId: ownerToRemove.userId,
      });
      setOwnerToRemove(null);
    } catch {}
  };

  const handleGrantAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !grantUserId || !grantBusinessId) return;
    try {
      await grantAccessMutation.mutateAsync({
        organizationId: id,
        userId: grantUserId,
        businessId: grantBusinessId,
        role: grantRole || undefined,
      });
      setIsGrantAccessOpen(false);
      setGrantUserId('');
      setGrantBusinessId('');
      setGrantRole('');
    } catch {}
  };

  const handleConfirmRevokeAccess = async () => {
    if (!id || !accessToRevoke) return;
    try {
      await revokeAccessMutation.mutateAsync({
        organizationId: id,
        accessId: accessToRevoke.id,
      });
      setAccessToRevoke(null);
    } catch {}
  };

  const handleConfirmDeleteOrg = async () => {
    if (!id) return;
    setDeleteOrgError(null);
    try {
      await deleteOrgMutation.mutateAsync(id);
      setIsDeleteOrgOpen(false);
      navigate('/organizations', { replace: true });
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        'No se pudo eliminar el grupo. Verificá que no tenga sucursales vinculadas.';
      setDeleteOrgError(Array.isArray(msg) ? msg.join(', ') : msg);
    }
  };

  const handlePreviewSharedCatalog = async () => {
    if (!id) return;
    try {
      const res = await activateSharedCatalogMutation.mutateAsync({
        organizationId: id,
        dryRun: true,
      });
      setSharedCatalogResult(res);
    } catch {}
  };

  const handleConfirmActivateSharedCatalog = async () => {
    if (!id) return;
    try {
      const res = await activateSharedCatalogMutation.mutateAsync({
        organizationId: id,
        dryRun: false,
      });
      setSharedCatalogResult(res);
      setIsActivateConfirmOpen(false);
    } catch {}
  };

  const isSharedCatalogEnabled = Boolean(
    org?.sharedCatalogEnabled ||
      (sharedCatalogResult && !sharedCatalogResult.dryRun && sharedCatalogResult.sharedCatalogEnabled),
  );

  const copiesByBranch = useMemo(() => {
    const list = sharedCatalogResult?.toCopy || [];
    if (list.length === 0) return [];
    const counts = new Map<string, { businessId: string; businessName: string; count: number }>();
    for (const item of list) {
      const existing = counts.get(item.toBusinessId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(item.toBusinessId, {
          businessId: item.toBusinessId,
          businessName: item.toBusinessName,
          count: 1,
        });
      }
    }
    return Array.from(counts.values());
  }, [sharedCatalogResult?.toCopy]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-nx-bg">
        <TopBar title="Detalle del grupo" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center text-xs text-nx-ink-2">
          Cargando información del grupo...
        </div>
      </div>
    );
  }

  if (isError || !org) {
    return (
      <div className="min-h-screen bg-nx-bg">
        <TopBar title="Grupo no encontrado" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center space-y-3">
          <p className="text-sm font-semibold text-nx-ink">
            No pudimos cargar este grupo.
          </p>
          <button
            type="button"
            onClick={() => navigate('/organizations')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Volver a Grupos</span>
          </button>
        </div>
      </div>
    );
  }

  const affectedAccessesForUnlink = branchToUnlink
    ? orgAccesses.filter(
        (a) =>
          a.businessId === branchToUnlink.id ||
          a.user?.businessId === branchToUnlink.id,
      ).length
    : 0;

  return (
    <div className="min-h-screen bg-nx-bg pb-14">
      <TopBar
        title={org.name}
        subtitle={
          org.industry?.name
            ? `Rubro: ${org.industry.name} · ${orgBusinesses.length} ${
                orgBusinesses.length === 1 ? 'sucursal' : 'sucursales'
              }`
            : 'Sin rubro fijado todavía (se define al vincular la primera sucursal)'
        }
        actions={
          <div className="flex items-center gap-2">
            {orgBusinesses.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setDeleteOrgError(null);
                  setIsDeleteOrgOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface hover:bg-red-50 dark:hover:bg-red-950/60 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors cursor-pointer"
              >
                <Trash size={14} />
                <span>Eliminar grupo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/organizations')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Volver a Grupos</span>
            </button>
          </div>
        }
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Resumen superior */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center shrink-0">
              <Buildings size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-nx-ink-2">Rubro del grupo</p>
              <p className="text-sm font-bold text-nx-ink truncate">
                {org.industry?.name || 'Sin definir'}
              </p>
            </div>
          </div>

          <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center shrink-0">
              <Storefront size={20} />
            </div>
            <div>
              <p className="text-xs text-nx-ink-2">Sucursales vinculadas</p>
              <p className="text-sm font-bold text-nx-ink">
                {orgBusinesses.length}
              </p>
            </div>
          </div>

          <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Crown size={20} weight="fill" />
            </div>
            <div>
              <p className="text-xs text-nx-ink-2">Dueños asignados</p>
              <p className="text-sm font-bold text-nx-ink">
                {orgOwners.length}
              </p>
            </div>
          </div>
        </div>

        {/* 1. Sucursales */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-nx-ink flex items-center gap-2">
                <Storefront size={18} className="text-nx-ink-2" />
                <span>Sucursales ({orgBusinesses.length})</span>
              </h2>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                Cada sucursal mantiene su propia membresía, stock y facturación. Solo se pueden vincular negocios del mismo rubro.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setLinkSearch('');
                  setSelectedBranchToLink('');
                  setIsLinkModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Vincular sucursal existente</span>
              </button>
              <button
                type="button"
                onClick={() => setIsWizardOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Nueva sucursal</span>
              </button>
            </div>
          </div>

          {orgBusinesses.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-nx-border-strong text-center text-xs text-nx-ink-2">
              Todavía no hay sucursales en este grupo. Vinculá un negocio existente o creá una sucursal nueva.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-nx-border-strong">
              <table className="w-full text-left text-xs text-nx-ink-2 min-w-[760px]">
                <thead className="bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 border-b border-nx-border-strong">
                  <tr>
                    <th className="px-4 py-3">Sucursal</th>
                    <th className="px-4 py-3">Plan y equipos</th>
                    <th className="px-4 py-3">Cobro y vigencia</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {orgBusinesses.map((b) => {
                    const enriched = enrichedById.get(b.id);
                    const billing = b.billing;
                    const plan = b.plan;
                    const membershipPill = billing
                      ? getMembershipPillInfo(
                          billing.status,
                          billing.isTrial,
                          b.isActive,
                        )
                      : enriched
                        ? getMembershipPillInfo(
                            enriched.membership_status || enriched.membership?.status,
                            enriched.is_trial,
                            enriched.isActive,
                          )
                        : null;
                    const dueText = billing
                      ? formatDueText(billing.dueDate, billing.daysUntilDue)
                      : enriched
                        ? formatDueText(
                            enriched.due_date || enriched.membership?.endDate,
                            enriched.days_until_due ?? enriched.membership?.daysLeft,
                          )
                        : null;
                    const modalityLabel = plan?.saleModality
                      ? SALE_MODALITY_SHORT[plan.saleModality] || plan.saleModality
                      : 'Membresía mensual';
                    const activeProducts = plan?.activeProducts || [];
                    const maxDevLabel =
                      plan?.maxDevices === null
                        ? 'PC ilim.'
                        : plan?.maxDevices !== undefined
                          ? `${plan.maxDevices} PC`
                          : null;

                    return (
                      <tr key={b.id} className="hover:bg-nx-surface-2/60 transition-colors">
                        <td className="px-4 py-3">
                          <Link
                            to={`/businesses/${b.id}`}
                            className="inline-flex items-center gap-1.5 font-semibold text-nx-ink hover:text-purple-700 dark:hover:text-purple-200 transition-colors"
                          >
                            <span>{b.name}</span>
                            <ArrowSquareOut size={13} className="text-nx-ink-3" />
                          </Link>
                          {b.industry?.name && (
                            <p className="text-xs text-nx-ink-2 mt-0.5">
                              {b.industry.name}
                            </p>
                          )}
                          {activeProducts.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {activeProducts.map((p) => (
                                <span
                                  key={p}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded bg-nx-surface-2 text-nx-ink-2 text-xs font-medium"
                                >
                                  {PRODUCT_SHORT_LABEL[p] || p}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {plan ? (
                            <div className="space-y-0.5">
                              <p className="font-semibold text-nx-ink">
                                {modalityLabel}
                                {plan.paymentType === 'CREDITO'
                                  ? ' · Crédito'
                                  : plan.paymentType === 'CONTADO'
                                    ? ' · Contado'
                                    : ''}
                              </p>
                              <p className="text-xs text-nx-ink-2 font-mono">
                                {plan.totalAmount != null && plan.totalAmount > 0
                                  ? formatCurrency(
                                      plan.totalAmount,
                                      (plan.currency as 'USD' | 'NIO') || 'USD',
                                    )
                                  : plan.monthlyAmountUsd != null
                                    ? `$${Number(plan.monthlyAmountUsd).toFixed(2)}/mes`
                                    : 'Sin monto definido'}
                              </p>
                              {maxDevLabel && (
                                <p className="text-xs text-nx-ink-2">
                                  {maxDevLabel}
                                  {plan.maxWebDevices != null
                                    ? ` · ${plan.maxWebDevices} web`
                                    : ''}
                                  {plan.maxMobileDevices
                                    ? ` · ${plan.maxMobileDevices} móvil`
                                    : ''}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-nx-ink-3">Sin datos de plan</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {membershipPill ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge variant={membershipPill.variant} size="sm">
                                  {membershipPill.label}
                                </Badge>
                                {billing?.commercialOverdue && (
                                  <Badge variant="danger" size="sm">
                                    Cuota vencida
                                  </Badge>
                                )}
                                {billing?.isCommercialBlocked && (
                                  <Badge variant="danger" size="sm">
                                    Bloqueado
                                  </Badge>
                                )}
                              </div>
                              {dueText && (
                                <p className="text-xs text-nx-ink-2">{dueText}</p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-nx-ink-3">Sin datos</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={b.isActive ? 'success' : 'neutral'}
                            dot
                            size="sm"
                          >
                            {b.isActive ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setBranchToUnlink({ id: b.id, name: b.name })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                          >
                            <Trash size={14} />
                            <span>Quitar</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 2. Catálogo compartido */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-sm font-bold text-nx-ink flex items-center gap-2">
                  <Stack size={18} className="text-nx-ink-2" />
                  <span>Catálogo compartido</span>
                </h2>
                <Badge
                  variant={isSharedCatalogEnabled ? 'success' : 'neutral'}
                  dot
                  size="sm"
                >
                  {isSharedCatalogEnabled ? 'Activo' : 'Inactivo'}
                </Badge>
              </div>
              <p className="text-xs text-nx-ink-2">
                {isSharedCatalogEnabled
                  ? 'Las sucursales del grupo comparten nombres, categorías, códigos y formas de venta. Cada sucursal mantiene su propia existencia, costo y precios propios si los marca.'
                  : 'Vinculá los productos entre las sucursales del grupo para administrar un catálogo unificado sin alterar existencias, costos ni precios actuales.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={handlePreviewSharedCatalog}
                disabled={
                  activateSharedCatalogMutation.isPending ||
                  orgBusinesses.length === 0
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
              >
                {activateSharedCatalogMutation.isPending &&
                activateSharedCatalogMutation.variables?.dryRun ? (
                  <CircleNotch size={14} className="animate-spin" />
                ) : (
                  <Eye size={14} />
                )}
                <span>
                  {isSharedCatalogEnabled
                    ? 'Revisar estado actual'
                    : 'Revisar antes de activar'}
                </span>
              </button>

              {!isSharedCatalogEnabled && (
                <button
                  type="button"
                  onClick={() => setIsActivateConfirmOpen(true)}
                  disabled={
                    activateSharedCatalogMutation.isPending ||
                    orgBusinesses.length === 0
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle size={14} weight="bold" />
                  <span>Activar catálogo compartido</span>
                </button>
              )}
            </div>
          </div>

          {sharedCatalogResult && (
            <div className="space-y-4 pt-3 border-t border-nx-border">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-semibold text-nx-ink">
                  {sharedCatalogResult.dryRun
                    ? 'Vista previa (no se aplicó ningún cambio)'
                    : 'Resumen de activación del catálogo compartido'}
                </p>
                <span className="text-xs text-nx-ink-2">
                  {sharedCatalogResult.summary.matchedCategories}{' '}
                  {sharedCatalogResult.summary.matchedCategories === 1
                    ? 'categoría vinculada'
                    : 'categorías vinculadas'}{' '}
                  ·{' '}
                  {sharedCatalogResult.dryRun
                    ? `${sharedCatalogResult.summary.categoriesToCopy} por copiar`
                    : `${sharedCatalogResult.summary.categoriesCopied} copiadas`}
                </span>
              </div>

              {/* Métricas principales */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/70">
                  <p className="text-xs text-nx-ink-2">
                    {sharedCatalogResult.dryRun
                      ? 'Productos que se vinculan'
                      : 'Productos vinculados'}
                  </p>
                  <p className="text-base font-bold text-nx-ink mt-0.5 font-mono">
                    {sharedCatalogResult.summary.matchedProducts}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/70">
                  <p className="text-xs text-nx-ink-2">
                    {sharedCatalogResult.dryRun
                      ? 'Productos que se copian'
                      : 'Productos copiados'}
                  </p>
                  <p className="text-base font-bold text-nx-ink mt-0.5 font-mono">
                    {sharedCatalogResult.dryRun
                      ? sharedCatalogResult.summary.productsToCopy
                      : sharedCatalogResult.summary.productsCopied}
                  </p>
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    sharedCatalogResult.summary.conflictsCount > 0
                      ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/40'
                      : 'border-nx-border-strong bg-nx-surface-2/70'
                  }`}
                >
                  <p className="text-xs text-nx-ink-2">
                    {sharedCatalogResult.dryRun
                      ? 'Conflictos detectados'
                      : 'Conflictos pendientes'}
                  </p>
                  <p
                    className={`text-base font-bold mt-0.5 font-mono ${
                      sharedCatalogResult.summary.conflictsCount > 0
                        ? 'text-amber-800 dark:text-amber-200'
                        : 'text-nx-ink'
                    }`}
                  >
                    {sharedCatalogResult.summary.conflictsCount}
                  </p>
                </div>
              </div>

              {/* Copias por sucursal (en vista previa) */}
              {sharedCatalogResult.dryRun && copiesByBranch.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-nx-ink">
                    Productos a copiar por sucursal (con existencia 0)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {copiesByBranch.map((entry) => (
                      <div
                        key={entry.businessId}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs"
                      >
                        <span className="font-medium text-nx-ink truncate">
                          {entry.businessName}
                        </span>
                        <span className="font-mono font-semibold text-nx-ink shrink-0">
                          +{entry.count}{' '}
                          {entry.count === 1 ? 'producto' : 'productos'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Lista de conflictos */}
              {sharedCatalogResult.conflicts.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <WarningCircle size={15} weight="fill" className="text-amber-600 dark:text-amber-300" />
                    <span>
                      {sharedCatalogResult.dryRun
                        ? 'Conflictos encontrados (no se vincularán automáticamente)'
                        : 'Conflictos pendientes de revisión manual'}
                    </span>
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-amber-200 dark:border-amber-800/60">
                    <table className="w-full text-left text-xs text-nx-ink-2 min-w-[600px]">
                      <thead className="bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800/60">
                        <tr>
                          <th className="px-3.5 py-2.5">Producto</th>
                          <th className="px-3.5 py-2.5">Código</th>
                          <th className="px-3.5 py-2.5">Sucursal</th>
                          <th className="px-3.5 py-2.5">Motivo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100 dark:divide-amber-900/50 bg-nx-surface">
                        {sharedCatalogResult.conflicts.flatMap((conflict, cIdx) => {
                          const prods =
                            conflict.products && conflict.products.length > 0
                              ? conflict.products
                              : [
                                  {
                                    businessId: `c-${cIdx}`,
                                    businessName: '—',
                                    productId: `p-${cIdx}`,
                                    name: '—',
                                    barcode: conflict.matchKey || null,
                                    sku: null,
                                    price: 0,
                                  },
                                ];
                          return prods.map((prod, pIdx) => (
                            <tr
                              key={`${cIdx}-${prod.productId}-${pIdx}`}
                              className="hover:bg-amber-50/40 dark:hover:bg-amber-950/60"
                            >
                              <td className="px-3.5 py-2.5 font-semibold text-nx-ink">
                                {prod.name}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-nx-ink-2">
                                {prod.barcode ||
                                  prod.sku ||
                                  conflict.matchKey ||
                                  'Sin código'}
                              </td>
                              <td className="px-3.5 py-2.5 text-nx-ink">
                                {prod.businessName}
                              </td>
                              <td className="px-3.5 py-2.5 text-amber-900 dark:text-amber-200">
                                {conflict.reason}
                              </td>
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle size={15} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {sharedCatalogResult.dryRun
                      ? 'No se detectaron conflictos. Todo está listo para activar el catálogo compartido.'
                      : 'Activación completada sin conflictos pendientes.'}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. Dueños */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-nx-ink flex items-center gap-2">
                <Crown size={18} className="text-amber-500" weight="fill" />
                <span>Dueños ({orgOwners.length})</span>
              </h2>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                Los dueños tienen acceso completo a todas las sucursales del grupo en NEXOL POS.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setOwnerUserId('');
                setIsAddOwnerOpen(true);
              }}
              disabled={orgBusinesses.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} weight="bold" />
              <span>Agregar dueño</span>
            </button>
          </div>

          {orgOwners.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-nx-border-strong text-center text-xs text-nx-ink-2">
              No hay dueños asignados todavía. Elegí un encargado de alguna sucursal del grupo para nombrarlo dueño.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-nx-border-strong">
              <table className="w-full text-left text-xs text-nx-ink-2 min-w-[520px]">
                <thead className="bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 border-b border-nx-border-strong">
                  <tr>
                    <th className="px-4 py-3">Dueño</th>
                    <th className="px-4 py-3">Correo</th>
                    <th className="px-4 py-3">Sucursal principal</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {orgOwners.map((owner) => (
                    <tr
                      key={owner.id}
                      className="hover:bg-nx-surface-2/60 transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-nx-ink">
                        {owner.user?.name || owner.userId}
                      </td>
                      <td className="px-4 py-3 text-nx-ink-2">
                        {owner.user?.email || '—'}
                      </td>
                      <td className="px-4 py-3 text-nx-ink-2">
                        {getBranchName(owner.user?.businessId)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setOwnerToRemove({
                              userId: owner.userId,
                              name: owner.user?.name || 'este dueño',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                        >
                          <Trash size={14} />
                          <span>Quitar</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 3. Accesos de encargados */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-nx-ink flex items-center gap-2">
                <UserCheck size={18} className="text-nx-ink-2" />
                <span>Accesos de encargados ({orgAccesses.length})</span>
              </h2>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                Autorizá a encargados de una sucursal para ingresar a otra sucursal del grupo con un rol puntual.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setGrantUserId('');
                setGrantBusinessId('');
                setGrantRole('');
                setIsGrantAccessOpen(true);
              }}
              disabled={orgBusinesses.length < 2}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} weight="bold" />
              <span>Agregar acceso</span>
            </button>
          </div>

          {orgAccesses.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-nx-border-strong text-center text-xs text-nx-ink-2">
              No hay accesos adicionales configurados. Cada encargado solo ve su sucursal principal salvo que sea dueño.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-nx-border-strong">
              <table className="w-full text-left text-xs text-nx-ink-2 min-w-[560px]">
                <thead className="bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 border-b border-nx-border-strong">
                  <tr>
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Sucursal</th>
                    <th className="px-4 py-3">Rol en esa sucursal</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {orgAccesses.map((acc) => (
                    <tr
                      key={acc.id}
                      className="hover:bg-nx-surface-2/60 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-nx-ink">
                          {acc.user?.name || acc.userId}
                        </p>
                        <p className="text-xs text-nx-ink-2">
                          {acc.user?.email || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-nx-ink">
                        {acc.business?.name || getBranchName(acc.businessId)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink border border-nx-border">
                          {formatAccessRole(acc.role)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setAccessToRevoke({
                              id: acc.id,
                              userName: acc.user?.name || 'este usuario',
                              branchName:
                                acc.business?.name ||
                                getBranchName(acc.businessId),
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                        >
                          <Trash size={14} />
                          <span>Quitar</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Modal: Vincular sucursal existente */}
      <Modal
        isOpen={isLinkModalOpen}
        onClose={() => !setBusinessOrgMutation.isPending && setIsLinkModalOpen(false)}
        title="Vincular sucursal existente"
        subtitle={
          org.industry?.name
            ? `Solo se muestran negocios sin grupo del rubro ${org.industry.name}`
            : 'Solo se muestran negocios sin grupo y con rubro definido'
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleLinkBranchSubmit} className="space-y-4 text-xs">
          <div className="relative">
            <MagnifyingGlass
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="Buscar negocio por nombre..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
            />
          </div>

          {eligibleBusinessesToLink.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              {org.industry?.name
                ? `No hay negocios sin grupo disponibles del rubro ${org.industry.name}.`
                : 'No hay negocios sin grupo disponibles para vincular.'}
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-nx-border rounded-xl border border-nx-border-strong">
              {eligibleBusinessesToLink.map((b) => {
                const isSelected = selectedBranchToLink === b.id;
                return (
                  <label
                    key={b.id}
                    className={`flex items-center justify-between gap-3 p-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-nx-surface-2' : 'hover:bg-nx-surface-2/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="branchToLink"
                        value={b.id}
                        checked={isSelected}
                        onChange={() => setSelectedBranchToLink(b.id)}
                        className="text-nx-ink focus:ring-nx-ink"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-nx-ink truncate">
                          {b.name}
                        </p>
                        <p className="text-xs text-nx-ink-2">
                          {b.industry?.name || 'Sin rubro'}
                        </p>
                      </div>
                    </div>
                    <Badge variant={b.isActive ? 'success' : 'neutral'} size="sm">
                      {b.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsLinkModalOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!selectedBranchToLink || setBusinessOrgMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {setBusinessOrgMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Vincular sucursal</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirmar quitar sucursal */}
      <Modal
        isOpen={Boolean(branchToUnlink)}
        onClose={() => !setBusinessOrgMutation.isPending && setBranchToUnlink(null)}
        title="Quitar sucursal del grupo"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <WarningCircle size={20} weight="fill" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs text-nx-ink-2">
                ¿Querés quitar <strong className="text-nx-ink">{branchToUnlink?.name}</strong> del grupo{' '}
                <strong className="text-nx-ink">{org.name}</strong>? El negocio seguirá operando de forma independiente.
              </p>
              {affectedAccessesForUnlink > 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg p-2">
                  Se revocarán {affectedAccessesForUnlink}{' '}
                  {affectedAccessesForUnlink === 1
                    ? 'acceso adicional asociado'
                    : 'accesos adicionales asociados'}{' '}
                  a esta sucursal.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setBranchToUnlink(null)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmUnlinkBranch}
              disabled={setBusinessOrgMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {setBusinessOrgMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Quitar sucursal</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Agregar dueño */}
      <Modal
        isOpen={isAddOwnerOpen}
        onClose={() => !addOwnerMutation.isPending && setIsAddOwnerOpen(false)}
        title="Agregar dueño del grupo"
        subtitle="Elegí un encargado activo de alguna sucursal del grupo"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddOwnerSubmit} className="space-y-4 text-xs">
          {eligibleOwners.length === 0 ? (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              No hay encargados activos disponibles para agregar como dueños en este grupo.
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                Usuario encargado *
              </label>
              <select
                value={ownerUserId}
                onChange={(e) => setOwnerUserId(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
              >
                <option value="">Seleccioná un encargado...</option>
                {eligibleOwners.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email}) · {getBranchName(u.businessId)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsAddOwnerOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!ownerUserId || addOwnerMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {addOwnerMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Asignar dueño</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirmar quitar dueño */}
      <Modal
        isOpen={Boolean(ownerToRemove)}
        onClose={() => !removeOwnerMutation.isPending && setOwnerToRemove(null)}
        title="Quitar dueño del grupo"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <WarningCircle size={20} weight="fill" />
            </div>
            <p className="text-xs text-nx-ink-2">
              ¿Querés quitar a <strong className="text-nx-ink">{ownerToRemove?.name}</strong> como dueño de{' '}
              <strong className="text-nx-ink">{org.name}</strong>? Seguirá teniendo acceso solo a su sucursal principal o a las que tenga asignadas.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setOwnerToRemove(null)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmRemoveOwner}
              disabled={removeOwnerMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {removeOwnerMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Quitar dueño</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Agregar acceso de encargado */}
      <Modal
        isOpen={isGrantAccessOpen}
        onClose={() => !grantAccessMutation.isPending && setIsGrantAccessOpen(false)}
        title="Agregar acceso de encargado"
        subtitle="Elegí el usuario, la sucursal y el rol que tendrá en ella"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleGrantAccessSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
              Encargado del grupo *
            </label>
            {orgEncargados.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
                No hay encargados activos en las sucursales de este grupo.
              </div>
            ) : (
              <select
                value={grantUserId}
                onChange={(e) => {
                  setGrantUserId(e.target.value);
                  setGrantBusinessId('');
                }}
                required
                className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
              >
                <option value="">Seleccioná un encargado...</option>
                {orgEncargados.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email}) · Principal: {getBranchName(u.businessId)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedEncargado && (
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                Sucursal a autorizar *
              </label>
              {availableBranchesForGrant.length === 0 ? (
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2">
                  Este encargado ya tiene acceso a todas las demás sucursales del grupo.
                </div>
              ) : (
                <select
                  value={grantBusinessId}
                  onChange={(e) => setGrantBusinessId(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
                >
                  <option value="">Seleccioná una sucursal...</option>
                  {availableBranchesForGrant.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {selectedEncargado && availableBranchesForGrant.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                Rol en esa sucursal (opcional)
              </label>
              <select
                value={grantRole}
                onChange={(e) => setGrantRole(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsGrantAccessOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                !grantUserId ||
                !grantBusinessId ||
                grantAccessMutation.isPending
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {grantAccessMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Agregar acceso</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirmar quitar acceso */}
      <Modal
        isOpen={Boolean(accessToRevoke)}
        onClose={() => !revokeAccessMutation.isPending && setAccessToRevoke(null)}
        title="Quitar acceso a sucursal"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <WarningCircle size={20} weight="fill" />
            </div>
            <p className="text-xs text-nx-ink-2">
              ¿Querés quitar el acceso de <strong className="text-nx-ink">{accessToRevoke?.userName}</strong> a{' '}
              <strong className="text-nx-ink">{accessToRevoke?.branchName}</strong>? Ya no podrá cambiar a esa sucursal.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setAccessToRevoke(null)}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmRevokeAccess}
              disabled={revokeAccessMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {revokeAccessMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Quitar acceso</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Confirmar activar catálogo compartido */}
      <Modal
        isOpen={isActivateConfirmOpen}
        onClose={() =>
          !activateSharedCatalogMutation.isPending &&
          setIsActivateConfirmOpen(false)
        }
        title="Activar catálogo compartido"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-nx-surface-2 text-nx-ink flex items-center justify-center shrink-0">
              <Stack size={20} />
            </div>
            <p className="text-xs text-nx-ink-2 leading-relaxed">
              Los productos se van a vincular entre sucursales. Ningún precio, costo ni existencia actual cambia. Los productos que solo existen en una sucursal se copian a las demás con existencia 0.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsActivateConfirmOpen(false)}
              disabled={activateSharedCatalogMutation.isPending}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmActivateSharedCatalog}
              disabled={activateSharedCatalogMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {activateSharedCatalogMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Activar catálogo compartido</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Confirmar eliminar grupo */}
      <Modal
        isOpen={isDeleteOrgOpen}
        onClose={() => !deleteOrgMutation.isPending && setIsDeleteOrgOpen(false)}
        title="Eliminar grupo"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <WarningCircle size={20} weight="fill" />
            </div>
            <p className="text-xs text-nx-ink-2">
              ¿Querés eliminar el grupo <strong className="text-nx-ink">{org.name}</strong>? Esta acción no se puede deshacer.
            </p>
          </div>

          {deleteOrgError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-400">
              {deleteOrgError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsDeleteOrgOpen(false)}
              disabled={deleteOrgMutation.isPending}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteOrg}
              disabled={deleteOrgMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {deleteOrgMutation.isPending && (
                <CircleNotch size={14} className="animate-spin" />
              )}
              <span>Eliminar grupo</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Asistente: Nueva sucursal pre-vinculada a este grupo */}
      <CreateBusinessWizardModal
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
        initialOrganizationId={org.id}
        onSuccess={(summary) => {
          setIsWizardOpen(false);
          if (
            summary.email ||
            summary.organization ||
            (summary.warnings && summary.warnings.length > 0)
          ) {
            setCreatedCredentials(summary);
          }
        }}
      />

      {createdCredentials && (
        <BusinessCredentialsModal
          isOpen={true}
          onClose={() => setCreatedCredentials(null)}
          businessName={createdCredentials.businessName}
          email={createdCredentials.email}
          password={createdCredentials.password}
          organization={createdCredentials.organization}
          catalogSync={createdCredentials.catalogSync}
          warnings={createdCredentials.warnings}
          onAddAnotherBranch={() => {
            setCreatedCredentials(null);
            setIsWizardOpen(true);
          }}
        />
      )}
    </div>
  );
};
