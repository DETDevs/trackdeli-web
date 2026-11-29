import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Users,
  Key,
  PencilSimple,
  Lock,
  LockOpen,
  X,
  CircleNotch,
  WarningCircle,
  EnvelopeSimple,
  Phone,
  Copy,
  Check,
  Sparkle,
  ArrowsLeftRight,
} from '@phosphor-icons/react';
import {
  getPreventaSellers,
  createPreventaSeller,
  updatePreventaSeller,
  reassignPreventaRouteSeller,
  type RouteSeller,
} from 'api-client';
import toast from 'react-hot-toast';
import { usePosWebAccess } from '../../hooks/usePosWebAccess';
import { PreventaSubNav } from '../../components/preventa/PreventaSubNav';

function extractApiError(err: any, fallback: string): string {
  const raw = err?.response?.data?.message;
  if (Array.isArray(raw)) return raw.join('. ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  return fallback;
}

function generateSellerPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let result = 'Pre-';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const PreventaSellersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { isPreventaReadOnly } = usePosWebAccess();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['preventa', 'sellers'],
    queryFn: () => getPreventaSellers(),
    staleTime: 15000,
  });

  const sellers = data?.sellers || [];
  const used = data?.used ?? 0;
  const max = data?.max ?? 4;

  // Estados de modales
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);

  const [editingSeller, setEditingSeller] = useState<RouteSeller | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [passwordSeller, setPasswordSeller] = useState<RouteSeller | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [reassignFromSeller, setReassignFromSeller] = useState<RouteSeller | null>(null);
  const [reassignToSellerId, setReassignToSellerId] = useState('');
  const [reassignError, setReassignError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['preventa', 'sellers'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'routes'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'customers'] });
    queryClient.invalidateQueries({ queryKey: ['businesses', 'me', 'products'] });
  };

  const reassignMutation = useMutation({
    mutationFn: (payload: { fromSellerId: string; toSellerId: string }) =>
      reassignPreventaRouteSeller(payload),
    onSuccess: (res) => {
      invalidateAll();
      setReassignFromSeller(null);
      setReassignToSellerId('');
      setReassignError(null);
      toast.success(
        `Se pasaron ${res.routesMoved} ruta${res.routesMoved === 1 ? '' : 's'} y ${res.customersMoved} cliente${res.customersMoved === 1 ? '' : 's'}`,
      );
    },
    onError: (err: any) => {
      const msg = extractApiError(err, 'No se pudieron pasar las rutas.');
      setReassignError(msg);
      toast.error(msg);
    },
  });

  const handleOpenReassign = (seller: RouteSeller) => {
    setReassignFromSeller(seller);
    const otherActive = sellers.find((s) => s.id !== seller.id && s.isActive);
    setReassignToSellerId(otherActive?.id || '');
    setReassignError(null);
  };

  const handleConfirmReassign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignFromSeller) return;
    setReassignError(null);
    if (!reassignToSellerId) {
      setReassignError('Elegí el vendedor que va a recibir las rutas.');
      return;
    }
    const target = sellers.find((s) => s.id === reassignToSellerId);
    const confirmed = window.confirm(
      `¿Confirmás pasar todas las rutas y clientes asignados de ${reassignFromSeller.name} a ${target?.name || 'el vendedor seleccionado'}?`,
    );
    if (!confirmed) return;
    reassignMutation.mutate({
      fromSellerId: reassignFromSeller.id,
      toSellerId: reassignToSellerId,
    });
  };

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; email: string; phone?: string; password?: string }) =>
      createPreventaSeller(payload),
    onSuccess: (res, vars) => {
      invalidateAll();
      setIsCreateOpen(false);
      setCreateError(null);
      const shownPassword = res.tempPassword || vars.password || '';
      if (shownPassword) {
        setCreatedCredentials({
          name: res.seller.name,
          email: res.seller.email,
          password: shownPassword,
        });
        setCopiedPass(false);
      }
      toast.success('Vendedor creado correctamente');
      setCreateName('');
      setCreateEmail('');
      setCreatePhone('');
      setCreatePassword('');
    },
    onError: (err: any) => {
      const msg = extractApiError(err, 'No se pudo crear el vendedor.');
      setCreateError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: any }) => updatePreventaSeller(id, dto),
    onSuccess: () => {
      invalidateAll();
    },
  });

  const handleOpenCreate = () => {
    setCreateError(null);
    setCreateName('');
    setCreateEmail('');
    setCreatePhone('');
    setCreatePassword('');
    setIsCreateOpen(true);
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const cleanName = createName.trim();
    const cleanEmail = createEmail.trim().toLowerCase();
    const cleanPhone = createPhone.trim();
    const cleanPassword = createPassword.trim();

    if (!cleanName) {
      setCreateError('Ingresá el nombre del vendedor.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setCreateError('Ingresá un correo electrónico válido.');
      return;
    }
    if (cleanPassword && cleanPassword.length < 6) {
      setCreateError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    createMutation.mutate({
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone || undefined,
      password: cleanPassword || undefined,
    });
  };

  const handleOpenEdit = (seller: RouteSeller) => {
    setEditingSeller(seller);
    setEditName(seller.name);
    setEditEmail(seller.email);
    setEditPhone(seller.phone || '');
    setEditError(null);
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeller) return;
    setEditError(null);
    const cleanName = editName.trim();
    const cleanEmail = editEmail.trim().toLowerCase();
    const cleanPhone = editPhone.trim();

    if (!cleanName) {
      setEditError('El nombre del vendedor es obligatorio.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEditError('Ingresá un correo electrónico válido.');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: editingSeller.id,
        dto: {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone || null,
        },
      });
      toast.success('Datos del vendedor actualizados');
      setEditingSeller(null);
    } catch (err: any) {
      setEditError(extractApiError(err, 'No se pudo actualizar el vendedor.'));
    }
  };

  const handleOpenPassword = (seller: RouteSeller) => {
    setPasswordSeller(seller);
    setNewPassword('');
    setPasswordError(null);
  };

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordSeller) return;
    setPasswordError(null);
    const cleanPass = newPassword.trim();
    if (cleanPass.length < 6) {
      setPasswordError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: passwordSeller.id,
        dto: { password: cleanPass },
      });
      toast.success('Contraseña actualizada');
      setPasswordSeller(null);
    } catch (err: any) {
      setPasswordError(extractApiError(err, 'No se pudo cambiar la contraseña.'));
    }
  };

  const handleToggleActive = async (seller: RouteSeller) => {
    setActionError(null);
    const nextActive = !seller.isActive;
    const confirmed = window.confirm(
      nextActive
        ? `¿Confirmás activar a ${seller.name} para entrar a preventa?`
        : `¿Confirmás desactivar a ${seller.name}? Ya no podrá iniciar sesión en preventa.`,
    );
    if (!confirmed) return;

    try {
      await updateMutation.mutateAsync({
        id: seller.id,
        dto: { isActive: nextActive },
      });
      toast.success(nextActive ? 'Vendedor activado' : 'Vendedor desactivado');
    } catch (err: any) {
      const msg = extractApiError(err, 'No se pudo actualizar el estado del vendedor.');
      setActionError(msg);
      toast.error(msg);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const text = `Acceso Preventa TrackDeli\nCorreo: ${createdCredentials.email}\nContraseña: ${createdCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPass(true);
      toast.success('Datos copiados al portapapeles');
      setTimeout(() => setCopiedPass(false), 2500);
    } catch {
      toast.error('No se pudo copiar automáticamente.');
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      <PreventaSubNav
        subtitle="Administrá tus vendedores en ruta y pasá sus rutas si alguien cambia de zona"
        isReadOnly={isPreventaReadOnly}
      />

      {/* Cabecera de cupo y botón Agregar vendedor */}
      <div className="bg-white rounded-xl border border-gray-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-[15px] font-semibold text-gray-900">
              Vendedores: {used} de {max}
            </h2>
            {used >= max && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                Cupo lleno
              </span>
            )}
          </div>
          <p className="text-[13px] text-gray-500">
            Los vendedores entran desde el teléfono a su módulo de preventa sin consumir cupo de navegadores ni de caja.
          </p>
        </div>

        {!isPreventaReadOnly && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <Plus size={15} weight="bold" />
            <span>Agregar vendedor</span>
          </button>
        )}
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer p-1"
            aria-label="Cerrar error"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Lista de vendedores */}
      <div className="bg-white rounded-xl border border-gray-200/80 overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando vendedores…</span>
          </div>
        ) : isError ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-red-600">
              {extractApiError(error, 'No se pudo cargar la lista de vendedores.')}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : sellers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center mx-auto">
              <Users size={22} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-gray-900">
                Todavía no tenés vendedores de preventa
              </p>
              <p className="text-[13px] text-gray-500">
                Creá los usuarios de tus vendedores para que puedan entrar desde su teléfono.
              </p>
            </div>
            {!isPreventaReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Agregar primer vendedor</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Vista móvil */}
            <div className="md:hidden divide-y divide-gray-100">
              {sellers.map((s) => (
                <div key={s.id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{s.name}</p>
                      <p className="text-xs text-gray-500 font-mono break-all mt-0.5">{s.email}</p>
                      {s.phone && (
                        <p className="text-xs text-gray-500 font-mono mt-0.5">{s.phone}</p>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border shrink-0 ${
                        s.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border-gray-200'
                      }`}
                    >
                      {s.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>

                  {!isPreventaReadOnly && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(s)}
                        className="h-9 px-3 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <PencilSimple size={14} />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPassword(s)}
                        className="h-9 px-3 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Key size={14} />
                        <span>Contraseña</span>
                      </button>
                      {sellers.some((other) => other.id !== s.id && other.isActive) && (
                        <button
                          type="button"
                          onClick={() => handleOpenReassign(s)}
                          className="h-9 px-3 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowsLeftRight size={14} />
                          <span>Pasar rutas</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleActive(s)}
                        disabled={updateMutation.isPending}
                        className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          s.isActive
                            ? 'border-gray-200 text-gray-700 hover:bg-gray-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {s.isActive ? (
                          <>
                            <Lock size={14} />
                            <span>Desactivar</span>
                          </>
                        ) : (
                          <>
                            <LockOpen size={14} />
                            <span>Activar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Vista escritorio */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/60 text-gray-600 font-semibold">
                    <th className="py-3 px-4">Nombre</th>
                    <th className="py-3 px-4">Correo electrónico</th>
                    <th className="py-3 px-4">Teléfono</th>
                    <th className="py-3 px-4">Estado</th>
                    {!isPreventaReadOnly && <th className="py-3 px-4 text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {sellers.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50/40 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-sm text-gray-900">
                        {s.name}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-gray-600">
                        <span className="inline-flex items-center gap-1.5">
                          <EnvelopeSimple size={14} className="text-gray-400 shrink-0" />
                          <span>{s.email}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-gray-600">
                        {s.phone ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone size={14} className="text-gray-400 shrink-0" />
                            <span>{s.phone}</span>
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            s.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-gray-100 text-gray-600 border-gray-200'
                          }`}
                        >
                          {s.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      {!isPreventaReadOnly && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(s)}
                              className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PencilSimple size={13} />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenPassword(s)}
                              className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Key size={13} />
                              <span>Contraseña</span>
                            </button>
                            {sellers.some((other) => other.id !== s.id && other.isActive) && (
                              <button
                                type="button"
                                onClick={() => handleOpenReassign(s)}
                                className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ArrowsLeftRight size={13} />
                                <span>Pasar rutas a otro vendedor</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleActive(s)}
                              disabled={updateMutation.isPending}
                              className={`h-8 px-2.5 rounded-lg border bg-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                s.isActive
                                  ? 'border-gray-200 text-gray-700 hover:bg-gray-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {s.isActive ? (
                                <>
                                  <Lock size={13} />
                                  <span>Desactivar</span>
                                </>
                              ) : (
                                <>
                                  <LockOpen size={13} />
                                  <span>Activar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Modal: Crear vendedor */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900">Agregar vendedor</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Cupo actual: {used} de {max} vendedores activos
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitCreate} className="p-5 space-y-4">
              {createError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Ej.: Carlos Morales"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Correo electrónico *
                </label>
                <input
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="vendedor@negocio.com"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Teléfono (opcional)
                </label>
                <input
                  type="text"
                  value={createPhone}
                  onChange={(e) => setCreatePhone(e.target.value)}
                  placeholder="8888-8888"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-gray-700">
                    Contraseña (opcional)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatePassword(generateSellerPassword())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900 underline underline-offset-2 cursor-pointer"
                  >
                    <Sparkle size={12} />
                    <span>Generar</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Si la dejás vacía se genera automáticamente"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 font-mono focus:outline-none focus:border-gray-900"
                />
                <p className="text-xs text-gray-500 mt-1">Mínimo 6 caracteres si escribís una.</p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {createMutation.isPending && <CircleNotch size={14} className="animate-spin" />}
                  <span>Guardar vendedor</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Credenciales recién creadas */}
      {createdCredentials && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-gray-900">
                Vendedor listo para ingresar
              </h3>
              <p className="text-[13px] text-gray-500">
                Compartile estas credenciales a {createdCredentials.name}. La contraseña no se vuelve a mostrar.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-500">Correo</span>
                <span className="font-mono font-semibold text-gray-900">
                  {createdCredentials.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-500">Contraseña</span>
                <span className="font-mono font-semibold text-gray-900">
                  {createdCredentials.password}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedPass ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedPass ? 'Copiado' : 'Copiar datos'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedCredentials(null)}
                className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar vendedor */}
      {editingSeller && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-gray-900">Editar vendedor</h3>
              <button
                type="button"
                onClick={() => setEditingSeller(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="p-5 space-y-4">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Correo electrónico *
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Teléfono
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Sin teléfono"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingSeller(null)}
                  className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cambiar contraseña */}
      {passwordSeller && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900">Cambiar contraseña</h3>
                <p className="text-xs text-gray-500 mt-0.5">{passwordSeller.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPasswordSeller(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitPassword} className="p-5 space-y-4">
              {passwordError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {passwordError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-gray-700">
                    Nueva contraseña *
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateSellerPassword())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-gray-700 hover:text-gray-900 underline underline-offset-2 cursor-pointer"
                  >
                    <Sparkle size={12} />
                    <span>Generar</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 font-mono focus:outline-none focus:border-gray-900"
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setPasswordSeller(null)}
                  className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  Actualizar contraseña
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Pasar rutas a otro vendedor */}
      {reassignFromSeller && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900">
                  Pasar rutas a otro vendedor
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Origen: {reassignFromSeller.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReassignFromSeller(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmReassign} className="p-5 space-y-4">
              {reassignError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
                  <span>{reassignError}</span>
                </div>
              )}

              <p className="text-[13px] text-gray-600 leading-relaxed">
                Todas las rutas y clientes asignados a{' '}
                <span className="font-semibold text-gray-900">{reassignFromSeller.name}</span>{' '}
                pasarán al vendedor que elijas. El historial anterior no se modifica.
              </p>

              <div>
                <label
                  htmlFor="reassign-target-seller"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Vendedor destino *
                </label>
                <select
                  id="reassign-target-seller"
                  value={reassignToSellerId}
                  onChange={(e) => setReassignToSellerId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900"
                >
                  <option value="">Seleccioná un vendedor activo</option>
                  {sellers
                    .filter((s) => s.id !== reassignFromSeller.id && s.isActive)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.email})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setReassignFromSeller(null)}
                  className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reassignMutation.isPending || !reassignToSellerId}
                  className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {reassignMutation.isPending && (
                    <CircleNotch size={14} className="animate-spin" />
                  )}
                  <span>Confirmar traspaso</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
