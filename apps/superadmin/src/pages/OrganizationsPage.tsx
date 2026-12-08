import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Buildings,
  Plus,
  MagnifyingGlass,
  ArrowRight,
  Storefront,
  Crown,
  CircleNotch,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { Modal } from '../components/ui/Modal';
import {
  useOrganizations,
  useCreateOrganization,
  useSetBusinessOrganization,
} from '../hooks/useOrganizations';
import { useIndustries } from '../hooks/useIndustries';
import { useBusinesses } from '../hooks/useBusinesses';

export const OrganizationsPage = () => {
  const navigate = useNavigate();
  const { data: organizations = [], isLoading } = useOrganizations();
  const { data: industries = [] } = useIndustries();
  const { data: allBusinesses = [] } = useBusinesses();
  const createOrgMutation = useCreateOrganization();
  const setBusinessOrgMutation = useSetBusinessOrganization();

  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedIndustryId, setSelectedIndustryId] = useState('');
  const [firstBranchId, setFirstBranchId] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const activeIndustries = useMemo(
    () => industries.filter((i) => i.isActive),
    [industries],
  );

  // Negocios disponibles sin grupo (filtrados por el rubro seleccionado en el modal)
  const availableFirstBranches = useMemo(() => {
    return allBusinesses.filter((b) => {
      if (b.organizationId) return false;
      const bizIndustryId = b.industry?.id || null;
      if (!bizIndustryId) return false;
      if (selectedIndustryId) return bizIndustryId === selectedIndustryId;
      return true;
    });
  }, [allBusinesses, selectedIndustryId]);

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter((org) => {
      const ownerNames = (org.owners || [])
        .map((o) => o.name || '')
        .join(' ')
        .toLowerCase();
      return (
        org.name.toLowerCase().includes(q) ||
        (org.industry?.name || '').toLowerCase().includes(q) ||
        ownerNames.includes(q)
      );
    });
  }, [organizations, search]);

  const openCreateModal = () => {
    setNewName('');
    setSelectedIndustryId('');
    setFirstBranchId('');
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError('Ingresá el nombre del grupo.');
      return;
    }
    setCreateError(null);
    try {
      const created = await createOrgMutation.mutateAsync(trimmed);
      if (firstBranchId && created?.id) {
        await setBusinessOrgMutation.mutateAsync({
          businessId: firstBranchId,
          organizationId: created.id,
        });
      }
      setIsCreateOpen(false);
      if (created?.id) {
        navigate(`/organizations/${created.id}`);
      }
    } catch (err: any) {
      setCreateError(
        err?.response?.data?.message || 'No se pudo crear el grupo.',
      );
    }
  };

  const isSaving = createOrgMutation.isPending || setBusinessOrgMutation.isPending;

  return (
    <div className="min-h-screen bg-nx-bg pb-12">
      <TopBar
        title="Grupos"
        subtitle="Administrá cadenas y negocios con múltiples sucursales del mismo rubro"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span>Crear grupo vacío</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/businesses')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Ir a Negocios</span>
              <ArrowRight size={14} />
            </button>
          </div>
        }
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        <div className="p-3.5 rounded-xl bg-nx-surface border border-nx-border text-xs text-nx-ink-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            Los grupos normalmente se crean desde <strong className="text-nx-ink">Crear nuevo negocio</strong> (eligiendo «Varias, esta es la primera») o con <strong className="text-nx-ink">Agregar sucursal</strong> en el detalle de un negocio existente.
          </span>
        </div>

        {/* Buscador y resumen */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, rubro o dueño..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink"
            />
          </div>
          <p className="text-xs text-nx-ink-2">
            {filteredOrgs.length}{' '}
            {filteredOrgs.length === 1 ? 'grupo registrado' : 'grupos registrados'}
          </p>
        </div>

        {/* Estado de carga o vacío */}
        {isLoading ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border p-10 text-center text-xs text-nx-ink-3">
            Cargando grupos...
          </div>
        ) : filteredOrgs.length === 0 ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center mx-auto">
              <Buildings size={22} />
            </div>
            <div>
              <p className="text-sm font-semibold text-nx-ink">
                {search.trim()
                  ? 'No hay grupos que coincidan con tu búsqueda'
                  : 'Todavía no hay grupos creados'}
              </p>
              <p className="text-xs text-nx-ink-2 mt-1">
                {search.trim()
                  ? 'Probá con otro nombre o rubro.'
                  : 'Los grupos se crean desde «Crear nuevo negocio» (al elegir «Varias, esta es la primera») o con «Agregar sucursal» desde un negocio existente.'}
              </p>
            </div>
            {!search.trim() && (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => navigate('/businesses')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Ir a Negocios</span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Crear grupo vacío</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Vista tabla desktop */}
            <div className="hidden md:block bg-nx-surface rounded-2xl border border-nx-border overflow-hidden">
              <table className="w-full text-left text-xs text-nx-ink-2">
                <thead className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2">
                  <tr>
                    <th className="px-5 py-3.5">Nombre del grupo</th>
                    <th className="px-5 py-3.5">Rubro</th>
                    <th className="px-5 py-3.5">Sucursales</th>
                    <th className="px-5 py-3.5">Dueños</th>
                    <th className="px-5 py-3.5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {filteredOrgs.map((org) => {
                    const owners = org.owners || [];
                    const branchCount = org.businessCount ?? 0;
                    const ownerNamesPreview = owners
                      .slice(0, 2)
                      .map((o) => o.name || o.email || 'Dueño')
                      .join(', ');

                    return (
                      <tr
                        key={org.id}
                        onClick={() => navigate(`/organizations/${org.id}`)}
                        className="hover:bg-nx-surface-2/80 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center shrink-0">
                              <Buildings size={18} />
                            </div>
                            <span className="text-sm font-semibold text-nx-ink">
                              {org.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {org.industry?.name ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink border border-nx-border">
                              {org.industry.name}
                            </span>
                          ) : (
                            <span className="text-xs text-nx-ink-3">
                              Sin sucursales todavía
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-nx-ink">
                            <Storefront size={14} className="text-nx-ink-3" />
                            <span>
                              {branchCount}{' '}
                              {branchCount === 1 ? 'sucursal' : 'sucursales'}
                            </span>
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          {owners.length === 0 ? (
                            <span className="text-xs text-nx-ink-3">
                              Sin dueños asignados
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <Crown
                                size={14}
                                className="text-amber-500 shrink-0"
                                weight="fill"
                              />
                              <span className="text-xs font-medium text-nx-ink">
                                {owners.length}
                              </span>
                              <span className="text-xs text-nx-ink-2 truncate max-w-[200px]">
                                · {ownerNamesPreview}
                                {owners.length > 2
                                  ? ` +${owners.length - 2}`
                                  : ''}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/organizations/${org.id}`);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer"
                          >
                            <span>Ver detalle</span>
                            <ArrowRight size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista tarjetas móvil */}
            <div className="md:hidden space-y-3">
              {filteredOrgs.map((org) => {
                const owners = org.owners || [];
                const branchCount = org.businessCount ?? 0;

                return (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => navigate(`/organizations/${org.id}`)}
                    className="w-full text-left bg-nx-surface rounded-2xl border border-nx-border p-4 space-y-3 hover:border-nx-border-strong transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center shrink-0">
                          <Buildings size={18} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-nx-ink truncate">
                            {org.name}
                          </p>
                          <p className="text-xs text-nx-ink-2">
                            {org.industry?.name || 'Rubro sin definir'}
                          </p>
                        </div>
                      </div>
                      <ArrowRight size={16} className="text-nx-ink-3 shrink-0 mt-1" />
                    </div>
                    <div className="flex items-center gap-4 pt-2 border-t border-nx-border text-xs text-nx-ink-2">
                      <span className="inline-flex items-center gap-1">
                        <Storefront size={14} className="text-nx-ink-3" />
                        {branchCount} {branchCount === 1 ? 'sucursal' : 'sucursales'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Crown size={14} className="text-amber-500" weight="fill" />
                        {owners.length} {owners.length === 1 ? 'dueño' : 'dueños'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Modal: Crear grupo vacío (opción secundaria) */}
      <Modal
        isOpen={isCreateOpen}
        onClose={() => !isSaving && setIsCreateOpen(false)}
        title="Crear grupo vacío"
        subtitle="Normalmente los grupos se crean desde «Crear nuevo negocio» o «Agregar sucursal»"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          {createError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400 text-xs">
              {createError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
              Nombre del grupo *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (createError) setCreateError(null);
              }}
              placeholder="Ej. Ferretería El Sol"
              className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
              Rubro del grupo
            </label>
            <select
              value={selectedIndustryId}
              onChange={(e) => {
                setSelectedIndustryId(e.target.value);
                setFirstBranchId('');
              }}
              className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
            >
              <option value="">Definir al vincular la primera sucursal</option>
              {activeIndustries.map((ind) => (
                <option key={ind.id} value={ind.id}>
                  {ind.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-nx-ink-2 mt-1">
              El rubro del grupo queda fijado por la primera sucursal vinculada. Solo se podrán sumar negocios de ese mismo rubro.
            </p>
          </div>

          {selectedIndustryId && (
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                Primera sucursal (opcional)
              </label>
              {availableFirstBranches.length === 0 ? (
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2">
                  No hay negocios disponibles sin grupo en ese rubro. Podés crear el grupo y sumar sucursales después.
                </div>
              ) : (
                <select
                  value={firstBranchId}
                  onChange={(e) => setFirstBranchId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink cursor-pointer"
                >
                  <option value="">Vincular sucursales después...</option>
                  {availableFirstBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              disabled={isSaving}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving || !newName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isSaving && <CircleNotch size={14} className="animate-spin" />}
              <span>Crear grupo</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
