import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useIndustries, useCreateIndustry, useUpdateIndustry, type Industry } from '../hooks/useIndustries';
import { TopBar } from '../components/layout/TopBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { Plus, ArrowRight, Tag } from '@phosphor-icons/react';
import toast from 'react-hot-toast';

export const IndustriesPage = () => {
  const navigate = useNavigate();
  const { data: industries = [], isLoading } = useIndustries();
  const createMutation = useCreateIndustry();
  const updateMutation = useUpdateIndustry();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndustry, setEditingIndustry] = useState<Industry | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [posVertical, setPosVertical] = useState<'RESTAURANTE' | 'RETAIL'>('RESTAURANTE');
  const [tracksBatches, setTracksBatches] = useState(false);

  const openCreateModal = () => {
    setEditingIndustry(null);
    setName('');
    setCode('');
    setPosVertical('RESTAURANTE');
    setTracksBatches(false);
    setIsModalOpen(true);
  };

  const openEditModal = (e: React.MouseEvent, ind: Industry) => {
    e.stopPropagation();
    setEditingIndustry(ind);
    setName(ind.name);
    setCode(ind.code);
    setPosVertical(ind.posVertical);
    setTracksBatches(Boolean(ind.tracksBatches));
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !code) return;

    if (editingIndustry) {
      updateMutation.mutate(
        { id: editingIndustry.id, payload: { name, code, posVertical, tracksBatches } },
        {
          onSuccess: () => {
            toast.success('Tipo de negocio actualizado');
            setIsModalOpen(false);
          },
          onError: () => {
            toast.error('Error al actualizar el tipo de negocio');
          },
        }
      );
    } else {
      createMutation.mutate(
        { name, code, posVertical, tracksBatches },
        {
          onSuccess: () => {
            toast.success('Tipo de negocio creado');
            setIsModalOpen(false);
          },
          onError: (err: any) => {
            toast.error(err.response?.data?.message || 'Error al crear el tipo de negocio');
          },
        }
      );
    }
  };

  const toggleStatus = (e: React.MouseEvent, id: string, currentStatus: boolean) => {
    e.stopPropagation();
    updateMutation.mutate(
      { id, payload: { isActive: !currentStatus } },
      {
        onSuccess: () => {
          toast.success(currentStatus ? 'Desactivado' : 'Activado');
        },
        onError: () => {
          toast.error('Error al cambiar estado');
        },
      }
    );
  };

  const columns: Column<Industry>[] = [
    {
      header: 'Nombre y Código',
      accessor: (row) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 shrink-0">
            <Tag size={18} />
          </div>
          <div>
            <p className="font-medium text-nx-ink leading-tight">{row.name}</p>
            <p className="text-xs text-nx-ink-3 font-mono">{row.code}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'POS Vertical',
      accessor: (row) => (
        <span className="text-nx-ink-2 text-sm">
          {row.posVertical === 'RETAIL' ? 'Retail' : 'Restaurante'}
        </span>
      ),
    },
    {
      header: 'Lotes por defecto',
      accessor: (row) =>
        row.tracksBatches ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
            Activo
          </span>
        ) : (
          <span className="text-nx-ink-3 text-xs">—</span>
        ),
    },
    {
      header: 'Campos',
      accessor: (row) => (
        <span className="font-medium text-nx-ink">
          {row._count?.fields ?? row.fields?.length ?? 0}
        </span>
      ),
    },
    {
      header: 'Estado',
      accessor: (row) => (
        <button
          onClick={(e) => toggleStatus(e, row.id, row.isActive)}
          disabled={updateMutation.isPending}
          className="group flex items-center gap-2 text-xs font-medium cursor-pointer"
        >
          <Badge variant={row.isActive ? 'success' : 'neutral'} dot size="sm">
            {row.isActive ? 'Activo' : 'Inactivo'}
          </Badge>
        </button>
      ),
    },
    {
      header: 'Acción',
      className: 'text-right',
      accessor: (row) => (
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={(e) => openEditModal(e, row)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border transition-colors"
          >
            Editar
          </button>
          <button
            onClick={() => navigate(`/industries/${row.id}`)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 border border-transparent transition-colors shadow-xs"
          >
            <span>Campos</span>
            <ArrowRight size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <TopBar
        title="Tipos de Negocio"
        subtitle={`Gestiona los tipos de negocio y sus campos`}
        actions={
          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 h-9 px-3.5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-medium hover:opacity-90 transition-colors shadow-xs"
          >
            <Plus size={14} weight="bold" />
            <span>Nuevo Tipo</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
        {/* Vista móvil: tarjetas */}
        <div className="md:hidden space-y-2.5">
          {isLoading ? (
            <div className="bg-nx-surface rounded-xl border border-nx-border p-8 text-center text-xs text-nx-ink-3">
              Cargando tipos de negocio...
            </div>
          ) : industries.length === 0 ? (
            <div className="bg-nx-surface rounded-xl border border-nx-border p-8 text-center text-xs text-nx-ink-3">
              No se encontraron tipos de negocio
            </div>
          ) : (
            industries.map((row) => (
              <div
                key={row.id}
                onClick={() => navigate(`/industries/${row.id}`)}
                className="bg-nx-surface rounded-xl border border-nx-border p-4 shadow-2xs space-y-3 cursor-pointer active:bg-nx-surface-2/70"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 shrink-0">
                      <Tag size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-nx-ink truncate">{row.name}</p>
                      <p className="text-xs text-nx-ink-3 font-mono truncate">{row.code}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => toggleStatus(e, row.id, row.isActive)}
                    disabled={updateMutation.isPending}
                    className="shrink-0 cursor-pointer"
                  >
                    <Badge variant={row.isActive ? 'success' : 'neutral'} dot size="sm">
                      {row.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                  </button>
                </div>

                <div className="flex items-center flex-wrap gap-2 text-xs text-nx-ink-2">
                  <span className="px-2 py-0.5 rounded bg-nx-surface-2 border border-nx-border font-medium">
                    {row.posVertical === 'RETAIL' ? 'Retail' : 'Restaurante'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-nx-surface-2 border border-nx-border">
                    {row._count?.fields ?? row.fields?.length ?? 0} campos
                  </span>
                  {row.tracksBatches && (
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                      Lotes por defecto
                    </span>
                  )}
                </div>

                <div
                  className="flex items-center justify-end gap-2 pt-2 border-t border-nx-border"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={(e) => openEditModal(e, row)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border transition-colors cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/industries/${row.id}`)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors shadow-xs cursor-pointer"
                  >
                    <span>Campos</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Vista desktop: tabla */}
        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={industries}
            keyExtractor={(row) => row.id}
            onRowClick={(row) => navigate(`/industries/${row.id}`)}
            pageSize={10}
            isLoading={isLoading}
            emptyMessage="No se encontraron tipos de negocio"
          />
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingIndustry ? 'Editar Tipo de Negocio' : 'Nuevo Tipo de Negocio'}
        subtitle={editingIndustry ? 'Modifica los datos del tipo de negocio' : 'Crea un nuevo tipo de negocio'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">Nombre</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">Código único (sin espacios)</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              disabled={!!editingIndustry}
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink disabled:bg-nx-surface-2 disabled:text-nx-ink-3"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">POS Vertical</label>
            <select
              value={posVertical}
              onChange={(e) => setPosVertical(e.target.value as any)}
              required
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            >
              <option value="RESTAURANTE">Restaurante</option>
              <option value="RETAIL">Retail</option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong space-y-1">
            <div className="flex items-center justify-between gap-3">
              <div>
                <label
                  className="block text-xs font-semibold text-nx-ink cursor-pointer"
                  onClick={() => setTracksBatches(!tracksBatches)}
                >
                  Control de lotes y vencimientos por defecto
                </label>
                <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                  Solo aplica a negocios nuevos; los existentes no cambian.
                </p>
              </div>
              <input
                type="checkbox"
                checked={tracksBatches}
                onChange={(e) => setTracksBatches(e.target.checked)}
                className="w-4 h-4 rounded border-nx-border-strong text-purple-600 dark:text-purple-300 focus:ring-purple-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-nx-border">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-nx-border-strong text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || updateMutation.isPending}
              className="px-4 py-2 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-medium hover:opacity-90 disabled:opacity-40 transition-colors"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
