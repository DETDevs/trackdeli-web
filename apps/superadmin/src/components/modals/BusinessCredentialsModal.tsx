import React, { useState } from 'react';
import {
  Copy,
  Check,
  WhatsappLogo,
  Warning,
  EnvelopeSimple,
  Key,
  CheckCircle,
  Buildings,
  Plus,
  Stack,
  CircleNotch,
  ArrowRight,
} from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import { useActivateSharedCatalog } from '../../hooks/useOrganizations';
import type { CreatedBusinessSummary } from './CreateBusinessWizardModal';
import toast from 'react-hot-toast';

interface BusinessCredentialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessName: string;
  email: string;
  password?: string;
  organization?: CreatedBusinessSummary['organization'];
  catalogSync?: CreatedBusinessSummary['catalogSync'];
  warnings?: string[];
  onAddAnotherBranch?: (organizationId: string) => void;
  onGoToOrganization?: (organizationId: string) => void;
}

export const BusinessCredentialsModal: React.FC<BusinessCredentialsModalProps> = ({
  isOpen,
  onClose,
  businessName,
  email,
  password,
  organization,
  catalogSync,
  warnings = [],
  onAddAnotherBranch,
  onGoToOrganization,
}) => {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [activatedSummary, setActivatedSummary] = useState<{
    productsCopied: number;
    matchedProducts: number;
  } | null>(null);
  const activateSharedCatalogMutation = useActivateSharedCatalog();

  const hasCredentials = Boolean(email && email.trim().length > 0);
  const hasInactiveSharedCatalogWarning =
    Boolean(organization?.id) &&
    !organization?.sharedCatalogEnabled &&
    !activatedSummary &&
    warnings.some((w) => w.toLowerCase().includes('catálogo compartido'));

  const handleActivateSharedCatalog = async () => {
    if (!organization?.id) return;
    try {
      const res = await activateSharedCatalogMutation.mutateAsync({
        organizationId: organization.id,
        dryRun: false,
      });
      setActivatedSummary({
        productsCopied: res.summary.productsCopied,
        matchedProducts: res.summary.matchedProducts,
      });
    } catch {
      // Manejado por el hook con toast
    }
  };

  const copyToClipboard = (text: string, type: 'email' | 'password' | 'all') => {
    navigator.clipboard.writeText(text);
    if (type === 'email') {
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
      toast.success('Correo copiado');
    } else if (type === 'password') {
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 2000);
      toast.success('Contraseña copiada');
    } else {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
      toast.success('Mensaje copiado para WhatsApp');
    }
  };

  const getWhatsAppMessage = () => {
    const adminPanelUrl =
      (import.meta as any).env?.VITE_ADMIN_URL ||
      'https://trackdeli-web-admin.vercel.app';

    return `Hola! Tus credenciales de NEXOL POS para "${businessName}":

🌐 Panel: ${adminPanelUrl}
📧 Correo: ${email}
🔑 Contraseña: ${password || '••••••••'}

¡Ya podés ingresar y empezar!`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={organization ? 'Sucursal creada correctamente' : 'Negocio creado correctamente'}
      subtitle={
        hasCredentials
          ? `Credenciales iniciales para «${businessName}»`
          : `«${businessName}» ya está listo en NEXOL POS`
      }
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-100 text-xs">
          <CheckCircle size={16} className="text-brand-600 shrink-0" weight="fill" />
          <span>El negocio fue registrado correctamente en el sistema.</span>
        </div>

        {/* Información del grupo y sincronización de catálogo */}
        {organization && (
          <div className="p-3 rounded-xl bg-purple-50/50 border border-purple-200/80 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-gray-900 flex items-center gap-1.5">
                <Buildings size={15} className="text-purple-700 shrink-0" />
                <span>Grupo: {organization.name}</span>
              </span>
              {onGoToOrganization && (
                <button
                  type="button"
                  onClick={() => onGoToOrganization(organization.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 hover:text-purple-900 cursor-pointer shrink-0"
                >
                  <span>Ver grupo</span>
                  <ArrowRight size={12} />
                </button>
              )}
            </div>
            <p className="text-xs text-gray-600">
              {organization.created
                ? 'Se creó el grupo y el dueño ya puede administrar sus sucursales.'
                : 'El dueño del grupo ya puede ver esta sucursal desde su selector.'}
            </p>
            {catalogSync?.synced && (
              <p className="text-xs text-emerald-800 font-medium">
                Catálogo sincronizado: {catalogSync.productsCopied}{' '}
                {catalogSync.productsCopied === 1 ? 'producto copiado' : 'productos copiados'}{' '}
                con stock en 0.
              </p>
            )}
            {activatedSummary && (
              <p className="text-xs text-emerald-800 font-medium">
                Catálogo compartido activado: {activatedSummary.matchedProducts} vinculados y{' '}
                {activatedSummary.productsCopied} copiados con stock en 0.
              </p>
            )}
          </div>
        )}

        {/* Avisos del API (ej. catálogo compartido inactivo) */}
        {warnings.length > 0 && !activatedSummary && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <Warning size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                {warnings.map((w, idx) => (
                  <p key={idx} className="text-xs text-amber-900 leading-relaxed">
                    {w}
                  </p>
                ))}
              </div>
            </div>

            {hasInactiveSharedCatalogWarning && organization?.id && (
              <button
                type="button"
                onClick={handleActivateSharedCatalog}
                disabled={activateSharedCatalogMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {activateSharedCatalogMutation.isPending ? (
                  <>
                    <CircleNotch size={14} className="animate-spin" />
                    <span>Activando catálogo compartido...</span>
                  </>
                ) : (
                  <>
                    <Stack size={14} weight="bold" />
                    <span>Activar catálogo compartido y copiar</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {hasCredentials ? (
          <>
            <p className="text-xs text-gray-600">
              Compartí estas credenciales de acceso con el encargado del negocio:
            </p>

            <div className="p-3 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
              <span className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1.5">
                <EnvelopeSimple size={13} className="text-gray-400" />
                <span>Correo</span>
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-medium text-gray-900 select-all truncate">
                  {email}
                </span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(email, 'email')}
                  className="p-1.5 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-gray-900 transition-colors shrink-0 cursor-pointer"
                  title="Copiar correo"
                >
                  {copiedEmail ? <Check size={14} className="text-brand-600" /> : <Copy size={14} />}
                </button>
              </div>
            </div>

            {password && (
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                <span className="text-xs font-medium text-gray-500 uppercase flex items-center gap-1.5">
                  <Key size={13} className="text-gray-400" />
                  <span>Contraseña temporal</span>
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-medium text-gray-900 select-all">
                    {password}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(password, 'password')}
                    className="p-1.5 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-gray-900 transition-colors shrink-0 cursor-pointer"
                    title="Copiar contraseña"
                  >
                    {copiedPassword ? <Check size={14} className="text-brand-600" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            )}

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-100/80 flex items-start gap-2.5 text-xs text-amber-900">
              <Warning size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800 leading-relaxed">
                <span className="font-semibold">Importante:</span> esta contraseña temporal solo se muestra una vez. Guardala o enviala antes de cerrar esta ventana.
              </p>
            </div>
          </>
        ) : (
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-600">
            No se generó una contraseña nueva porque el acceso quedó asignado a usuarios existentes del grupo.
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-gray-100">
          {hasCredentials && (
            <button
              type="button"
              onClick={() => copyToClipboard(getWhatsAppMessage(), 'all')}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium transition-colors shadow-xs cursor-pointer"
            >
              {copiedAll ? (
                <>
                  <Check size={16} />
                  <span>¡Copiado al portapapeles!</span>
                </>
              ) : (
                <>
                  <WhatsappLogo size={16} weight="fill" />
                  <span>Copiar todo para WhatsApp</span>
                </>
              )}
            </button>
          )}

          {organization?.id && onAddAnotherBranch && (
            <button
              type="button"
              onClick={() => onAddAnotherBranch(organization.id)}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus size={15} weight="bold" />
              <span>Agregar otra sucursal</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </Modal>
  );
};
