import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CaretDown, Check, Storefront, CircleNotch } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import { getCashRegisterStatus, type CashRegisterStatusResponse } from 'api-client';
import { useAuthStore, type Branch } from '../../store/auth.store';
import { usePosCartStore } from '../../store/posCart.store';
import { useNotificationCenterStore } from '../../store/notificationCenter.store';
import { useMapStore } from '../../store/map.store';
import { getStoredWebDeviceHeaders } from '../../hooks/usePosWebDevice';

interface BranchSelectorProps {
  isMobile?: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  ENCARGADO: 'Encargado',
  CAJERO: 'Cajero',
  VENDEDOR: 'Vendedor',
  PREVENTISTA: 'Preventista',
  REPARTIDOR: 'Repartidor',
  SUPERADMIN: 'Super Admin',
};

function getBranchRoleLabel(branch: Branch): string {
  if (branch.isOwner) return 'Dueño';
  const roleKey = String(branch.role || '').toUpperCase();
  return ROLE_LABELS[roleKey] || 'Encargado';
}

function clearBranchScopedSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (!k || k === 'branch_revoked_notice') continue;
      keysToRemove.push(k);
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignorar errores de acceso a sessionStorage
  }
}

export const BranchSelector: React.FC<BranchSelectorProps> = ({ isMobile = false }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, branches, switchBranch } = useAuthStore();
  const [isOpen, setIsOpen] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Solo debe mostrarse si hay más de una sucursal
  if (!branches || branches.length <= 1) {
    return null;
  }

  const activeBranch = branches.find((b) => b.id === user?.businessId) || branches[0];

  const hasOpenWebShiftInThisBrowser = async (): Promise<boolean> => {
    if (!user?.businessId || !user?.id) return false;
    const deviceHeaders = getStoredWebDeviceHeaders(user.businessId);
    const ownShiftKey = `trackdeli_own_web_shift_${user.businessId}_${user.id}`;
    let ownShiftId: string | null = null;
    try {
      ownShiftId = localStorage.getItem(ownShiftKey);
    } catch {
      ownShiftId = null;
    }

    let statusData = queryClient.getQueryData<CashRegisterStatusResponse>([
      'pos',
      'cash-register',
      'status',
      user.businessId,
      user.id,
    ]);

    // Confirmar con el servidor cuando hay dispositivo web o estado abierto en caché
    if (deviceHeaders || ownShiftId || statusData?.isOpen) {
      try {
        statusData = await getCashRegisterStatus(undefined, deviceHeaders);
      } catch {
        // Si falla (ej. sucursal sin POS o sin permisos de caja), usar lo conocido
      }
    }

    if (!statusData?.isOpen) {
      if (ownShiftId) {
        try {
          localStorage.removeItem(ownShiftKey);
        } catch {}
      }
      return false;
    }

    const browserDeviceId = deviceHeaders?.['X-Device-Id'] || null;
    const matchesOwnShift = Boolean(ownShiftId && statusData.shiftId === ownShiftId);
    const matchesBrowserDevice = Boolean(
      browserDeviceId &&
        (statusData.shift?.deviceId === browserDeviceId ||
          statusData.shift?.registerSource === 'WEB'),
    );

    return matchesOwnShift || matchesBrowserDevice;
  };

  const handleSelectBranch = async (targetBranch: Branch) => {
    if (targetBranch.id === user?.businessId || isSwitching) {
      setIsOpen(false);
      return;
    }

    setIsOpen(false);
    setIsSwitching(true);

    try {
      // 1. Verificar turno de caja web abierto en este navegador
      const shiftOpenHere = await hasOpenWebShiftInThisBrowser();
      if (shiftOpenHere) {
        toast.error('Cerrá el turno de caja antes de cambiar de sucursal.', {
          duration: 4000,
          position: 'top-center',
        });
        return;
      }

      // 2. Confirmar si el carrito tiene productos
      const cartItems = usePosCartStore.getState().items;
      if (cartItems.length > 0) {
        const confirmed = window.confirm(
          'Tenés productos en el carrito. Si cambiás de sucursal se va a vaciar. ¿Querés continuar?',
        );
        if (!confirmed) {
          return;
        }
      }

      // 3. Cancelar peticiones en vuelo y cambiar de sucursal
      await queryClient.cancelQueries();
      await switchBranch(targetBranch.id);

      // 4. Limpiar todo el estado y caché de la sucursal anterior en orden
      await queryClient.cancelQueries();
      queryClient.clear();
      usePosCartStore.getState().clearCart();
      useNotificationCenterStore.getState().reset();
      useMapStore.getState().clear();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('trackdeli:branch_switched'));
      }
      clearBranchScopedSessionStorage();

      // 5. Redirigir al inicio del Admin
      navigate('/');
      toast.success(`Estás en la sucursal ${targetBranch.name}`, {
        duration: 3500,
        position: 'top-center',
      });
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const status = err?.response?.status;
      if (status === 403 || code === 'BRANCH_ACCESS_DENIED') {
        toast.error('Acceso denegado a esta sucursal. Tu usuario no tiene permisos asignados.');
      } else {
        toast.error(
          err?.response?.data?.message || 'Error al cambiar de sucursal. Intentá nuevamente.',
        );
      }
    } finally {
      setIsSwitching(false);
    }
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <button
        type="button"
        disabled={isSwitching}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`flex items-center gap-1.5 rounded-lg font-medium transition-colors cursor-pointer border select-none ${
          isMobile
            ? 'px-2 py-1 text-xs bg-nx-surface-2 border-nx-border-strong text-nx-ink max-w-[160px]'
            : 'px-2.5 py-1 text-xs bg-nx-surface-2 hover:bg-nx-border border-nx-border text-nx-ink max-w-[220px]'
        }`}
        title={`Sucursal activa: ${activeBranch.name}`}
      >
        <Storefront size={14} className="text-nx-ink-2 shrink-0" />
        <span className="truncate">{activeBranch.name}</span>
        {isSwitching ? (
          <CircleNotch size={12} className="animate-spin text-nx-ink-2 shrink-0" />
        ) : (
          <CaretDown
            size={12}
            className={`text-nx-ink-2 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Sucursales disponibles"
          className="absolute right-0 sm:left-0 sm:right-auto mt-1.5 w-64 rounded-xl bg-nx-surface shadow-lg border border-nx-border-strong py-1.5 z-50 text-xs focus:outline-none animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3 py-1.5 border-b border-nx-border text-xs font-semibold text-nx-ink-2">
            Sucursales disponibles
          </div>
          <div className="max-h-64 overflow-y-auto py-1">
            {branches.map((b) => {
              const isSelected = b.id === user?.businessId;
              const branchRoleText = getBranchRoleLabel(b);
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectBranch(b)}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-nx-surface-2 transition-colors cursor-pointer ${
                    isSelected ? 'bg-nx-surface-2/90' : ''
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <Storefront
                      size={15}
                      className={`mt-0.5 shrink-0 ${
                        isSelected ? 'text-nx-ink' : 'text-nx-ink-3'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`truncate text-xs ${
                            isSelected ? 'font-semibold text-nx-ink' : 'font-medium text-nx-ink'
                          }`}
                        >
                          {b.name}
                        </span>
                        {b.isPrimary && (
                          <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 shrink-0">
                            Principal
                          </span>
                        )}
                      </div>
                      <span className="block text-xs text-nx-ink-2 font-normal">
                        {branchRoleText}
                      </span>
                    </div>
                  </div>
                  {isSelected && <Check size={15} weight="bold" className="text-nx-ink shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
