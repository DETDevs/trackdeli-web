import { useState, useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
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
} from '@phosphor-icons/react';
import { useAdminUsers, useUserQuota } from '../hooks/useAdminUsers';
import { type AdminUser } from 'api-client';
import { formatDateTime } from '../utils/formatDate';
import { CreateCajeroModal } from '../components/team/CreateCajeroModal';
import { EditTeamUserModal } from '../components/team/EditTeamUserModal';
import { CreatedPasswordModal } from '../components/team/CreatedPasswordModal';
import { ChangePasswordModal } from '../components/team/ChangePasswordModal';
import { DeactivateCajeroModal } from '../components/team/DeactivateCajeroModal';

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'U';

export const TeamPage = () => {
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
  const [statusTargetUser, setStatusTargetUser] = useState<AdminUser | null>(null);

  if (isLoadingBusiness) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <CircleNotch size={24} className="animate-spin text-gray-400" />
      </div>
    );
  }

  if (isEmpresaRiders) {
    return <Navigate to="/dashboard" replace />;
  }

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
          <h1 className="text-xl font-semibold text-gray-900">Usuarios</h1>
          <p className="text-sm text-gray-500 mt-1">
            {twoStepSaleEnabled
              ? 'Personal, encargados, cajeros y vendedores de mostrador autorizados para operar el punto de venta (POS)'
              : 'Personal, encargados y cajeros autorizados para operar el punto de venta (POS)'}
          </p>
          {hasPreventa && (
            <p className="text-xs text-gray-600 mt-1.5">
              Los vendedores de ruta se crean en{' '}
              <Link
                to="/preventa/vendedores"
                className="font-semibold text-gray-900 underline hover:text-gray-700"
              >
                Preventa → Vendedores
              </Link>
              .
            </p>
          )}
        </div>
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
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-gray-900 hover:bg-gray-800 text-white text-sm font-medium rounded-lg transition-colors shadow-xs cursor-pointer"
          >
            <Plus size={16} weight="bold" />
            <span>{twoStepSaleEnabled ? 'Agregar usuario' : 'Agregar cajero'}</span>
          </button>
        </div>
      </div>

      {/* Aviso de licencias (solo con el modo activo) */}
      {twoStepSaleEnabled && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/50 border border-amber-200/70 rounded-xl px-4 py-2.5 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-amber-700 shrink-0" weight="duotone" />
            <span>
              Este plan permite <strong className="font-semibold text-gray-900">{limit}</strong> usuarios; hay <strong className="font-semibold text-gray-900">{used}</strong> en uso.
            </span>
          </div>
          <span className="text-xs text-amber-800">
            (los vendedores cuentan en el límite del plan)
          </span>
        </div>
      )}

      {isError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 flex items-center justify-between">
          <span>No se pudo cargar la lista de cajeros.</span>
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            <ArrowClockwise size={14} />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-gray-100 shadow-xs">
          <div className="relative flex-1">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              placeholder="Buscar por nombre, email o teléfono..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-gray-900 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 shrink-0 bg-gray-50 p-1 rounded-lg border border-gray-100 text-xs">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'ALL'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Todos ({teamUsers.length})
            </button>
            <button
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'ACTIVE'
                  ? 'bg-white text-green-700 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Activos ({teamUsers.filter((c) => c.isActive).length})
            </button>
            <button
              onClick={() => setStatusFilter('INACTIVE')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                statusFilter === 'INACTIVE'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Inactivos ({teamUsers.filter((c) => !c.isActive).length})
            </button>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-gray-100 flex gap-4">
            <div className="h-5 bg-gray-100 rounded w-1/4 animate-pulse" />
            <div className="h-5 bg-gray-100 rounded w-1/4 animate-pulse" />
          </div>
          <div className="divide-y divide-gray-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gray-100 animate-pulse" />
                  <div className="space-y-1.5">
                    <div className="h-4 bg-gray-100 rounded w-36 animate-pulse" />
                    <div className="h-3 bg-gray-100 rounded w-48 animate-pulse" />
                  </div>
                </div>
                <div className="h-8 bg-gray-100 rounded w-28 animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-white border border-gray-100 rounded-xl shadow-xs p-6 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-gray-50 text-gray-700 flex items-center justify-center border border-gray-100">
            <Users size={24} weight="regular" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-semibold text-gray-900">
              Aún no tienes cajeros registrados
            </h3>
            <p className="text-xs sm:text-sm text-gray-500">
              Da de alta a tus cajeros o meseros para que puedan iniciar sesión con su propia cuenta
              en el punto de venta (POS) y registrar ventas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleOpenCreate('CAJERO')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer shadow-xs"
          >
            <Plus size={16} weight="bold" />
            <span>Agregar primer usuario</span>
          </button>
        </div>
      )}

      {!isLoading && !isError && teamUsers.length > 0 && filteredTeamUsers.length === 0 && (
        <div className="text-center py-12 bg-white border border-gray-100 rounded-xl p-6">
          <p className="text-sm font-medium text-gray-900">
            {twoStepSaleEnabled
              ? 'No se encontraron usuarios con los filtros actuales'
              : 'No se encontraron cajeros con los filtros actuales'}
          </p>
          <p className="text-xs text-gray-400 mt-1">Prueba con otro término de búsqueda.</p>
          <button
            onClick={() => {
              setSearch('');
              setStatusFilter('ALL');
            }}
            className="mt-3 text-xs text-brand-600 hover:text-brand-700 font-medium cursor-pointer"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {!isLoading && !isError && filteredTeamUsers.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50 text-xs font-medium text-gray-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Usuario</th>
                  <th className="py-3 px-4">Correo electrónico</th>
                  <th className="py-3 px-4">Rol</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Registro</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {filteredTeamUsers.map((user) => {
                  const isSelf = Boolean(currentUser?.id && user.id === currentUser.id);
                  const canManageTarget =
                    !user.isOrgOwner &&
                    !user.isVisiting &&
                    (isOrgOwner || user.role !== 'ENCARGADO');

                  return (
                    <tr key={user.id} className="hover:bg-gray-50/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-gray-100 border border-gray-200/80 flex items-center justify-center text-xs font-semibold text-gray-700 shrink-0">
                            {initials(user.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium text-gray-900 truncate">{user.name}</p>
                              {isSelf && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 shrink-0">
                                  Vos
                                </span>
                              )}
                              {user.isVisiting && (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 shrink-0"
                                  title={`Usuario autorizado desde ${user.primaryBusinessName || 'otra sucursal'}`}
                                >
                                  Acceso desde {user.primaryBusinessName || 'otra sucursal'}
                                </span>
                              )}
                            </div>
                            {user.phone ? (
                              <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                                <Phone size={12} />
                                <span>{user.phone}</span>
                              </p>
                            ) : (
                              <p className="text-xs text-gray-400">Sin teléfono</p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-gray-600 font-mono text-xs">
                        <div className="flex items-center gap-1.5">
                          <EnvelopeSimple size={14} className="text-gray-400 shrink-0" />
                          <span className="truncate">{user.email}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {user.isOrgOwner ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-100/80 text-amber-900 border border-amber-200">
                            <Crown size={13} weight="fill" className="text-amber-600" />
                            Dueño
                          </span>
                        ) : user.role === 'ENCARGADO' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-50 text-purple-800 border border-purple-200/70">
                            <Storefront size={13} className="text-purple-700" />
                            Encargado
                          </span>
                        ) : user.role === 'VENDEDOR' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200/70">
                            <Tag size={13} className="text-amber-700" />
                            Vendedor de mostrador
                          </span>
                        ) : user.role === 'CAJERO' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200/70">
                            <UserCheck size={13} className="text-gray-600" />
                            Cajero
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200/70">
                            {user.role}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            user.isActive
                              ? 'bg-green-50 text-green-700 border border-green-200/60'
                              : 'bg-gray-100 text-gray-500 border border-gray-200'
                          }`}
                        >
                          <Circle
                            size={6}
                            weight="fill"
                            className={user.isActive ? 'text-green-500' : 'text-gray-400'}
                          />
                          {user.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-gray-500 whitespace-nowrap">
                        {formatDateTime(user.createdAt)}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-xs text-gray-400 px-2">Tu cuenta</span>
                        ) : !canManageTarget ? (
                          <span className="text-xs text-gray-400 px-2">Solo lectura</span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditTargetUser(user)}
                              title="Editar usuario y rol"
                              className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <PencilSimple size={16} weight="regular" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setPasswordTargetUser(user)}
                              title="Cambiar contraseña"
                              className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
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
                                  ? 'text-gray-500 hover:text-amber-700 hover:bg-amber-50'
                                  : 'text-gray-500 hover:text-green-700 hover:bg-green-50'
                              }`}
                            >
                              {user.isActive ? (
                                <Lock size={16} weight="regular" />
                              ) : (
                                <LockOpen size={16} weight="regular" />
                              )}
                            </button>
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

      <DeactivateCajeroModal
        isOpen={Boolean(statusTargetUser)}
        user={statusTargetUser}
        onClose={() => setStatusTargetUser(null)}
      />
    </div>
  );
};
