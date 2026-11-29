import React, { useEffect, useState } from 'react';
import {
  X,
  CircleNotch,
  WarningCircle,
  MapPin,
  MapTrifold,
  Keyboard,
  Check,
  CheckCircle,
} from '@phosphor-icons/react';
import { PinPicker } from 'map';
import toast from 'react-hot-toast';
import {
  createPreventaCustomer,
  updatePreventaCustomer,
  approvePreventaCustomer,
  type PreventaCustomer,
  type PreventaRoute,
  type RouteSeller,
  type PreventaPriceTier,
  type PreventaPaymentCondition,
} from 'api-client';
import { extractPreventaApiError } from '../../utils/preventaFormatters';

export interface PreventaCustomerModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit' | 'approve';
  customer: PreventaCustomer | null;
  routes: PreventaRoute[];
  sellers: RouteSeller[];
  hasCarteraCobro: boolean;
  onClose: () => void;
  onSaved: (customer: PreventaCustomer) => void;
}

export const PreventaCustomerModal: React.FC<PreventaCustomerModalProps> = ({
  isOpen,
  mode,
  customer,
  routes,
  sellers,
  hasCarteraCobro,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [ruc, setRuc] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  const [address, setAddress] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [department, setDepartment] = useState('');
  const [reference, setReference] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationMode, setLocationMode] = useState<'text' | 'map'>('text');

  const [routeId, setRouteId] = useState('');
  const [assignedSellerId, setAssignedSellerId] = useState('');

  const [priceTier, setPriceTier] = useState<PreventaPriceTier>('RETAIL');
  const [paymentCondition, setPaymentCondition] = useState<PreventaPaymentCondition>('CONTADO');
  const [creditLimit, setCreditLimit] = useState('');
  const [creditTermDays, setCreditTermDays] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setIsSubmitting(false);

    if (customer) {
      setName(customer.name || '');
      setContactName(customer.contactName || '');
      setPhone(customer.phone || '');
      setWhatsapp(customer.whatsapp || '');
      setRuc(customer.ruc || '');
      setEmail(customer.email || '');
      setNotes(customer.notes || '');

      setAddress(customer.address || customer.lastAddressText || '');
      setMunicipality(customer.municipality || '');
      setDepartment(customer.department || '');
      setReference(customer.reference || customer.deliveryReference || '');
      setLatitude(customer.latitude ?? null);
      setLongitude(customer.longitude ?? null);
      setLocationMode('text');

      setRouteId(customer.routeId || '');
      setAssignedSellerId(customer.assignedSellerId || '');

      setPriceTier(customer.priceTier === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL');
      setPaymentCondition(customer.paymentCondition === 'CREDITO' ? 'CREDITO' : 'CONTADO');
      setCreditLimit(
        customer.creditLimit !== null && customer.creditLimit !== undefined
          ? String(customer.creditLimit)
          : '',
      );
      setCreditTermDays(
        customer.creditTermDays !== null && customer.creditTermDays !== undefined
          ? String(customer.creditTermDays)
          : '',
      );
    } else {
      setName('');
      setContactName('');
      setPhone('');
      setWhatsapp('');
      setRuc('');
      setEmail('');
      setNotes('');
      setAddress('');
      setMunicipality('');
      setDepartment('');
      setReference('');
      setLatitude(null);
      setLongitude(null);
      setLocationMode('text');
      setRouteId('');
      setAssignedSellerId('');
      setPriceTier('RETAIL');
      setPaymentCondition('CONTADO');
      setCreditLimit('');
      setCreditTermDays('');
    }
  }, [isOpen, customer, mode]);

  if (!isOpen) return null;

  const activeRoutes = routes.filter((r) => r.isActive);
  const activeSellers = sellers.filter((s) => s.isActive);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('El nombre del negocio o cliente es obligatorio.');
      return;
    }

    let parsedLimit: number | null = null;
    if (hasCarteraCobro && creditLimit.trim() !== '') {
      const n = Number(creditLimit);
      if (!Number.isFinite(n) || n < 0) {
        setErrorMsg('El límite de crédito debe ser un número mayor o igual a 0.');
        return;
      }
      parsedLimit = n;
    }

    let parsedDays: number | null = null;
    if (hasCarteraCobro && creditTermDays.trim() !== '') {
      const n = parseInt(creditTermDays, 10);
      if (!Number.isInteger(n) || n < 0 || n > 365) {
        setErrorMsg('El plazo en días debe estar entre 0 y 365.');
        return;
      }
      parsedDays = n;
    }

    const basePayload = {
      name: cleanName,
      contactName: contactName.trim() || null,
      phone: phone.trim() || null,
      whatsapp: whatsapp.trim() || null,
      ruc: ruc.trim() || null,
      email: email.trim() || null,
      notes: notes.trim() || null,
      address: address.trim() || null,
      municipality: municipality.trim() || null,
      department: department.trim() || null,
      reference: reference.trim() || null,
      latitude,
      longitude,
      routeId: routeId || null,
      assignedSellerId: routeId ? undefined : assignedSellerId || null,
      priceTier,
      ...(hasCarteraCobro
        ? {
            paymentCondition,
            creditLimit: parsedLimit,
            creditTermDays: parsedDays,
          }
        : {}),
    };

    setIsSubmitting(true);
    try {
      let saved: PreventaCustomer;
      if (mode === 'create') {
        saved = await createPreventaCustomer(basePayload);
        toast.success('Cliente creado correctamente');
      } else if (mode === 'approve' && customer) {
        await updatePreventaCustomer(customer.id, basePayload);
        saved = await approvePreventaCustomer(customer.id, {
          routeId: routeId || null,
          assignedSellerId: routeId ? undefined : assignedSellerId || null,
          priceTier,
          ...(hasCarteraCobro
            ? {
                paymentCondition,
                creditLimit: parsedLimit,
                creditTermDays: parsedDays,
              }
            : {}),
        });
        toast.success('Cliente revisado y aprobado');
      } else if (customer) {
        saved = await updatePreventaCustomer(customer.id, basePayload);
        toast.success('Cliente actualizado correctamente');
      } else {
        return;
      }
      onSaved(saved);
    } catch (err: any) {
      const msg = extractPreventaApiError(err, 'No se pudo guardar el cliente.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const title =
    mode === 'create'
      ? 'Nuevo cliente de preventa'
      : mode === 'approve'
        ? 'Revisar y aprobar cliente'
        : 'Editar cliente';

  const subtitle =
    mode === 'approve'
      ? 'Revisá los datos que cargó el vendedor, asignale una ruta y aprobá el alta.'
      : 'Completá los datos del negocio, ubicación, ruta y condiciones de venta.';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-gray-200 shadow-2xl overflow-hidden">
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-semibold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Formulario con scroll */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'approve' && customer && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
              <CheckCircle size={16} weight="fill" className="text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Este cliente fue registrado en ruta
                {customer.effectiveSellerName ? ` por ${customer.effectiveSellerName}` : ''}. Al
                aprobarlo dejará de aparecer en &ldquo;Nuevos por revisar&rdquo;.
              </p>
            </div>
          )}

          {/* 1. Datos del negocio */}
          <section className="space-y-3">
            <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2">
              Datos del negocio
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="pc-name"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Nombre del negocio *
                </label>
                <input
                  id="pc-name"
                  type="text"
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej.: Pulpería La Bendición"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="pc-contact"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Persona de contacto
                </label>
                <input
                  id="pc-contact"
                  type="text"
                  maxLength={120}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Ej.: Doña Rosa"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label htmlFor="pc-ruc" className="block text-xs font-medium text-gray-700 mb-1">
                  RUC o cédula
                </label>
                <input
                  id="pc-ruc"
                  type="text"
                  maxLength={30}
                  value={ruc}
                  onChange={(e) => setRuc(e.target.value)}
                  placeholder="Ej.: 001-010185-0001A"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pc-phone"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Teléfono
                </label>
                <input
                  id="pc-phone"
                  type="tel"
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej.: 8888-1111"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pc-whatsapp"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  WhatsApp
                </label>
                <input
                  id="pc-whatsapp"
                  type="tel"
                  maxLength={30}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="Ej.: 8888-1111"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>
            </div>
          </section>

          {/* 2. Ubicación */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-2">
              <h4 className="text-sm font-semibold text-gray-900">Ubicación</h4>
              <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLocationMode('text')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    locationMode === 'text'
                      ? 'bg-white text-gray-900 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Keyboard size={13} />
                  <span>Manual</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLocationMode('map')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    locationMode === 'map'
                      ? 'bg-white text-gray-900 shadow-2xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <MapTrifold size={13} />
                  <span>Pin en mapa</span>
                </button>
              </div>
            </div>

            {locationMode === 'map' && (
              <div className="space-y-2">
                <p className="text-xs text-gray-500">
                  Mové el pin para ubicar el negocio y confirmá la posición en el mapa.
                </p>
                <PinPicker
                  mapboxToken={(import.meta as any).env.VITE_MAPBOX_TOKEN}
                  initialLat={latitude ?? 12.1328}
                  initialLng={longitude ?? -86.2504}
                  onConfirm={(newLat, newLng, addr) => {
                    setLatitude(newLat);
                    setLongitude(newLng);
                    if (addr) setAddress(addr);
                    toast.success('Ubicación fijada en el mapa');
                  }}
                />
              </div>
            )}

            {latitude !== null && longitude !== null && (
              <div className="text-xs text-gray-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <MapPin size={14} weight="fill" className="text-emerald-600 shrink-0" />
                  <span>
                    GPS guardado: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold shrink-0">
                  <Check size={12} weight="bold" /> Listo
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="pc-address"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Dirección
                </label>
                <input
                  id="pc-address"
                  type="text"
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ej.: Del parque central 2 cuadras al norte"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pc-municipality"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Municipio
                </label>
                <input
                  id="pc-municipality"
                  type="text"
                  maxLength={100}
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                  placeholder="Ej.: Managua"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div>
                <label
                  htmlFor="pc-department"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Departamento
                </label>
                <input
                  id="pc-department"
                  type="text"
                  maxLength={100}
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Ej.: Managua"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="pc-reference"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Punto de referencia
                </label>
                <input
                  id="pc-reference"
                  type="text"
                  maxLength={300}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ej.: Portón verde esquina opuesta a la escuela"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                />
              </div>
            </div>
          </section>

          {/* 3. Ruta */}
          <section className="space-y-3">
            <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2">
              Ruta
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="pc-route"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Ruta asignada
                </label>
                <select
                  id="pc-route"
                  value={routeId}
                  onChange={(e) => setRouteId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900"
                >
                  <option value="">Sin ruta asignada</option>
                  {activeRoutes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.sellerName ? ` · ${r.sellerName}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {!routeId && (
                <div>
                  <label
                    htmlFor="pc-seller"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    Vendedor asignado (sin ruta)
                  </label>
                  <select
                    id="pc-seller"
                    value={assignedSellerId}
                    onChange={(e) => setAssignedSellerId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900"
                  >
                    <option value="">Sin vendedor</option>
                    {activeSellers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {/* 4. Venta y crédito (bloque de crédito solo con Finanzas activa) */}
          {hasCarteraCobro ? (
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2">
                Venta y crédito
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Tipo de precio
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'RETAIL', label: 'Detalle' },
                        { id: 'WHOLESALE', label: 'Mayor' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPriceTier(opt.id)}
                        className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          priceTier === opt.id
                            ? 'bg-gray-900 text-white border-gray-900'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Condición de pago
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'CONTADO', label: 'Contado' },
                        { id: 'CREDITO', label: 'Crédito' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaymentCondition(opt.id)}
                        className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          paymentCondition === opt.id
                            ? 'bg-gray-900 text-white border-gray-900'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pc-credit-limit"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    Límite de crédito (C$)
                  </label>
                  <input
                    id="pc-credit-limit"
                    type="number"
                    min={0}
                    step="0.01"
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="Sin límite"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pc-credit-days"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    Plazo en días
                  </label>
                  <input
                    id="pc-credit-days"
                    type="number"
                    min={0}
                    max={365}
                    value={creditTermDays}
                    onChange={(e) => setCreditTermDays(e.target.value)}
                    placeholder="Ej.: 15"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2">
                Tipo de precio
              </h4>
              <div className="grid grid-cols-2 gap-2 max-w-xs">
                {(
                  [
                    { id: 'RETAIL', label: 'Detalle' },
                    { id: 'WHOLESALE', label: 'Mayor' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPriceTier(opt.id)}
                    className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      priceTier === opt.id
                        ? 'bg-gray-900 text-white border-gray-900'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Notas opcionales */}
          <div>
            <label htmlFor="pc-notes" className="block text-xs font-medium text-gray-700 mb-1">
              Notas (opcional)
            </label>
            <textarea
              id="pc-notes"
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Horario de atención, indicaciones de entrega…"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900 resize-none"
            />
          </div>

          {/* Acciones */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
            >
              {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
              <span>
                {mode === 'approve'
                  ? 'Aprobar cliente'
                  : mode === 'create'
                    ? 'Guardar cliente'
                    : 'Guardar cambios'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
