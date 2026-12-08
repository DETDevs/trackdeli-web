import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Plus,
  MagnifyingGlass,
  Key,
  Lock,
  LockOpen,
  ArrowClockwise,
  ShieldCheck,
  Storefront,
  UserCheck,
  Motorcycle,
  Tag,
  Circle,
  Phone,
  EnvelopeSimple,
  CaretLeft,
  CaretRight,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { useSuperAdminUsers } from '../hooks/useSuperAdminUsers';
import { useBusinesses } from '../hooks/useBusinesses';
import { type AdminUser } from 'api-client';
import { formatDateTime } from '../utils/format';
import { CreateSuperAdminUserModal } from '../components/modals/users/CreateSuperAdminUserModal';
import { UserPasswordModal } from '../components/modals/users/UserPasswordModal';
import { ChangeUserPasswordModal } from '../components/modals/users/ChangeUserPasswordModal';
import { DeactivateUserModal } from '../components/modals/users/DeactivateUserModal';

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'U';

const getPageNumbers = (current: number, total: number): (number | string)[] => {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 3) {
    return [1, 2, 3, 4, '...', total];
  }
  if (current >= total - 2) {
    return [1, '...', total - 3, total - 2, total - 1, total];
  }
  return [1, '...', current - 1, current, current + 1, '...', total];
};

export const UsersPage = () => {
  const { data: users = [], isLoading, isError, refetch } = useSuperAdminUsers();
  const { data: businesses = [] } = useBusinesses();

  const businessMap = useMemo(() => {
    const map = new Map<string, string>();
    businesses.forEach((b) => map.set(b.id, b.name));
    return map;
  }, [businesses]);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [businessFilter, setBusinessFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createdUser, setCreatedUser] = useState<AdminUser | null>(null);
  const [createdUserPassword, setCreatedUserPassword] = useState<string | null>(null);
  const [passwordTargetUser, setPasswordTargetUser] = useState<AdminUser | null>(null);
  const [deactivateTargetUser, setDeactivateTargetUser] = useState<AdminUser | null>(null);

  const isTargetOnlyActiveEncargado = useMemo(() => {
    if (!deactivateTargetUser || deactivateTargetUser.role !== 'ENCARGADO' || !deactivateTargetUser.isActive) {
      return false;
    }
    if (!deactivateTargetUser.businessId) return false;

    const activeEncargadosOfBiz = users.filter(
      (u) =>
        u.businessId === deactivateTargetUser.businessId &&
        u.role === 'ENCARGADO' &&
        u.isActive
    );
    return activeEncargadosOfBiz.length === 1 && activeEncargadosOfBiz[0].id === deactivateTargetUser.id;
  }, [deactivateTargetUser, users]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = search.toLowerCase();
      const matchesSearch =
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.phone && u.phone.includes(q));

      const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
      const matchesBusiness =
        businessFilter === 'ALL' ||
        (businessFilter === 'NONE' && !u.businessId) ||
        u.businessId === businessFilter;

      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && u.isActive) ||
        (statusFilter === 'INACTIVE' && !u.isActive);

      return matchesSearch && matchesRole && matchesBusiness && matchesStatus;
    });
  }, [users, search, roleFilter, businessFilter, statusFilter]);

  const totalPages = Math.ceil(filteredUsers.length / pageSize) || 1;
  const validCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIndex = (validCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredUsers.length);

  const paginatedUsers = useMemo(() => {
    return filteredUsers.slice(startIndex, startIndex + pageSize);
  }, [filteredUsers, startIndex, pageSize]);

  const renderRoleBadge = (role: string) => {
    switch (role) {
      case 'SUPERADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200/70 dark:border-purple-800/60">
            <ShieldCheck size={13} weight="fill" className="text-purple-600 dark:text-purple-300" />
            SuperAdmin
          </span>
        );
      case 'ENCARGADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-400 border border-green-200/60 dark:border-emerald-800/60">
            <Storefront size={13} className="text-green-600 dark:text-emerald-400" />
            Encargado
          </span>
        );
      case 'CAJERO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/60">
            <UserCheck size={13} className="text-blue-600 dark:text-blue-400" />
            Cajero
          </span>
        );
      case 'VENDEDOR':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/60">
            <Tag size={13} className="text-amber-700 dark:text-amber-300" />
            Vendedor de mostrador
          </span>
        );
      case 'PREVENTISTA':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200/60 dark:border-purple-800/60">
            <Tag size={13} className="text-purple-700 dark:text-purple-300" />
            Preventista
          </span>
        );
      case 'REPARTIDOR':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/60">
            <Motorcycle size={13} className="text-amber-600 dark:text-amber-300" />
            Repartidor
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2">
            {role}
          </span>
        );
    }
  };

  return (
    <div>
      <TopBar
        title="Usuarios"
        subtitle="Gestión global de usuarios de la plataforma"
        actions={
          <button
            id="btn-new-user"
            onClick={() => setIsCreateModalOpen(true)}
            className="h-9 px-4 rounded-xl text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} weight="bold" />
            <span>Nuevo Usuario</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
        {isError && (
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl p-4 text-sm text-red-700 dark:text-red-400 flex flex-wrap items-center justify-between gap-2">
            <span>No se pudo cargar la lista de usuarios.</span>
            <button
              onClick={() => refetch()}
              className="inline-flex items-center gap-1 px-3 py-1 bg-red-100 dark:bg-red-950/60 hover:bg-red-200 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              <ArrowClockwise size={13} />
              <span>Reintentar</span>
            </button>
          </div>
        )}

        <div className="bg-nx-surface p-4 rounded-xl border border-nx-border shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <MagnifyingGlass
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
              />
              <input
                type="text"
                placeholder="Buscar por nombre, correo electrónico o teléfono..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 text-xs border border-nx-border-strong rounded-lg focus:outline-none focus:border-nx-ink transition-colors"
              />
            </div>

            <div className="shrink-0 w-full md:w-64">
              <select
                value={businessFilter}
                onChange={(e) => {
                  setBusinessFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full border border-nx-border-strong rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-nx-ink transition-colors bg-nx-surface cursor-pointer"
              >
                <option value="ALL">Todos los negocios</option>
                <option value="NONE">Plataforma (Sin negocio)</option>
                {businesses.map((biz) => (
                  <option key={biz.id} value={biz.id}>
                    {biz.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pt-2 border-t border-nx-border text-xs">
            <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
              {[
                { id: 'ALL', label: 'Todos los roles' },
                { id: 'SUPERADMIN', label: 'SuperAdmin' },
                { id: 'ENCARGADO', label: 'Encargados' },
                { id: 'CAJERO', label: 'Cajeros' },
                { id: 'VENDEDOR', label: 'Vendedores' },
                { id: 'PREVENTISTA', label: 'Preventistas' },
                { id: 'REPARTIDOR', label: 'Repartidores' },
              ].map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    setRoleFilter(r.id);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap font-medium shrink-0 ${
                    roleFilter === r.id
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                      : 'bg-nx-surface-2 hover:bg-nx-surface-2 text-nx-ink-2'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-nx-surface-2 p-0.5 rounded-lg border border-nx-border overflow-x-auto max-w-full self-start lg:self-auto">
              <button
                onClick={() => {
                  setStatusFilter('ALL');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium whitespace-nowrap shrink-0 ${
                  statusFilter === 'ALL'
                    ? 'bg-nx-surface text-nx-ink shadow-xs'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                Todos ({users.length})
              </button>
              <button
                onClick={() => {
                  setStatusFilter('ACTIVE');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium whitespace-nowrap shrink-0 ${
                  statusFilter === 'ACTIVE'
                    ? 'bg-nx-surface text-green-700 dark:text-emerald-400 shadow-xs'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                Activos ({users.filter((u) => u.isActive).length})
              </button>
              <button
                onClick={() => {
                  setStatusFilter('INACTIVE');
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium whitespace-nowrap shrink-0 ${
                  statusFilter === 'INACTIVE'
                    ? 'bg-nx-surface text-nx-ink shadow-xs'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                Inactivos ({users.filter((u) => !u.isActive).length})
              </button>
            </div>
          </div>
        </div>

        {isLoading && (
          <div className="bg-nx-surface rounded-xl border border-nx-border p-6 shadow-xs space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-nx-surface-2" />
                  <div className="space-y-1.5">
                    <div className="h-4 bg-nx-surface-2 rounded w-32" />
                    <div className="h-3 bg-nx-surface-2 rounded w-48" />
                  </div>
                </div>
                <div className="h-7 bg-nx-surface-2 rounded w-24" />
              </div>
            ))}
          </div>
        )}

        {!isLoading && !isError && filteredUsers.length === 0 && (
          <div className="bg-nx-surface rounded-xl border border-nx-border p-12 text-center shadow-xs space-y-3">
            <div className="w-12 h-12 rounded-xl bg-nx-surface-2 text-nx-ink-2 mx-auto flex items-center justify-center border border-nx-border">
              <Users size={24} />
            </div>
            <h3 className="text-sm font-semibold text-nx-ink">
              No se encontraron usuarios
            </h3>
            <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
              Intenta cambiar los términos de búsqueda o los filtros aplicados.
            </p>
            <button
              onClick={() => {
                setSearch('');
                setRoleFilter('ALL');
                setBusinessFilter('ALL');
                setStatusFilter('ALL');
                setCurrentPage(1);
              }}
              className="text-xs text-nx-accent hover:text-nx-accent-ink font-medium cursor-pointer"
            >
              Limpiar todos los filtros
            </button>
          </div>
        )}

        {!isLoading && !isError && filteredUsers.length > 0 && (
          <div className="bg-nx-surface rounded-xl border border-nx-border shadow-xs overflow-hidden">
            {/* Vista móvil y tablet: tarjetas */}
            <div className="lg:hidden divide-y divide-nx-border">
              {paginatedUsers.map((u) => {
                const bizName = u.businessId ? businessMap.get(u.businessId) : null;

                return (
                  <div key={u.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-nx-surface-2 border border-nx-border flex items-center justify-center text-xs font-semibold text-nx-ink-2 shrink-0">
                          {initials(u.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-nx-ink truncate text-sm">{u.name}</p>
                          <p className="text-xs text-nx-ink-2 font-mono break-all flex items-center gap-1 mt-0.5">
                            <EnvelopeSimple size={11} className="text-nx-ink-3 shrink-0" />
                            <span>{u.email}</span>
                          </p>
                          {u.phone && (
                            <p className="text-xs text-nx-ink-3 flex items-center gap-1 mt-0.5">
                              <Phone size={10} className="shrink-0" />
                              <span>{u.phone}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                          u.isActive
                            ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-400 border border-green-200/60 dark:border-emerald-800/60'
                            : 'bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong'
                        }`}
                      >
                        <Circle
                          size={6}
                          weight="fill"
                          className={u.isActive ? 'text-green-500' : 'text-nx-ink-3'}
                        />
                        {u.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {renderRoleBadge(u.role)}
                      {u.businessId ? (
                        <Link
                          to={`/businesses/${u.businessId}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-nx-surface-2 border border-nx-border text-nx-ink hover:text-nx-accent-ink font-medium max-w-full"
                        >
                          <Storefront size={12} className="text-nx-ink-3 shrink-0" />
                          <span className="truncate">{bizName || 'Ver negocio'}</span>
                        </Link>
                      ) : (
                        <span className="text-nx-ink-3 italic text-xs">Plataforma global</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-nx-border">
                      <span className="text-xs text-nx-ink-3">
                        Registro: {formatDateTime(u.createdAt)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setPasswordTargetUser(u)}
                          title="Cambiar contraseña"
                          className="p-1.5 text-nx-ink-2 hover:text-nx-ink bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border rounded-lg transition-colors cursor-pointer"
                        >
                          <Key size={15} />
                        </button>

                        <button
                          onClick={() => setDeactivateTargetUser(u)}
                          title={u.isActive ? 'Desactivar usuario' : 'Activar usuario'}
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            u.isActive
                              ? 'text-nx-ink-2 bg-nx-surface-2 border-nx-border hover:text-amber-700 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                              : 'text-nx-ink-2 bg-nx-surface-2 border-nx-border hover:text-green-700 dark:hover:text-emerald-300 hover:bg-green-50 dark:hover:bg-emerald-950/60'
                          }`}
                        >
                          {u.isActive ? <Lock size={15} /> : <LockOpen size={15} />}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vista desktop: tabla */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="border-b border-nx-border bg-nx-surface-2/50 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">
                    <th className="py-3 px-4">Usuario</th>
                    <th className="py-3 px-4">Correo Electrónico</th>
                    <th className="py-3 px-4">Rol</th>
                    <th className="py-3 px-4">Negocio Asignado</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Registro</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border text-xs">
                  {paginatedUsers.map((u) => {
                    const bizName = u.businessId ? businessMap.get(u.businessId) : null;

                    return (
                      <tr key={u.id} className="hover:bg-nx-surface-2/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-nx-surface-2 border border-nx-border flex items-center justify-center text-xs font-semibold text-nx-ink-2 shrink-0">
                              {initials(u.name)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-nx-ink truncate">{u.name}</p>
                              {u.phone ? (
                                <p className="text-xs text-nx-ink-3 flex items-center gap-1 mt-0.5">
                                  <Phone size={10} />
                                  <span>{u.phone}</span>
                                </p>
                              ) : (
                                <p className="text-xs text-nx-ink-3">Sin teléfono</p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-nx-ink-2 font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            <EnvelopeSimple size={12} className="text-nx-ink-3 shrink-0" />
                            <span className="truncate">{u.email}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">{renderRoleBadge(u.role)}</td>

                        <td className="py-3.5 px-4 text-nx-ink-2">
                          {u.businessId ? (
                            <Link
                              to={`/businesses/${u.businessId}`}
                              className="text-nx-ink hover:text-nx-accent-ink font-medium inline-flex items-center gap-1 hover:underline"
                            >
                              <Storefront size={13} className="text-nx-ink-3 shrink-0" />
                              <span className="truncate max-w-[160px]">
                                {bizName || 'Ver negocio'}
                              </span>
                            </Link>
                          ) : (
                            <span className="text-nx-ink-3 italic">Plataforma global</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              u.isActive
                                ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-400 border border-green-200/60 dark:border-emerald-800/60'
                                : 'bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong'
                            }`}
                          >
                            <Circle
                              size={6}
                              weight="fill"
                              className={u.isActive ? 'text-green-500' : 'text-nx-ink-3'}
                            />
                            {u.isActive ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-nx-ink-2 whitespace-nowrap">
                          {formatDateTime(u.createdAt)}
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => setPasswordTargetUser(u)}
                              title="Cambiar contraseña"
                              className="p-1.5 text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                            >
                              <Key size={15} />
                            </button>

                            <button
                              onClick={() => setDeactivateTargetUser(u)}
                              title={u.isActive ? 'Desactivar usuario' : 'Activar usuario'}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                u.isActive
                                  ? 'text-nx-ink-3 hover:text-amber-700 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                                  : 'text-nx-ink-3 hover:text-green-700 dark:hover:text-emerald-300 hover:bg-green-50 dark:hover:bg-emerald-950/60'
                              }`}
                            >
                              {u.isActive ? <Lock size={15} /> : <LockOpen size={15} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3.5 border-t border-nx-border bg-nx-surface-2/50 text-xs text-nx-ink-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between w-full sm:w-auto gap-3">
                <span>
                  Mostrando{' '}
                  <strong className="font-semibold text-nx-ink">
                    {filteredUsers.length > 0 ? startIndex + 1 : 0}
                  </strong>{' '}
                  a{' '}
                  <strong className="font-semibold text-nx-ink">
                    {endIndex}
                  </strong>{' '}
                  de{' '}
                  <strong className="font-semibold text-nx-ink">
                    {filteredUsers.length}
                  </strong>{' '}
                  usuarios
                </span>

                <div className="flex items-center gap-1.5 text-nx-ink-3">
                  <span className="hidden sm:inline">Mostrar:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="bg-nx-surface border border-nx-border-strong text-nx-ink-2 text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-nx-ink cursor-pointer shadow-2xs"
                  >
                    <option value={10}>10 / pág</option>
                    <option value={20}>20 / pág</option>
                    <option value={50}>50 / pág</option>
                  </select>
                </div>
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={validCurrentPage === 1}
                    className="p-1.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 disabled:opacity-40 disabled:hover:bg-nx-surface disabled:cursor-not-allowed transition-colors shadow-2xs cursor-pointer"
                    title="Página anterior"
                  >
                    <CaretLeft size={14} weight="bold" />
                  </button>

                  <div className="flex items-center gap-1 mx-1">
                    {getPageNumbers(validCurrentPage, totalPages).map((p, idx) =>
                      p === '...' ? (
                        <span key={`ellipsis-${idx}`} className="px-1 text-nx-ink-3 select-none">
                          ...
                        </span>
                      ) : (
                        <button
                          key={`page-${p}`}
                          onClick={() => setCurrentPage(Number(p))}
                          className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            validCurrentPage === p
                              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs font-semibold'
                              : 'bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong shadow-2xs'
                          }`}
                        >
                          {p}
                        </button>
                      )
                    )}
                  </div>

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={validCurrentPage === totalPages}
                    className="p-1.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 disabled:opacity-40 disabled:hover:bg-nx-surface disabled:cursor-not-allowed transition-colors shadow-2xs cursor-pointer"
                    title="Página siguiente"
                  >
                    <CaretRight size={14} weight="bold" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <CreateSuperAdminUserModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={(newUser, initialPass) => {
          setIsCreateModalOpen(false);
          setCreatedUser(newUser);
          setCreatedUserPassword(initialPass);
        }}
      />

      <UserPasswordModal
        isOpen={Boolean(createdUser && createdUserPassword)}
        user={createdUser}
        password={createdUserPassword}
        onClose={() => {
          setCreatedUser(null);
          setCreatedUserPassword(null);
        }}
      />

      <ChangeUserPasswordModal
        isOpen={Boolean(passwordTargetUser)}
        user={passwordTargetUser}
        onClose={() => setPasswordTargetUser(null)}
      />

      <DeactivateUserModal
        isOpen={Boolean(deactivateTargetUser)}
        user={deactivateTargetUser}
        isOnlyActiveEncargado={isTargetOnlyActiveEncargado}
        onClose={() => setDeactivateTargetUser(null)}
      />
    </div>
  );
};
