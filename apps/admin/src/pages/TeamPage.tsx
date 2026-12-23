import { useState, useMemo, useEffect } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMyBusiness } from 'api-client';
import { useMyProducts } from '../hooks/useMyProducts';
import { useAuthStore } from '../store/auth.store';
import {
  Plus,
  Users,
  MagnifyingGlass,
  Key,
  Lock,
  LockOpen,
  ArrowClockwise,
  UserCheck,
  Phone,
  EnvelopeSimple,
  Circle,
  CircleNotch,
  Tag,
  Storefront,
  Crown,
  PencilSimple,
  ShieldCheck,
} from '@phosphor-icons/react';
import { useAdminUsers, useUserQuota } from '../hooks/useAdminUsers';
import { type AdminUser } from 'api-client';
import { formatDateTime } from '../utils/formatDate';
import { CreateCajeroModal } from '../components/team/CreateCajeroModal';
import { EditTeamUserModal } from '../components/team/EditTeamUserModal';
import { CreatedPasswordModal } from '../components/team/CreatedPasswordModal';
import { ChangePasswordModal } from '../components/team/ChangePasswordModal';
import { ChangeMyPasswordModal } from '../components/account/ChangeMyPasswordModal';
import { DeactivateCajeroModal } from '../components/team/DeactivateCajeroModal';
import { UserPermissionsModal } from '../components/team/UserPermissionsModal';
import {
  canManageTargetPermissions,
  useUserPermissions,
} from '../utils/userPermissions';

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'U';

export const TeamPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const activeBranch = branches.find((b) => b.id === currentUser?.businessId);
  const isOrgOwner = Boolean(currentUser?.isOrgOwner || activeBranch?.isOwner);

  const { hasPreventa } = useMyProducts(currentUser?.role !== 'SUPERADMIN');
  const { data: business, isLoading: isLoadingBusiness } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 60000,
  });

  const perms = useUserPermissions(business);
  const canEditUsers = perms.canEdit('users', perms.isPosManager);
  const userPermissionsEnabled = perms.enabled;

  const isEmpresaRiders = business?.businessType === 'EMPRESA_RIDERS';
  const twoStepSaleEnabled = Boolean(business?.twoStepSaleEnabled);

  const {
    data: posUsersData,
    isLoading: isLoadingPosUsers,
    isError: isPosUsersError,
    refetch: refetchPosUsers,
  } = useUserQuota(!isEmpresaRiders);
  const {
    data: adminUsers = [],
    isLoading: isLoadingAdminUsers,
    isError: isAdminUsersError,
    refetch: refetchAdminUsers,
  } = useAdminUsers(!isEmpresaRiders && (isPosUsersError || !posUsersData));

  const users: AdminUser[] = useMemo(() => {
    if (posUsersData?.users && Array.isArray(posUsersData.users)) {
      return posUsersData.users;
    }
    return adminUsers;
  }, [posUsersData?.users, adminUsers]);

  const isLoading = isLoadingPosUsers && !posUsersData && isLoadingAdminUsers;
  const isError = isPosUsersError && isAdminUsersError;
  const refetch = () => {
    refetchPosUsers();
    refetchAdminUsers();
  };

  const quotaUsage = posUsersData?.usage;
  const limit = quotaUsage?.limit ?? (6 + ((business as any)?.extraUserSlots || 0));
  const used =
    quotaUsage?.used ??
    users.filter(
      (u) =>
        u.isActive &&
        !u.isVisiting &&
        (u.role === 'CAJERO' || u.role === 'VENDEDOR' || u.role === 'ENCARGADO'),
    ).length;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createInitialRole, setCreateInitialRole] = useState<'ENCARGADO' | 'CAJERO' | 'VENDEDOR'>('CAJERO');
  const [createdUser, setCreatedUser] = useState<AdminUser | null>(null);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);
  const [editTargetUser, setEditTargetUser] = useState<AdminUser | null>(null);
  const [passwordTargetUser, setPasswordTargetUser] = useState<AdminUser | null>(null);
  const [isMyPasswordOpen, setIsMyPasswordOpen] = useState(false);
  const [statusTargetUser, setStatusTargetUser] = useState<AdminUser | null>(null);
  const [permissionsTargetUser, setPermissionsTargetUser] = useState<AdminUser | null>(null);

  // Abrir modal de permisos si viene enlazado desde Configuración → Personal (?permissionsUserId=...)
  useEffect(() => {
    const targetId = searchParams.get('permissionsUserId');
    if (!targetId || !userPermissionsEnabled || users.length === 0) return;
    const found = users.find((u) => u.id === targetId);
    if (found) {
      const access = canManageTargetPermissions({
        actor: currentUser,
        actorIsOrgOwner: isOrgOwner,
        businessEnabled: userPermissionsEnabled,
        target: found,
      });
      if (access.canView) {
        setPermissionsTargetUser(found);
      }
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('permissionsUserId');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, userPermissionsEnabled, users, currentUser, isOrgOwner]);

  const teamUsers = useMemo(() => {
    return users.filter((u) => {
      if (u.isOrgOwner || u.isVisiting) return true;
      return u.role === 'ENCARGADO' || u.role === 'CAJERO' || u.role === 'VENDEDOR';
    });
  }, [users]);

  const filteredTeamUsers = useMemo(() => {
    return teamUsers.filter((user) => {
      const matchesSearch =
        user.name.toLowerCase().includes(search.toLowerCase()) ||
        user.email.toLowerCase().includes(search.toLowerCase()) ||
        (user.phone && user.phone.includes(search));

      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && user.isActive) ||
        (statusFilter === 'INACTIVE' && !user.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [teamUsers, search, statusFilter]);

  if (isLoadingBusiness) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <CircleNotch size={24} className="animate-spin text-nx-ink-3" />
      </div>
    );
  }

  if (isEmpresaRiders) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleOpenCreate = (role: 'ENCARGADO' | 'CAJERO' | 'VENDEDOR') => {
    setCreateInitialRole(role);
    setIsCreateOpen(true);
  };

  const handleCreateSuccess = (user: AdminUser, initialPassword: string) => {
    setIsCreateOpen(false);
    setCreatedUser(user);
    setCreatedPassword(initialPassword);
  };

  return (
    <div className="space-y-6 max-w-6xl pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-nx-ink">Usuarios</h1>
          <p className="text-sm text-nx-ink-2 mt-1">
            {twoStepSaleEnabled
              ? 'Personal, encargados, cajeros y vendedores de mostrador autorizados para operar el punto de venta (POS)'
              : 'Personal, encargados y cajeros autorizados para operar el punto de venta (POS)'}
          </p>
          {hasPreventa && (
            <p className="text-xs text-nx-ink-2 mt-1.5">
              Los vendedores de ruta se crean en{' '}
              <Link
                to="/preventa/vendedores"
                className="font-semibold text-nx-ink underline hover:text-nx-ink"
              >
                Preventa → Vendedores
              </Link>
              .
            </p>
          )}
        </div>
        {canEditUsers && (
          <div className="flex items-center gap-2 flex-wrap shrink-0 self-start sm:self-auto">
            {isOrgOwner && (
              <button
                id="btn-add-encargado"
                type="button"
                onClick={() => handleOpenCreate('ENCARGADO')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white text-sm font-medium rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                <Plus size={16} weight="bold" />
                <span>Agregar encargado</span>
              </button>
            )}
            <button
              id="btn-add-cajero"
              type="button"
              onClick={() => handleOpenCreate('CAJERO')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-sm font-medium rounded-lg transition-colors shadow-xs cursor-pointer"
            >
              <Plus size={16} weight="bold" />
              <span>{twoStepSaleEnabled ? 'Agregar usuario' : 'Agregar cajero'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Aviso de licencias (solo con el modo activo) */}
      {twoStepSaleEnabled && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 rounded-xl px-4 py-2.5 text-xs text-amber-950 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-amber-700 dark:text-amber-300 shrink-0" weight="duotone" />
            <span>
              Este plan permite <strong className="font-semibold text-nx-ink">{limit}</strong> usuarios; hay <strong className="font-semibold text-nx-ink">{used}</strong> en uso.
            </span>
          </div>
          <span className="text-xs text-amber-800 dark:text-amber-200">
            (los vendedores cuentan en el límite del plan)
          </span>
        </div>
      )}

      {isError && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl p-4 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>No se pudo cargar la lista de cajeros.</span>
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-100 dark:bg-red-950/60 hover:bg-red-200 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            <ArrowClockwise size={14} />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-nx-surface p-3 rounded-xl border border-nx-border shadow-xs">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              placeholder="Buscar por nombre, email o teléfono..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-nx-border-strong rounded-lg focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0 bg-nx-surface-2 p-1 rounded-lg border border-nx-border text-xs">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'ALL'
                  ? 'bg-nx-surface text-nx-ink shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Todos ({teamUsers.length})
            </button>
            <button
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'ACTIVE'
                  ? 'bg-nx-surface text-green-700 dark:text-emerald-300 shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Activos ({teamUsers.filter((c) => c.isActive).length})
            </button>
            <button
              onClick={() => setStatusFilter('INACTIVE')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'INACTIVE'
                  ? 'bg-nx-surface text-nx-ink shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Inactivos ({teamUsers.filter((c) => !c.isActive).length})
            </button>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="bg-nx-surface rounded-xl border border-nx-border overflow-hidden shadow-xs">
          <div className="p-4 border-b border-nx-border flex gap-4">
            <div className="h-5 bg-nx-surface-2 rounded w-1/4 animate-pulse" />
            <div className="h-5 bg-nx-surface-2 rounded w-1/4 animate-pulse" />
          </div>
          <div className="divide-y divide-nx-border">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-nx-surface-2 animate-pulse" />
                  <div className="space-y-1.5">
                    <div className="h-4 bg-nx-surface-2 rounded w-36 animate-pulse" />
                    <div className="h-3 bg-nx-surface-2 rounded w-48 animate-pulse" />
                  </div>
                </div>
                <div className="h-8 bg-nx-surface-2 rounded w-28 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-nx-surface border border-nx-border rounded-xl shadow-xs p-6 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center border border-nx-border">
            <Users size={24} weight="regular" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-semibold text-nx-ink">
              Aún no tienes cajeros registrados
            </h3>
            <p className="text-xs sm:text-sm text-nx-ink-2">
              Da de alta a tus cajeros o meseros para que puedan iniciar sesión con su propia cuenta
              en el punto de venta (POS) y registrar ventas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleOpenCreate('CAJERO')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer shadow-xs"
          >
            <Plus size={16} weight="bold" />
            <span>Agregar primer usuario</span>
          </button>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length > 0 && filteredTeamUsers.length === 0 && (
        <div className="text-center py-12 bg-nx-surface border border-nx-border rounded-xl p-6">
          <p className="text-sm font-medium text-nx-ink">
            {twoStepSaleEnabled
              ? 'No se encontraron usuarios con los filtros actuales'
              : 'No se encontraron cajeros con los filtros actuales'}
          </p>
          <p className="text-xs text-nx-ink-3 mt-1">Prueba con otro término de búsqueda.</p>
          <button
            onClick={() => {
              setSearch('');
              setStatusFilter('ALL');
            }}
            className="mt-3 text-xs text-nx-accent hover:text-brand-700 font-medium cursor-pointer"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {!isLoading && !isError && filteredTeamUsers.length > 0 && (
        <>
          {/* Tarjetas móviles (sin scroll horizontal en 390×844) */}
          <div className="md:hidden space-y-3">
            {filteredTeamUsers.map((user) => {
              const isSelf = Boolean(currentUser?.id && user.id === currentUser.id);
              const canManageTarget =
                canEditUsers &&
                !user.isOrgOwner &&
                !user.isVisiting &&
                (isOrgOwner || user.role !== 'ENCARGADO');
              const permAccess = canManageTargetPermissions({
                actor: currentUser,
                actorIsOrgOwner: isOrgOwner,
                businessEnabled: userPermissionsEnabled,
                target: user,
              });

              return (
                <div
                  key={user.id}
                  className="bg-nx-surface rounded-xl border border-nx-border p-4 space-y-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-nx-surface-2 border border-nx-border flex items-center justify-center text-xs font-semibold text-nx-ink-2 shrink-0">
                        {initials(user.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-semibold text-nx-ink truncate">{user.name}</p>
                          {isSelf && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                              Vos
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-nx-ink-2 font-mono truncate">{user.email}</p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${
                        user.isActive
                          ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-300 border border-green-200/60 dark:border-emerald-800/60'
                          : 'bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong'
                      }`}
                    >
                      <Circle
                        size={6}
                        weight="fill"
                        className={user.isActive ? 'text-green-500' : 'text-nx-ink-3'}
                      />
                      {user.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    {user.isOrgOwner ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                        <Crown size={13} weight="fill" className="text-amber-600 dark:text-amber-300" />
                        Dueño
                      </span>
                    ) : user.role === 'ENCARGADO' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200/70 dark:border-purple-800/60">
                        <Storefront size={13} className="text-purple-700 dark:text-purple-300" />
                        Encargado
                      </span>
                    ) : user.role === 'VENDEDOR' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/70 dark:border-amber-800/60">
                        <Tag size={13} className="text-amber-700 dark:text-amber-300" />
                        Vendedor de mostrador
                      </span>
                    ) : user.role === 'CAJERO' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                        <UserCheck size={13} className="text-nx-ink-2" />
                        Cajero
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                        {user.role}
                      </span>
                    )}
                    {user.phone && (
                      <span className="text-nx-ink-2 flex items-center gap-1">
                        <Phone size={12} />
                        {user.phone}
                      </span>
                    )}
                  </div>

                  <div className="pt-2 border-t border-nx-border flex items-center gap-2 flex-wrap">
                    {isSelf ? (
                      <button
                        type="button"
                        data-testid="team-self-change-password-btn-mobile"
                        onClick={() => setIsMyPasswordOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-nx-ink bg-nx-surface-2 hover:bg-nx-border border border-nx-border-strong rounded-lg transition-colors cursor-pointer"
                      >
                        <Key size={14} weight="regular" />
                        <span>Cambiar mi contraseña</span>
                      </button>
                    ) : (
                      <>
                        {permAccess.canView && (
                          <button
                            type="button"
                            data-testid={`team-permissions-btn-mobile-${user.id}`}
                            onClick={() => setPermissionsTargetUser(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-nx-ink bg-nx-surface-2 hover:bg-nx-border border border-nx-border-strong rounded-lg transition-colors cursor-pointer"
                          >
                            <ShieldCheck size={14} weight="regular" />
                            <span>Permisos</span>
                          </button>
                        )}
                        {canManageTarget && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditTargetUser(user)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-border border border-nx-border rounded-lg cursor-pointer"
                            >
                              <PencilSimple size={14} />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPasswordTargetUser(user)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-border border border-nx-border rounded-lg cursor-pointer"
                            >
                              <Key size={14} />
                              <span>Clave</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatusTargetUser(user)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-border border border-nx-border rounded-lg cursor-pointer"
                            >
                              {user.isActive ? <Lock size={14} /> : <LockOpen size={14} />}
                              <span>{user.isActive ? 'Desactivar' : 'Activar'}</span>
                            </button>
                          </>
                        )}
                        {!permAccess.canView && !canManageTarget && (
                          <span className="text-xs text-nx-ink-3">Solo lectura</span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabla escritorio */}
          <div className="hidden md:block bg-nx-surface rounded-xl border border-nx-border shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nx-border bg-nx-surface-2/50 text-xs font-medium text-nx-ink-2 uppercase tracking-wider">
                  <th className="py-3 px-3">Usuario</th>
                  <th className="py-3 px-3">Correo electrónico</th>
                  <th className="py-3 px-3">Rol</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3">Registro</th>
                  <th className="py-3 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border text-sm">
                {filteredTeamUsers.map((user) => {
                  const isSelf = Boolean(currentUser?.id && user.id === currentUser.id);
                  const canManageTarget =
                    canEditUsers &&
                    !user.isOrgOwner &&
                    !user.isVisiting &&
                    (isOrgOwner || user.role !== 'ENCARGADO');
                  const permAccess = canManageTargetPermissions({
                    actor: currentUser,
                    actorIsOrgOwner: isOrgOwner,
                    businessEnabled: userPermissionsEnabled,
                    target: user,
                  });

                  return (
                    <tr key={user.id} className="hover:bg-nx-surface-2/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-nx-surface-2 border border-nx-border flex items-center justify-center text-xs font-semibold text-nx-ink-2 shrink-0">
                            {initials(user.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium text-nx-ink truncate">{user.name}</p>
                              {isSelf && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong shrink-0">
                                  Vos
                                </span>
                              )}
                              {user.isVisiting && (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 shrink-0"
                                  title={`Usuario autorizado desde ${user.primaryBusinessName || 'otra sucursal'}`}
                                >
                                  Acceso desde {user.primaryBusinessName || 'otra sucursal'}
                                </span>
                              )}
                            </div>
                            {user.phone ? (
                              <p className="text-xs text-nx-ink-2 flex items-center gap-1 mt-0.5">
                                <Phone size={12} />
                                <span>{user.phone}</span>
                              </p>
                            ) : (
                              <p className="text-xs text-nx-ink-3">Sin teléfono</p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-nx-ink-2 font-mono text-xs">
                        <div className="flex items-center gap-1.5">
                          <EnvelopeSimple size={14} className="text-nx-ink-3 shrink-0" />
                          <span className="truncate">{user.email}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {user.isOrgOwner ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                            <Crown size={13} weight="fill" className="text-amber-600 dark:text-amber-300" />
                            Dueño
                          </span>
                        ) : user.role === 'ENCARGADO' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200/70 dark:border-purple-800/60">
                            <Storefront size={13} className="text-purple-700 dark:text-purple-300" />
                            Encargado
                          </span>
                        ) : user.role === 'VENDEDOR' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/70 dark:border-amber-800/60">
                            <Tag size={13} className="text-amber-700 dark:text-amber-300" />
                            Vendedor de mostrador
                          </span>
                        ) : user.role === 'CAJERO' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                            <UserCheck size={13} className="text-nx-ink-2" />
                            Cajero
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                            {user.role}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            user.isActive
                              ? 'bg-green-50 dark:bg-emerald-950/40 text-green-700 dark:text-emerald-300 border border-green-200/60 dark:border-emerald-800/60'
                              : 'bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong'
                          }`}
                        >
                          <Circle
                            size={6}
                            weight="fill"
                            className={user.isActive ? 'text-green-500' : 'text-nx-ink-3'}
                          />
                          {user.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-nx-ink-2 whitespace-nowrap">
                        {formatDateTime(user.createdAt)}
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {isSelf ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <span className="text-xs text-nx-ink-3">Tu cuenta</span>
                            <button
                              type="button"
                              data-testid="team-self-change-password-btn"
                              onClick={() => setIsMyPasswordOpen(true)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-nx-ink bg-nx-surface-2 hover:bg-nx-border border border-nx-border-strong rounded-lg transition-colors cursor-pointer"
                            >
                              <Key size={14} weight="regular" />
                              <span>Cambiar mi contraseña</span>
                            </button>
                          </div>
                        ) : !canManageTarget && !permAccess.canView ? (
                          <span className="text-xs text-nx-ink-3 px-2">Solo lectura</span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {permAccess.canView && (
                              <button
                                type="button"
                                data-testid={`team-permissions-btn-${user.id}`}
                                onClick={() => setPermissionsTargetUser(user)}
                                title="Permisos del usuario"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-nx-ink bg-nx-surface-2 hover:bg-nx-border border border-nx-border-strong rounded-lg transition-colors cursor-pointer mr-1"
                              >
                                <ShieldCheck size={14} weight="regular" />
                                <span>Permisos</span>
                              </button>
                            )}

                            {canManageTarget && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditTargetUser(user)}
                                  title="Editar usuario y rol"
                                  className="p-1.5 text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                                >
                                  <PencilSimple size={16} weight="regular" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setPasswordTargetUser(user)}
                                  title="Cambiar contraseña"
                                  className="p-1.5 text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Key size={16} weight="regular" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setStatusTargetUser(user)}
                                  title={
                                    user.isActive
                                      ? 'Desactivar usuario'
                                      : 'Activar usuario'
                                  }
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    user.isActive
                                      ? 'text-nx-ink-2 hover:text-amber-700 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                                      : 'text-nx-ink-2 hover:text-green-700 dark:hover:text-emerald-200 hover:bg-green-50 dark:hover:bg-emerald-950/60'
                                  }`}
                                >
                                  {user.isActive ? (
                                    <Lock size={16} weight="regular" />
                                  ) : (
                                    <LockOpen size={16} weight="regular" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      <CreateCajeroModal
        isOpen={isCreateOpen}
        twoStepSaleEnabled={twoStepSaleEnabled}
        hasPreventa={hasPreventa}
        isOrgOwner={isOrgOwner}
        initialRole={createInitialRole}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={handleCreateSuccess}
      />

      <EditTeamUserModal
        isOpen={Boolean(editTargetUser)}
        user={editTargetUser}
        currentUserId={currentUser?.id}
        isOrgOwner={isOrgOwner}
        twoStepSaleEnabled={twoStepSaleEnabled}
        onClose={() => setEditTargetUser(null)}
      />

      <CreatedPasswordModal
        isOpen={Boolean(createdUser && createdPassword)}
        user={createdUser}
        password={createdPassword}
        onClose={() => {
          setCreatedUser(null);
          setCreatedPassword(null);
        }}
      />

      <ChangePasswordModal
        isOpen={Boolean(passwordTargetUser)}
        user={passwordTargetUser}
        onClose={() => setPasswordTargetUser(null)}
      />

      <ChangeMyPasswordModal
        isOpen={isMyPasswordOpen}
        onClose={() => setIsMyPasswordOpen(false)}
      />

      <DeactivateCajeroModal
        isOpen={Boolean(statusTargetUser)}
        user={statusTargetUser}
        onClose={() => setStatusTargetUser(null)}
      />

      <UserPermissionsModal
        isOpen={Boolean(permissionsTargetUser)}
        user={permissionsTargetUser}
        onClose={() => setPermissionsTargetUser(null)}
      />
    </div>
  );
};
