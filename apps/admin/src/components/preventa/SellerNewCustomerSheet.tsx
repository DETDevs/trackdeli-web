import React, { useEffect, useState } from 'react';
import {
  X,
  Crosshair,
  CircleNotch,
  WarningCircle,
  MapPin,
  CheckCircle,
  ShoppingCartSimple,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import { createPreventaCustomer, type PreventaCustomer } from 'api-client';
import { extractPreventaApiError } from '../../utils/preventaFormatters';

interface SellerNewCustomerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (created: PreventaCustomer) => void;
  onStartOrder?: (created: PreventaCustomer) => void;
}

export const SellerNewCustomerSheet: React.FC<SellerNewCustomerSheetProps> = ({
  isOpen,
  onClose,
  onCreated,
  onStartOrder,
}) => {
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdCustomer, setCreatedCustomer] = useState<PreventaCustomer | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setContactName('');
    setPhone('');
    setWhatsapp('');
    setAddress('');
    setReference('');
    setLatitude(null);
    setLongitude(null);
    setErrorMsg(null);
    setIsSubmitting(false);
    setIsLocating(false);
    setCreatedCustomer(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUseMyLocation = () => {
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Tu navegador no permite capturar la ubicación.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude);
        setLongitude(pos.coords.longitude);
        setIsLocating(false);
        toast.success('Ubicación capturada');
      },
      () => {
        setIsLocating(false);
        setErrorMsg(
          'No pudimos obtener tu ubicación. Verificá los permisos de GPS en tu navegador.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Escribí el nombre del negocio.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createPreventaCustomer({
        name: cleanName,
        contactName: contactName.trim() || null,
        phone: phone.trim() || null,
        whatsapp: whatsapp.trim() || null,
        address: address.trim() || null,
        reference: reference.trim() || null,
        latitude,
        longitude,
      });
      onCreated(created);
      if (onStartOrder) {
        setCreatedCustomer(created);
      } else {
        toast.success('Listo. Tu encargado lo va a revisar.');
        onClose();
      }
    } catch (err: any) {
      const msg = extractPreventaApiError(err, 'No se pudo guardar el cliente nuevo.');
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Cliente nuevo"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3.5 border-b border-gray-100 flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Cliente nuevo</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Cargá los datos básicos; tu encargado le asigna ruta y crédito
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {createdCustomer ? (
          <div className="p-5 space-y-4 text-center pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle size={28} weight="fill" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-gray-900">{createdCustomer.name}</p>
              <p className="text-xs text-gray-600 leading-relaxed">
                Listo. Tu encargado lo va a revisar. Ya podés levantarle un pedido si lo necesitás.
              </p>
            </div>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => onStartOrder?.(createdCustomer)}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShoppingCartSimple size={18} weight="bold" />
                <span>Levantarle pedido ahora</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold cursor-pointer"
              >
                Volver a mi ruta
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto p-4 space-y-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="snc-name" className="block text-xs font-medium text-gray-700 mb-1">
              Nombre del negocio *
            </label>
            <input
              id="snc-name"
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej.: Pulpería El Progreso"
              className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="snc-contact" className="block text-xs font-medium text-gray-700 mb-1">
              Contacto
            </label>
            <input
              id="snc-contact"
              type="text"
              maxLength={120}
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Ej.: Doña Marta"
              className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="snc-phone" className="block text-xs font-medium text-gray-700 mb-1">
                Teléfono
              </label>
              <input
                id="snc-phone"
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="8888-2222"
                className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
              />
            </div>

            <div>
              <label
                htmlFor="snc-whatsapp"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                WhatsApp
              </label>
              <input
                id="snc-whatsapp"
                type="tel"
                maxLength={30}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="8888-2222"
                className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
              />
            </div>
          </div>

          <div>
            <label htmlFor="snc-address" className="block text-xs font-medium text-gray-700 mb-1">
              Dirección
            </label>
            <input
              id="snc-address"
              type="text"
              maxLength={300}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Ej.: De la iglesia 1 cuadra al sur"
              className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
            />
          </div>

          <div>
            <label
              htmlFor="snc-reference"
              className="block text-xs font-medium text-gray-700 mb-1"
            >
              Referencia
            </label>
            <input
              id="snc-reference"
              type="text"
              maxLength={300}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Ej.: Casa esquinera amarilla"
              className="w-full min-h-[44px] px-3 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:border-gray-900"
            />
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={isLocating}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-semibold text-gray-800 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLocating ? (
                <CircleNotch size={16} className="animate-spin" />
              ) : (
                <Crosshair size={16} weight="bold" />
              )}
              <span>Usar mi ubicación</span>
            </button>

            {latitude !== null && longitude !== null && (
              <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                <MapPin size={14} weight="fill" />
                <span>
                  Ubicación guardada: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                </span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[48px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting && <CircleNotch size={16} className="animate-spin" />}
              <span>Guardar cliente</span>
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};
