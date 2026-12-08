import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getBusinessClients,
  createBusinessClient,
  updateBusinessClient,
  deleteBusinessClient,
  type BusinessClient,
} from 'api-client';
import {
  Plus,
  MagnifyingGlass,
  Buildings,
  Phone,
  MapPin,
  PencilSimple,
  Trash,
  X,
  CircleNotch,
  MapTrifold,
  Keyboard,
  Check,
} from '@phosphor-icons/react';
import { PinPicker } from 'map';
import { toast } from 'react-hot-toast';

export const ClientsPage = () => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<BusinessClient | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationMode, setLocationMode] = useState<'text' | 'map'>('text');
  const [isActive, setIsActive] = useState(true);

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ['business-clients'],
    queryFn: () => getBusinessClients(),
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: createBusinessClient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['business-clients'] });
      toast.success('Afiliado agregado correctamente');
      handleCloseModal();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Error al agregar el afiliado');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => updateBusinessClient(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['business-clients'] });
      toast.success('Afiliado actualizado');
      handleCloseModal();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Error al actualizar el afiliado');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteBusinessClient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['business-clients'] });
      toast.success('Afiliado eliminado');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Error al eliminar el afiliado');
    },
  });

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      const q = searchTerm.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q))
      );
    });
  }, [clients, searchTerm]);

  const handleOpenCreate = () => {
    setEditingClient(null);
    setName('');
    setPhone('');
    setAddress('');
    setLatitude(null);
    setLongitude(null);
    setLocationMode('text');
    setIsActive(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (client: BusinessClient) => {
    setEditingClient(client);
    setName(client.name);
    setPhone(client.phone || '');
    setAddress(client.address || '');
    setLatitude(client.latitude ?? null);
    setLongitude(client.longitude ?? null);
    setLocationMode(client.latitude ? 'map' : 'text');
    setIsActive(client.isActive);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingClient(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('El nombre del negocio es requerido');
      return;
    }

    const payload = {
      name: name.trim(),
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      latitude: latitude ?? undefined,
      longitude: longitude ?? undefined,
      isActive,
    };

    if (editingClient) {
      updateMutation.mutate({
        id: editingClient.id,
        data: payload,
      });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleDelete = (client: BusinessClient) => {
    if (window.confirm(`¿Estás seguro de eliminar a "${client.name}"?`)) {
      deleteMutation.mutate(client.id);
    }
  };

  const handleToggleActive = (client: BusinessClient) => {
    updateMutation.mutate({
      id: client.id,
      data: { isActive: !client.isActive },
    });
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-nx-ink leading-tight">Afiliados y Comercios Asociados</h2>
          <p className="text-xs text-nx-ink-2 mt-1">
            Negocios y comercios afiliados que solicitan envíos a través de tu empresa de repartidores.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-2 px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
        >
          <Plus size={16} weight="bold" />
          <span>Agregar afiliado</span>
        </button>
      </div>

      <div className="flex items-center gap-3 bg-nx-surface p-3.5 rounded-xl border border-nx-border shadow-2xs">
        <MagnifyingGlass size={18} className="text-nx-ink-3 shrink-0 ml-1" />
        <input
          type="text"
          placeholder="Buscar por nombre, teléfono o dirección..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-transparent text-xs sm:text-sm text-nx-ink placeholder:text-nx-ink-3 outline-none"
        />
        {searchTerm && (
          <button
            onClick={() => setSearchTerm('')}
            className="text-xs text-nx-ink-3 hover:text-nx-ink px-2 cursor-pointer"
          >
            Limpiar
          </button>
        )}
      </div>

      <div className="hidden md:block bg-nx-surface rounded-xl border border-nx-border shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-nx-border text-xs font-semibold text-nx-ink-3 uppercase tracking-wider bg-nx-surface-2/50">
              <th className="py-3.5 px-5">Negocio Afiliado</th>
              <th className="py-3.5 px-4">Teléfono</th>
              <th className="py-3.5 px-4">Dirección / Recogida</th>
              <th className="py-3.5 px-4 text-center">Estado</th>
              <th className="py-3.5 px-5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 text-xs text-nx-ink-2">
            {isLoading ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-nx-ink-3">
                  <CircleNotch size={24} className="animate-spin mx-auto mb-2 text-nx-ink-3" />
                  Cargando afiliados y comercios...
                </td>
              </tr>
            ) : filteredClients.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-nx-ink-3 space-y-1">
                  <Buildings size={32} className="mx-auto text-nx-ink-3 mb-2" />
                  <p className="font-medium text-nx-ink-2">No hay negocios afiliados registrados</p>
                  <p className="text-xs text-nx-ink-3">
                    {searchTerm ? 'No se encontraron resultados para la búsqueda' : 'Haz clic en "Agregar afiliado" para registrar el primero'}
                  </p>
                </td>
              </tr>
            ) : (
              filteredClients.map((client) => (
                <tr key={client.id} className="hover:bg-nx-surface-2/60 transition-colors">
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center font-bold text-xs shrink-0">
                        <Buildings size={16} />
                      </div>
                      <div>
                        <p className="font-semibold text-nx-ink leading-tight">{client.name}</p>
                        <span className="text-xs text-nx-ink-3">
                          {client._count?.orders ? `${client._count.orders} pedidos` : 'Sin pedidos'}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    {client.phone ? (
                      <span className="flex items-center gap-1.5 text-nx-ink-2 font-mono text-xs">
                        <Phone size={12} className="text-nx-ink-3 shrink-0" />
                        {client.phone}
                      </span>
                    ) : (
                      <span className="text-nx-ink-3 italic text-xs">Sin teléfono</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 max-w-xs truncate">
                    {client.address ? (
                      <span className="flex items-center gap-1.5 text-nx-ink-2 truncate" title={client.address}>
                        <MapPin size={13} className="text-nx-ink-3 shrink-0" />
                        <span className="truncate">{client.address}</span>
                      </span>
                    ) : (
                      <span className="text-nx-ink-3 italic text-xs">Sin dirección</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-center">
                    <button
                      onClick={() => handleToggleActive(client)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                        client.isActive
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                          : 'bg-nx-surface-2 text-nx-ink-2 hover:bg-nx-border'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${client.isActive ? 'bg-emerald-500' : 'bg-nx-ink-3'}`} />
                      <span>{client.isActive ? 'Activo' : 'Inactivo'}</span>
                    </button>
                  </td>

                  <td className="py-3.5 px-5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleOpenEdit(client)}
                        className="p-1.5 text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                        title="Editar cliente"
                      >
                        <PencilSimple size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(client)}
                        className="p-1.5 text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg transition-colors cursor-pointer"
                        title="Eliminar cliente"
                      >
                        <Trash size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="py-12 text-center text-nx-ink-3">
            <CircleNotch size={24} className="animate-spin mx-auto mb-2 text-nx-ink-3" />
            Cargando clientes...
          </div>
        ) : filteredClients.length === 0 ? (
          <div className="bg-nx-surface rounded-xl border border-nx-border p-8 text-center text-nx-ink-3 space-y-1">
            <p className="font-medium text-nx-ink-2">No se encontraron clientes</p>
            <p className="text-xs">Agrega clientes asociados para agilizar tus envíos.</p>
          </div>
        ) : (
          filteredClients.map((client) => (
            <div key={client.id} className="bg-nx-surface border border-nx-border rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center font-bold text-xs shrink-0">
                    <Buildings size={16} />
                  </div>
                  <div>
                    <p className="font-semibold text-nx-ink text-sm">{client.name}</p>
                    <span className="text-xs text-nx-ink-3">
                      {client._count?.orders ? `${client._count.orders} pedidos` : 'Sin pedidos'}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => handleToggleActive(client)}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${
                    client.isActive ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-nx-surface-2 text-nx-ink-2'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${client.isActive ? 'bg-emerald-500' : 'bg-nx-ink-3'}`} />
                  <span>{client.isActive ? 'Activo' : 'Inactivo'}</span>
                </button>
              </div>

              {client.phone && (
                <p className="text-xs text-nx-ink-2 flex items-center gap-1.5 font-mono">
                  <Phone size={13} className="text-nx-ink-3 shrink-0" />
                  <span>{client.phone}</span>
                </p>
              )}

              {client.address && (
                <p className="text-xs text-nx-ink-2 flex items-start gap-1.5 pt-1">
                  <MapPin size={13} className="text-nx-ink-3 shrink-0 mt-0.5" />
                  <span className="truncate">{client.address}</span>
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border">
                <button
                  onClick={() => handleOpenEdit(client)}
                  className="px-3 py-1.5 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <PencilSimple size={13} />
                  <span>Editar</span>
                </button>
                <button
                  onClick={() => handleDelete(client)}
                  className="p-1.5 text-nx-ink-3 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                  title="Eliminar"
                >
                  <Trash size={15} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
          <div
            onClick={handleCloseModal}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative w-full max-w-xl bg-nx-surface rounded-t-2xl sm:rounded-2xl border border-nx-border shadow-2xl overflow-hidden z-10 max-h-[94vh] sm:max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-nx-border bg-nx-surface-2/60">
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-nx-ink leading-tight">
                  {editingClient ? 'Editar Afiliado' : 'Nuevo Afiliado / Negocio Asociado'}
                </h3>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  {editingClient ? 'Modifica los datos del negocio afiliado' : 'Registra un comercio asociado para asignarle envíos'}
                </p>
              </div>
              <button
                onClick={handleCloseModal}
                className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 uppercase tracking-wider mb-1">
                  Nombre del Negocio *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Pollos El Buen Sabor"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-nx-surface border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:border-nx-ink outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 uppercase tracking-wider mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="tel"
                  placeholder="Ej. 88998877"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-nx-surface border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:border-nx-ink outline-none transition-colors"
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                    Dirección / Punto de Recogida
                  </label>
                  <div className="flex items-center bg-nx-surface-2 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLocationMode('text')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        locationMode === 'text'
                          ? 'bg-nx-surface text-nx-ink shadow-2xs'
                          : 'text-nx-ink-2 hover:text-nx-ink'
                      }`}
                    >
                      <Keyboard size={13} />
                      <span>Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocationMode('map')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        locationMode === 'map'
                          ? 'bg-nx-surface text-nx-ink shadow-2xs'
                          : 'text-nx-ink-2 hover:text-nx-ink'
                      }`}
                    >
                      <MapTrifold size={13} />
                      <span>Pin en Mapa</span>
                    </button>
                  </div>
                </div>

                {locationMode === 'map' ? (
                  <div className="space-y-2">
                    <p className="text-xs text-nx-ink-2">
                      Arrastrá el pin o buscá la dirección para fijar la ubicación exacta del local del cliente.
                    </p>
                    <PinPicker
                      mapboxToken={(import.meta as any).env.VITE_MAPBOX_TOKEN}
                      initialLat={latitude || 12.1328}
                      initialLng={longitude || -86.2504}
                      onConfirm={(lat, lng, addr) => {
                        setLatitude(lat);
                        setLongitude(lng);
                        if (addr) setAddress(addr);
                        toast.success('Ubicación fijada en el mapa');
                      }}
                    />
                    {(latitude && longitude) || address ? (
                      <div className="text-xs text-nx-ink-2 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 rounded-lg p-2.5 flex items-center gap-2">
                        <MapPin size={14} className="text-emerald-600 dark:text-emerald-300 shrink-0" weight="fill" />
                        <span className="truncate flex-1 font-medium">
                          {address || `Coordenadas: ${latitude?.toFixed(5)}, ${longitude?.toFixed(5)}`}
                        </span>
                        <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold shrink-0 flex items-center gap-1">
                          <Check size={12} weight="bold" /> Guardado
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <textarea
                    placeholder="Ej. De la iglesia 2 cuadras al norte, frente al parque"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full bg-nx-surface border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:border-nx-ink outline-none transition-colors h-20 resize-none"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="client-active"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink cursor-pointer"
                />
                <label htmlFor="client-active" className="text-xs font-medium text-nx-ink-2 cursor-pointer">
                  Negocio activo (disponible en el selector de pedidos)
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-nx-border">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-5 py-2 text-xs font-semibold text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 rounded-lg transition-colors flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {(createMutation.isPending || updateMutation.isPending) && (
                    <CircleNotch size={14} className="animate-spin" />
                  )}
                  <span>{editingClient ? 'Guardar Cambios' : 'Crear Cliente'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
