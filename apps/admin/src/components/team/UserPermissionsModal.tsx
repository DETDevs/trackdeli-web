import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  getPosUserPermissions,
  updatePosUserPermissions,
  parseApiError,
  type ModuleAccessLevel,
  type UserPermissionFlagKey,
  type UserPermissionModuleKey,
  type UserPermissionsDetailResponse,
} from 'api-client';
import {
  X,
  ShieldCheck,
  CircleNotch,
  ArrowCounterClockwise,
  WarningCircle,
  LockSimple,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';
import {
  FALLBACK_PERMISSION_FLAGS,
  FALLBACK_PERMISSION_MODULES,
  MODULE_LEVEL_RANK,
  getActorEffectiveFlag,
  getActorEffectiveModuleLevel,
} from '../../utils/userPermissions';

interface UserPermissionsModalProps {
  isOpen: boolean;
  user: { id: string; name: string; role: string } | null;
  onClose: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  ENCARGADO: 'Encargado',
  CAJERO: 'Cajero',
  VENDEDOR: 'Vendedor de mostrador',
};

const LEVEL_OPTIONS: ReadonlyArray<{ value: ModuleAccessLevel; label: string }> = [
  { value: 'NONE', label: 'Sin acceso' },
  { value: 'VIEW', label: 'Ver' },
  { value: 'EDIT', label: 'Ver y editar' },
];

export const UserPermissionsModal: React.FC<UserPermissionsModalProps> = ({
  isOpen,
  user,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const actor = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const activeBranch = branches.find((b) => b.id === actor?.businessId);
  const actorIsOrgOwner = Boolean(actor?.isOrgOwner || activeBranch?.isOwner);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<UserPermissionsDetailResponse>({
    queryKey: ['pos', 'user-permissions', user?.id, actor?.businessId],
    queryFn: () => getPosUserPermissions(user!.id),
    enabled: Boolean(isOpen && user?.id),
    staleTime: 0,
    retry: false,
  });

  const [modulesDraft, setModulesDraft] = useState<
    Record<UserPermissionModuleKey, ModuleAccessLevel>
  >({} as Record<UserPermissionModuleKey, ModuleAccessLevel>);
  const [flagsDraft, setFlagsDraft] = useState<Record<UserPermissionFlagKey, boolean>>(
    {} as Record<UserPermissionFlagKey, boolean>,
  );
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setFormError(null);
      return;
    }
    if (data?.effective) {
      setModulesDraft({ ...data.effective.modules });
      setFlagsDraft({ ...data.effective.flags });
      setFormError(null);
    }
  }, [isOpen, data]);

  const moduleCatalog = useMemo(
    () =>
      data?.catalog?.modules && data.catalog.modules.length > 0
        ? data.catalog.modules
        : FALLBACK_PERMISSION_MODULES,
    [data?.catalog?.modules],
  );

  const flagCatalog = useMemo(
    () =>
      data?.catalog?.flags && data.catalog.flags.length > 0
        ? data.catalog.flags
        : FALLBACK_PERMISSION_FLAGS,
    [data?.catalog?.flags],
  );

  const canEdit = Boolean(data?.canEdit);

  const isDirty = useMemo(() => {
    if (!data?.effective) return false;
    for (const m of moduleCatalog) {
      if (modulesDraft[m.key] !== data.effective.modules[m.key]) return true;
    }
    for (const f of flagCatalog) {
      if (flagsDraft[f.key] !== data.effective.flags[f.key]) return true;
    }
    return false;
  }, [data?.effective, moduleCatalog, flagCatalog, modulesDraft, flagsDraft]);

  const differsFromTemplate = useMemo(() => {
    if (!data?.template) return false;
    for (const m of moduleCatalog) {
      if (modulesDraft[m.key] !== data.template.modules[m.key]) return true;
    }
    for (const f of flagCatalog) {
      if (flagsDraft[f.key] !== data.template.flags[f.key]) return true;
    }
    return false;
  }, [data?.template, moduleCatalog, flagCatalog, modulesDraft, flagsDraft]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updatePosUserPermissions(user!.id, {
        modules: modulesDraft,
        flags: flagsDraft,
      }),
    onSuccess: (updated) => {
      setFormError(null);
      queryClient.setQueryData(
        ['pos', 'user-permissions', user?.id, actor?.businessId],
        updated,
      );
      queryClient.invalidateQueries({ queryKey: ['pos', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['pos-users-quota'] });
      toast.success(
        updated.hasOverrides
          ? 'Permisos actualizados.'
          : 'Se restablecieron los permisos del rol.',
      );
      onClose();
    },
    onError: (err: any) => {
      setFormError(parseApiError(err, 'No se pudieron guardar los permisos.'));
    },
  });

  const handleResetToRole = () => {
    if (!data?.template || !canEdit) return;
    setModulesDraft({ ...data.template.modules });
    setFlagsDraft({ ...data.template.flags });
    setFormError(null);
  };

  if (!isOpen || !user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-permissions-modal-title"
        data-testid="user-permissions-modal"
        className="bg-nx-surface border border-nx-border-strong rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-nx-border flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink shrink-0">
                <ShieldCheck size={18} weight="duotone" />
              </div>
              <div className="min-w-0">
                <h2
                  id="user-permissions-modal-title"
                  className="text-base font-semibold text-nx-ink truncate"
                >
                  Permisos de {data?.userName || user.name}
                </h2>
                <div className="flex items-center gap-2 flex-wrap mt-0.5">
                  <span className="text-xs text-nx-ink-2">
                    Rol base: {ROLE_LABELS[data?.role || user.role] || data?.role || user.role}
                  </span>
                  {differsFromTemplate && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                      Personalizado
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saveMutation.isPending}
            aria-label="Cerrar"
            className="p-2 text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-nx-ink-2">
              <CircleNotch size={24} className="animate-spin text-nx-ink-3" />
              <span>Cargando permisos...</span>
            </div>
          ) : isError ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300 space-y-3">
              <div className="flex items-start gap-2">
                <WarningCircle size={18} className="shrink-0 mt-0.5" />
                <span>{parseApiError(error, 'No se pudieron cargar los permisos.')}</span>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                className="px-3 py-1.5 rounded-lg bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-200 font-medium cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : data ? (
            <>
              <p className="text-xs text-nx-ink-2 leading-relaxed">
                El rol define los permisos base. Solo se guardan las excepciones que
                cambiés para esta sucursal.
              </p>

              {!canEdit && (
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong flex items-start gap-2 text-xs text-nx-ink-2">
                  <LockSimple size={16} className="shrink-0 mt-0.5 text-nx-ink-3" />
                  <span>
                    Solo podés consultar estos permisos; no tenés acceso para modificarlos.
                  </span>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2 text-xs text-red-700 dark:text-red-300"
                >
                  <WarningCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Matriz de módulos */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                  Módulos
                </h3>
                <div className="rounded-xl border border-nx-border divide-y divide-nx-border bg-nx-surface overflow-hidden">
                  {moduleCatalog.map((mod) => {
                    const currentVal = modulesDraft[mod.key] ?? data.effective.modules[mod.key] ?? 'NONE';
                    const templateVal = data.template.modules[mod.key] ?? 'NONE';
                    const isOverridden = currentVal !== templateVal;
                    const actorMaxLevel = getActorEffectiveModuleLevel(
                      actor,
                      actorIsOrgOwner,
                      mod.key,
                    );
                    const availableOptions = LEVEL_OPTIONS.filter(
                      (opt) => MODULE_LEVEL_RANK[opt.value] <= MODULE_LEVEL_RANK[mod.maxLevel],
                    );

                    return (
                      <div
                        key={mod.key}
                        data-testid={`perm-module-${mod.key}`}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-nx-ink">
                            {mod.label}
                          </span>
                          {isOverridden && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60">
                              Excepción
                            </span>
                          )}
                        </div>

                        <div
                          className="grid gap-1 bg-nx-surface-2 p-1 rounded-xl border border-nx-border shrink-0 w-full sm:w-auto"
                          style={{
                            gridTemplateColumns: `repeat(${availableOptions.length}, minmax(0, 1fr))`,
                          }}
                        >
                          {availableOptions.map((opt) => {
                            const selected = currentVal === opt.value;
                            const exceedsActor =
                              MODULE_LEVEL_RANK[opt.value] > MODULE_LEVEL_RANK[actorMaxLevel];
                            const disabled = !canEdit || exceedsActor || saveMutation.isPending;

                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={disabled}
                                data-testid={`perm-module-${mod.key}-${opt.value}`}
                                title={
                                  exceedsActor
                                    ? 'No podés otorgar más acceso del que vos tenés.'
                                    : undefined
                                }
                                onClick={() => {
                                  setModulesDraft((prev) => ({
                                    ...prev,
                                    [mod.key]: opt.value,
                                  }));
                                  setFormError(null);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors text-center whitespace-nowrap min-h-[36px] ${
                                  selected
                                    ? opt.value === 'NONE'
                                      ? 'bg-nx-surface text-nx-ink shadow-xs border border-nx-border-strong'
                                      : 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                                    : 'text-nx-ink-2 hover:text-nx-ink'
                                } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Interruptores delicados */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                  Acciones adicionales
                </h3>
                <div className="rounded-xl border border-nx-border divide-y divide-nx-border bg-nx-surface overflow-hidden">
                  {flagCatalog.map((flag) => {
                    const checked = Boolean(
                      flagsDraft[flag.key] ?? data.effective.flags[flag.key],
                    );
                    const templateVal = Boolean(data.template.flags[flag.key]);
                    const isOverridden = checked !== templateVal;
                    const actorHasFlag = getActorEffectiveFlag(
                      actor,
                      actorIsOrgOwner,
                      flag.key,
                    );
                    const cannotEnable = !checked && !actorHasFlag;
                    const disabled = !canEdit || cannotEnable || saveMutation.isPending;

                    return (
                      <div
                        key={flag.key}
                        data-testid={`perm-flag-${flag.key}`}
                        className="p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-nx-ink">
                            {flag.label}
                          </span>
                          {isOverridden && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60">
                              Excepción
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={flag.label}
                          data-testid={`perm-flag-${flag.key}-switch`}
                          disabled={disabled}
                          title={
                            cannotEnable
                              ? 'No podés otorgar un permiso que vos no tenés.'
                              : undefined
                          }
                          onClick={() => {
                            setFlagsDraft((prev) => ({
                              ...prev,
                              [flag.key]: !checked,
                            }));
                            setFormError(null);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            checked
                              ? 'bg-nx-btn-primary-bg'
                              : 'bg-nx-surface-2 border border-nx-border-strong'
                          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                              checked
                                ? 'translate-x-6 bg-nx-btn-primary-ink'
                                : 'translate-x-1 bg-nx-ink-3'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/40 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div>
            {canEdit && data && (
              <button
                type="button"
                data-testid="perm-reset-role-btn"
                disabled={!differsFromTemplate || saveMutation.isPending}
                onClick={handleResetToRole}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-nx-ink-2 hover:text-nx-ink bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[40px]"
              >
                <ArrowCounterClockwise size={15} />
                <span>Volver a los permisos del rol</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saveMutation.isPending}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-medium text-nx-ink-2 hover:text-nx-ink bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors cursor-pointer min-h-[40px]"
            >
              {canEdit ? 'Cancelar' : 'Cerrar'}
            </button>
            {canEdit && (
              <button
                type="button"
                data-testid="perm-save-btn"
                disabled={!isDirty || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink transition-opacity disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer min-h-[40px]"
              >
                {saveMutation.isPending ? (
                  <>
                    <CircleNotch size={15} className="animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <span>Guardar permisos</span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
