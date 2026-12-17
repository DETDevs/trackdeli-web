import React from "react";
import {
  CurrencyDollar,
  Plus,
  Trash,
  WarningCircle,
  Stack,
  Wrench,
} from "@phosphor-icons/react";
import type {
  PosProductItem,
  PosRecipeComponentItem,
  ServiceKind,
  ComponentsPricingMode,
  ComboPricingMode,
} from "api-client";
import { formatCurrency } from "../../../utils/formatters";

export interface ServiceComboSummaryView {
  customerPrice: number | null;
  componentsPriceSum: number;
  componentsCost: number | null;
  estimatedProfit: number | null;
  belowCost: boolean;
  showCostData: boolean;
  isEstimate: boolean;
}

interface ServiceComboSectionProps {
  serviceKind: ServiceKind;
  currency: string;
  isReadOnly: boolean;
  // Service pricing
  laborPrice: string;
  onChangeLaborPrice: (val: string) => void;
  componentsPricing: ComponentsPricingMode;
  onChangeComponentsPricing: (mode: ComponentsPricingMode) => void;
  // Combo pricing
  comboPricingMode: ComboPricingMode;
  onChangeComboPricingMode: (mode: ComboPricingMode) => void;
  price: string;
  onChangePrice: (val: string) => void;
  // Shared catalog (ONLY Combo/FIXED; never Service)
  isSharedCatalogContext: boolean;
  priceOverridden: boolean;
  onChangePriceOverridden: (val: boolean) => void;
  // Components
  components: PosRecipeComponentItem[];
  stockedCandidates: PosProductItem[];
  catalogCandidates: PosProductItem[];
  selectedCandidateId: string;
  onChangeSelectedCandidateId: (id: string) => void;
  candidateQty: string;
  onChangeCandidateQty: (val: string) => void;
  onAddComponent: () => void;
  onRemoveComponent: (productId: string) => void;
  onUpdateComponentQty: (productId: string, val: string) => void;
  componentError: string | null;
  // Taxes & discounts
  taxEnabled: boolean;
  taxRate: number;
  taxable: boolean;
  onChangeTaxable: (val: boolean) => void;
  allowDiscount: boolean;
  onChangeAllowDiscount: (val: boolean) => void;
  promoEnabled: boolean;
  onChangePromoEnabled: (val: boolean) => void;
  promoDiscountPct: string;
  onChangePromoDiscountPct: (val: string) => void;
  // Legacy wholesale (only shown on Service/Combo if the item already had wholesale saved)
  showLegacyWholesale: boolean;
  wholesaleEnabledLocal: boolean;
  onChangeWholesaleEnabled: (val: boolean) => void;
  wholesalePrice: string;
  onChangeWholesalePrice: (val: string) => void;
  wholesaleMinQty: string;
  onChangeWholesaleMinQty: (val: string) => void;
  // Summary & errors
  summary: ServiceComboSummaryView;
  fieldErrors: Record<string, string>;
}

export const ServiceComboSection: React.FC<ServiceComboSectionProps> = ({
  serviceKind,
  currency,
  isReadOnly,
  laborPrice,
  onChangeLaborPrice,
  componentsPricing,
  onChangeComponentsPricing,
  comboPricingMode,
  onChangeComboPricingMode,
  price,
  onChangePrice,
  isSharedCatalogContext,
  priceOverridden,
  onChangePriceOverridden,
  components,
  stockedCandidates,
  catalogCandidates,
  selectedCandidateId,
  onChangeSelectedCandidateId,
  candidateQty,
  onChangeCandidateQty,
  onAddComponent,
  onRemoveComponent,
  onUpdateComponentQty,
  componentError,
  taxEnabled,
  taxRate,
  taxable,
  onChangeTaxable,
  allowDiscount,
  onChangeAllowDiscount,
  promoEnabled,
  onChangePromoEnabled,
  promoDiscountPct,
  onChangePromoDiscountPct,
  showLegacyWholesale,
  wholesaleEnabledLocal,
  onChangeWholesaleEnabled,
  wholesalePrice,
  onChangeWholesalePrice,
  wholesaleMinQty,
  onChangeWholesaleMinQty,
  summary,
  fieldErrors,
}) => {
  const isCombo = serviceKind === "COMBO";
  const selectedCandidate = catalogCandidates.find(
    (p) => p.id === selectedCandidateId,
  );
  const showComponentCostCol = summary.showCostData && !isReadOnly;

  const renderComponentsBlock = () => (
    <section className="rounded-2xl border border-purple-200/80 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/30 p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-purple-950 dark:text-purple-200 uppercase tracking-wider flex items-center gap-1.5">
            <Stack size={15} className="text-purple-700 dark:text-purple-300" />
            <span>
              {isCombo
                ? "Productos del combo"
                : "Insumos que se descuentan del inventario (opcional)"}
            </span>
          </h4>
          <p className="text-xs text-purple-800/85 dark:text-purple-200/90 mt-0.5">
            {isCombo
              ? "Agregá los productos que forman el combo (al menos 1). Se descuentan del inventario al vender."
              : "Si este servicio consume productos del inventario (por ejemplo, repuestos o insumos), agregalos acá."}
          </p>
        </div>
        {components.length > 0 && (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 shrink-0">
            {components.length}{" "}
            {components.length === 1
              ? isCombo
                ? "producto"
                : "insumo"
              : isCombo
                ? "productos"
                : "insumos"}
          </span>
        )}
      </div>

      {!isReadOnly && (
        <div className="bg-nx-surface p-3 rounded-xl border border-purple-200/80 dark:border-purple-800/60 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-nx-ink mb-1">
                {isCombo
                  ? "Buscar producto del inventario"
                  : "Buscar insumo (solo con control de existencia)"}
              </label>
              <select
                aria-label={
                  isCombo
                    ? "Seleccionar producto del combo"
                    : "Seleccionar insumo del servicio"
                }
                value={selectedCandidateId}
                onChange={(e) => onChangeSelectedCandidateId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
              >
                <option value="">
                  {isCombo
                    ? "Seleccioná un producto..."
                    : "Seleccioná un insumo o producto..."}
                </option>
                {stockedCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — Stock: {Number(Number(c.stock || 0).toFixed(3))}{" "}
                    {c.unit || "UND"} ·{" "}
                    {formatCurrency(Number(c.price || 0), currency)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-nx-ink mb-1">
                Cantidad{" "}
                {selectedCandidate && (
                  <span className="text-purple-700 dark:text-purple-300 font-mono">
                    ({selectedCandidate.unit || "UND"})
                  </span>
                )}
              </label>
              <input
                type="number"
                step={selectedCandidate?.unit === "UND" ? "1" : "0.001"}
                min={selectedCandidate?.unit === "UND" ? "1" : "0.001"}
                value={candidateQty}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onChangeCandidateQty(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onAddComponent();
                  }
                }}
                placeholder="1"
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="button"
                onClick={onAddComponent}
                className="w-full h-11 px-3 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          {(componentError || fieldErrors.recipeComponents) && (
            <p className="text-xs text-red-700 dark:text-red-300 font-medium">
              {componentError || fieldErrors.recipeComponents}
            </p>
          )}
        </div>
      )}

      {components.length === 0 ? (
        <div className="text-center py-3 px-4 bg-nx-surface/70 border border-dashed border-purple-200 dark:border-purple-800/60 rounded-xl text-purple-800 dark:text-purple-200 text-xs">
          {isCombo
            ? "Todavía no agregaste productos. Un combo necesita al menos un producto."
            : "Sin insumos agregados. Si este servicio es solo mano de obra, podés guardarlo así."}
        </div>
      ) : (
        <div className="bg-nx-surface rounded-xl border border-purple-200/80 dark:border-purple-800/60 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-purple-50/70 dark:bg-purple-950/40 border-b border-purple-100 dark:border-purple-800/60 text-purple-950 dark:text-purple-200 font-semibold">
              <tr>
                <th className="py-2 px-3">
                  {isCombo ? "Producto" : "Insumo"}
                </th>
                <th className="py-2 px-2 text-center">Stock</th>
                {showComponentCostCol && (
                  <th className="py-2 px-2 text-right">Costo u.</th>
                )}
                <th className="py-2 px-2 text-right">Precio u.</th>
                <th className="py-2 px-3 text-right">Cantidad</th>
                <th className="py-2 px-3 text-right">Subtotal</th>
                {!isReadOnly && <th className="py-2 px-2 text-center w-9" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-nx-border">
              {components.map((comp) => {
                const isCompUnd = (comp.unit || "UND") === "UND";
                const catMatch = catalogCandidates.find(
                  (p) => p.id === comp.productId,
                );
                const unitCost =
                  comp.cost !== undefined
                    ? comp.cost
                    : catMatch?.cost != null
                      ? Number(catMatch.cost)
                      : null;
                const unitPrice =
                  comp.price !== undefined
                    ? Number(comp.price)
                    : catMatch
                      ? Number(catMatch.price || 0)
                      : 0;
                const lineRetailSubtotal =
                  Math.round(Number(comp.quantity || 0) * unitPrice * 100) /
                  100;

                return (
                  <tr
                    key={comp.productId}
                    className="hover:bg-purple-50/30 dark:hover:bg-purple-950/40"
                  >
                    <td className="py-2 px-3 font-semibold text-nx-ink">
                      {comp.name}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-nx-ink-2">
                      {Number(Number(comp.currentStock || 0).toFixed(3))}{" "}
                      {comp.unit || "UND"}
                    </td>
                    {showComponentCostCol && (
                      <td className="py-2 px-2 text-right font-mono text-nx-ink-2">
                        {unitCost !== null && unitCost !== undefined
                          ? formatCurrency(Number(unitCost), currency)
                          : "—"}
                      </td>
                    )}
                    <td className="py-2 px-2 text-right font-mono text-nx-ink-2 font-medium">
                      {formatCurrency(unitPrice, currency)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {isReadOnly ? (
                        <span className="font-semibold font-mono text-nx-ink">
                          {Number(Number(comp.quantity).toFixed(3))}{" "}
                          {comp.unit || "UND"}
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <input
                            type="number"
                            step={isCompUnd ? "1" : "0.001"}
                            min={isCompUnd ? "1" : "0.001"}
                            value={comp.quantity}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) =>
                              onUpdateComponentQty(
                                comp.productId,
                                e.target.value,
                              )
                            }
                            className="w-16 border border-nx-border-strong rounded-lg px-2 py-1 text-xs font-mono text-right bg-nx-surface text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                          <span className="font-mono text-nx-ink-2 text-xs">
                            {comp.unit || "UND"}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-nx-ink">
                      {formatCurrency(lineRetailSubtotal, currency)}
                    </td>
                    {!isReadOnly && (
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => onRemoveComponent(comp.productId)}
                          className="p-1 text-nx-ink-3 hover:text-red-600 transition-colors rounded cursor-pointer"
                          title={isCombo ? "Quitar producto" : "Quitar insumo"}
                        >
                          <Trash size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modo de cobro de insumos (solo Servicio cuando tiene insumos) */}
      {!isCombo && components.length > 0 && (
        <div className="pt-2 border-t border-purple-200/70 dark:border-purple-800/60 space-y-2">
          <p className="text-xs font-semibold text-nx-ink">
            ¿Cómo se cobran los insumos?
          </p>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            role="radiogroup"
            aria-label="Cómo se cobran los insumos"
          >
            <label
              className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                componentsPricing === "INCLUDED"
                  ? "border-purple-600 bg-nx-surface shadow-2xs"
                  : "border-nx-border-strong bg-nx-surface/70 hover:bg-nx-surface"
              } ${isReadOnly ? "opacity-60 cursor-not-allowed" : ""}`}
            >
              <input
                type="radio"
                name="componentsPricing"
                value="INCLUDED"
                disabled={isReadOnly}
                checked={componentsPricing === "INCLUDED"}
                onChange={() => onChangeComponentsPricing("INCLUDED")}
                className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
              />
              <div>
                <span className="text-xs font-semibold text-nx-ink block">
                  Incluidos en el precio
                </span>
                <span className="text-xs text-nx-ink-2 block">
                  El cliente paga solo el precio de la mano de obra.
                </span>
              </div>
            </label>

            <label
              className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                componentsPricing === "CHARGED"
                  ? "border-purple-600 bg-nx-surface shadow-2xs"
                  : "border-nx-border-strong bg-nx-surface/70 hover:bg-nx-surface"
              } ${isReadOnly ? "opacity-60 cursor-not-allowed" : ""}`}
            >
              <input
                type="radio"
                name="componentsPricing"
                value="CHARGED"
                disabled={isReadOnly}
                checked={componentsPricing === "CHARGED"}
                onChange={() => onChangeComponentsPricing("CHARGED")}
                className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
              />
              <div>
                <span className="text-xs font-semibold text-nx-ink block">
                  Se cobran aparte
                </span>
                <span className="text-xs text-nx-ink-2 block">
                  Se suma la mano de obra más el precio de los insumos.
                </span>
              </div>
            </label>
          </div>
        </div>
      )}
    </section>
  );

  const renderSummaryBlock = () => {
    const showCustomerSavings =
      isCombo &&
      comboPricingMode === "FIXED" &&
      summary.customerPrice !== null &&
      summary.componentsPriceSum > summary.customerPrice &&
      summary.customerPrice > 0;

    return (
      <div className="rounded-xl border border-nx-border-strong bg-nx-surface-2/60 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-bold text-nx-ink uppercase tracking-wider">
            Resumen
          </span>
          {summary.isEstimate && (
            <span className="text-xs text-nx-ink-3">
              Estimación · el sistema confirma los totales al guardar
            </span>
          )}
        </div>

        <div
          className={`grid grid-cols-1 gap-2.5 text-xs ${
            summary.showCostData ? "sm:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          <div className="p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60">
            <span className="text-purple-800 dark:text-purple-200 block">
              Precio al cliente
            </span>
            <span className="text-sm font-bold text-purple-950 dark:text-purple-100 font-mono mt-0.5 block">
              {summary.customerPrice !== null
                ? formatCurrency(summary.customerPrice, currency)
                : "—"}
            </span>
            {showCustomerSavings && summary.customerPrice !== null && (
              <span className="text-xs text-purple-700 dark:text-purple-300">
                Ahorro cliente:{" "}
                {formatCurrency(
                  summary.componentsPriceSum - summary.customerPrice,
                  currency,
                )}
              </span>
            )}
          </div>

          {components.length > 0 && (
            <div className="p-2.5 rounded-xl bg-nx-surface border border-nx-border">
              <span className="text-nx-ink-2 block">
                {isCombo ? "Suma de los productos" : "Precio de los insumos"}
              </span>
              <span className="text-sm font-bold text-nx-ink font-mono mt-0.5 block">
                {formatCurrency(summary.componentsPriceSum, currency)}
              </span>
              <span className="text-xs text-nx-ink-3">
                Valor si se vendieran por separado
              </span>
            </div>
          )}

          {summary.showCostData && (
            <div className="p-2.5 rounded-xl bg-nx-surface border border-nx-border">
              <span className="text-nx-ink-2 block">
                {isCombo ? "Costo de los productos" : "Costo de los insumos"}
              </span>
              <span className="text-sm font-bold text-nx-ink font-mono mt-0.5 block">
                {summary.componentsCost !== null
                  ? formatCurrency(summary.componentsCost, currency)
                  : "—"}
              </span>
              {summary.estimatedProfit !== null && (
                <span
                  className={`text-xs font-semibold ${
                    summary.estimatedProfit >= 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-red-700 dark:text-red-300"
                  }`}
                >
                  Utilidad estimada:{" "}
                  {formatCurrency(summary.estimatedProfit, currency)}
                </span>
              )}
            </div>
          )}
        </div>

        {summary.showCostData && summary.belowCost && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
            <WarningCircle
              size={16}
              weight="fill"
              className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
            />
            <span className="font-semibold">
              {isCombo
                ? "El precio del combo es menor que lo que te cuestan los productos."
                : "El precio al cliente es menor que lo que te cuestan los insumos."}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderTaxAndDiscountsBlock = () => {
    const effectivePriceForPromo = summary.customerPrice;
    const promoPctNum = Number(promoDiscountPct.replace(",", "."));
    return (
      <div className="space-y-3">
        {/* Aplica IVA */}
        <label className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 cursor-pointer">
          <div className="pr-3">
            <span className="text-xs font-semibold text-nx-ink block">
              Aplica impuesto (IVA)
            </span>
            <span className="text-xs text-nx-ink-2">
              {taxEnabled
                ? `Tasa configurada del negocio: ${taxRate}%`
                : "El IVA global del negocio está desactivado actualmente."}
            </span>
          </div>
          <input
            type="checkbox"
            disabled={isReadOnly}
            checked={taxable}
            onChange={(e) => onChangeTaxable(e.target.checked)}
            className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
          />
        </label>

        {/* Precio por mayor heredado (solo si el servicio/combo ya tenía uno guardado) */}
        {showLegacyWholesale && (
          <div className="p-3.5 rounded-xl border border-purple-200/80 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/40 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="pr-3">
                <span className="text-xs font-semibold text-nx-ink block">
                  Precio por mayor
                </span>
                <span className="text-xs text-nx-ink-2">
                  Este ítem ya tenía un precio por mayor guardado. Podés
                  ajustarlo o desactivarlo.
                </span>
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={wholesaleEnabledLocal}
                onChange={(e) => onChangeWholesaleEnabled(e.target.checked)}
                className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
              />
            </label>

            {wholesaleEnabledLocal && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                    Precio por mayor *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={isReadOnly}
                    value={wholesalePrice}
                    onChange={(e) => onChangeWholesalePrice(e.target.value)}
                    placeholder="Menor al precio normal"
                    className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                      fieldErrors.wholesalePrice
                        ? "border-red-500"
                        : "border-nx-border-strong focus:border-purple-600"
                    }`}
                  />
                  {fieldErrors.wholesalePrice && (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.wholesalePrice}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                    Cantidad mínima (mín. 2) *
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="2"
                    disabled={isReadOnly}
                    value={wholesaleMinQty}
                    onChange={(e) => onChangeWholesaleMinQty(e.target.value)}
                    placeholder="Ej. 3"
                    className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                      fieldErrors.wholesaleMinQty
                        ? "border-red-500"
                        : "border-nx-border-strong focus:border-purple-600"
                    }`}
                  />
                  {fieldErrors.wholesaleMinQty && (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.wholesaleMinQty}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Descuentos */}
        <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/40 space-y-3">
          <span className="text-xs font-bold text-nx-ink uppercase tracking-wider block">
            Descuentos
          </span>

          <label className="flex items-center justify-between p-2.5 rounded-xl border border-nx-border-strong bg-nx-surface cursor-pointer">
            <div className="pr-3">
              <span className="text-xs font-semibold text-nx-ink block">
                Permitir descuento manual en caja
              </span>
              <span className="text-xs text-nx-ink-2">
                Si lo desactivás, no recibirá descuento por ítem ni descuento
                general de la venta.
              </span>
            </div>
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={allowDiscount}
              onChange={(e) => onChangeAllowDiscount(e.target.checked)}
              className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0"
            />
          </label>

          <div className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/40 space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="pr-3">
                <span className="text-xs font-semibold text-nx-ink block">
                  Descuento promocional fijo en catálogo (%)
                </span>
                <span className="text-xs text-nx-ink-2">
                  Aplica automáticamente en punto de venta. No se acumula con
                  descuentos manuales en caja.
                </span>
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={promoEnabled}
                onChange={(e) => onChangePromoEnabled(e.target.checked)}
                className="w-5 h-5 text-emerald-600 dark:text-emerald-300 rounded border-nx-border-strong shrink-0"
              />
            </label>

            {promoEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-center">
                <div>
                  <label className="block text-xs font-semibold text-nx-ink mb-1">
                    Porcentaje de descuento (%) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="99.99"
                    disabled={isReadOnly}
                    value={promoDiscountPct}
                    onChange={(e) => onChangePromoDiscountPct(e.target.value)}
                    placeholder="Ej. 10"
                    className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none ${
                      fieldErrors.promoDiscountPct
                        ? "border-red-500"
                        : "border-nx-border-strong focus:border-emerald-600"
                    }`}
                  />
                  {fieldErrors.promoDiscountPct && (
                    <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                      {fieldErrors.promoDiscountPct}
                    </p>
                  )}
                </div>

                {effectivePriceForPromo !== null &&
                  effectivePriceForPromo > 0 &&
                  Number.isFinite(promoPctNum) &&
                  promoPctNum > 0 &&
                  promoPctNum < 100 && (
                    <div className="p-2.5 rounded-xl bg-nx-surface border border-emerald-200 dark:border-emerald-800/60 text-xs">
                      <span className="text-nx-ink-2 block">
                        Precio final en caja:
                      </span>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span className="text-sm font-black text-emerald-800 dark:text-emerald-200 font-mono">
                          {formatCurrency(
                            Math.round(
                              effectivePriceForPromo *
                                (1 - promoPctNum / 100) *
                                100,
                            ) / 100,
                            currency,
                          )}
                        </span>
                        <span className="text-xs text-nx-ink-3 line-through font-mono">
                          {formatCurrency(effectivePriceForPromo, currency)}
                        </span>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // === MODO SERVICIO: 1) Mano de obra, 2) Insumos opcionales, 3) Resumen + IVA/Descuentos ===
  if (!isCombo) {
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-nx-border-strong bg-nx-surface p-4 space-y-3.5">
          <div className="flex items-center gap-1.5 pb-2.5 border-b border-nx-border">
            <Wrench
              size={15}
              className="text-purple-700 dark:text-purple-300"
            />
            <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
              Mano de obra
            </h4>
          </div>

          <div className="max-w-sm">
            <label
              htmlFor="service-labor-price-input"
              className="block text-xs font-semibold text-nx-ink mb-1"
            >
              Precio de mano de obra ({currency}){" "}
              <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <input
              id="service-labor-price-input"
              type="number"
              step="0.01"
              min="0"
              disabled={isReadOnly}
              value={laborPrice}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onChangeLaborPrice(e.target.value)}
              placeholder="0.00"
              className={`w-full h-11 px-3 rounded-xl border text-xs font-mono font-bold text-nx-ink bg-nx-surface focus:outline-none disabled:bg-nx-surface-2 ${
                fieldErrors.laborPrice
                  ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                  : "border-nx-border-strong focus:border-purple-600"
              }`}
            />
            {fieldErrors.laborPrice && (
              <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                {fieldErrors.laborPrice}
              </p>
            )}
          </div>
        </section>

        {renderComponentsBlock()}

        <section className="rounded-2xl border border-nx-border-strong bg-nx-surface p-4 space-y-3.5">
          {renderSummaryBlock()}
          {renderTaxAndDiscountsBlock()}
        </section>
      </div>
    );
  }

  // === MODO COMBO: 1) Productos obligatorios, 2) Precio fijo o suma + aviso bajo costo ===
  return (
    <div className="space-y-4">
      {renderComponentsBlock()}

      <section className="rounded-2xl border border-nx-border-strong bg-nx-surface p-4 space-y-3.5">
        <div className="flex items-center gap-1.5 pb-2.5 border-b border-nx-border">
          <CurrencyDollar
            size={15}
            className="text-purple-700 dark:text-purple-300"
          />
          <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
            Precio del combo
          </h4>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          role="radiogroup"
          aria-label="Modo de precio del combo"
        >
          <label
            className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
              comboPricingMode === "FIXED"
                ? "border-purple-600 bg-purple-50/60 dark:bg-purple-950/30"
                : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60"
            } ${isReadOnly ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <input
              type="radio"
              name="comboPricingMode"
              value="FIXED"
              disabled={isReadOnly}
              checked={comboPricingMode === "FIXED"}
              onChange={() => onChangeComboPricingMode("FIXED")}
              className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
            />
            <div>
              <span className="text-xs font-semibold text-nx-ink block">
                Precio fijo de promoción
              </span>
              <span className="text-xs text-nx-ink-2 block">
                Definís un precio especial para todo el combo.
              </span>
            </div>
          </label>

          <label
            className={`p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
              comboPricingMode === "SUM"
                ? "border-purple-600 bg-purple-50/60 dark:bg-purple-950/30"
                : "border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60"
            } ${isReadOnly ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <input
              type="radio"
              name="comboPricingMode"
              value="SUM"
              disabled={isReadOnly}
              checked={comboPricingMode === "SUM"}
              onChange={() => onChangeComboPricingMode("SUM")}
              className="mt-0.5 w-4 h-4 text-purple-600 border-nx-border-strong shrink-0"
            />
            <div>
              <span className="text-xs font-semibold text-nx-ink block">
                Suma de los precios
              </span>
              <span className="text-xs text-nx-ink-2 block">
                El sistema suma automáticamente los precios actuales de cada
                producto.
              </span>
            </div>
          </label>
        </div>

        {comboPricingMode === "FIXED" && (
          <div className="space-y-3">
            <div className="max-w-sm">
              <label
                htmlFor="combo-fixed-price-input"
                className="block text-xs font-semibold text-nx-ink mb-1"
              >
                Precio del combo ({currency}){" "}
                <span className="text-red-600 dark:text-red-300">*</span>
              </label>
              <input
                id="combo-fixed-price-input"
                type="number"
                step="0.01"
                min="0"
                disabled={isReadOnly}
                value={price}
                onFocus={(e) => e.target.select()}
                onChange={(e) => onChangePrice(e.target.value)}
                placeholder="0.00"
                className={`w-full h-11 px-3 rounded-xl border text-xs font-mono font-bold text-nx-ink bg-nx-surface focus:outline-none disabled:bg-nx-surface-2 ${
                  fieldErrors.price
                    ? "border-red-500 bg-red-50/20 dark:bg-red-950/40"
                    : "border-nx-border-strong focus:border-purple-600"
                }`}
              />
              {fieldErrors.price && (
                <p className="mt-1 text-xs text-red-700 dark:text-red-300 font-medium">
                  {fieldErrors.price}
                </p>
              )}
            </div>

            {isSharedCatalogContext && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/40 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={priceOverridden}
                  onChange={(e) => onChangePriceOverridden(e.target.checked)}
                  className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 disabled:opacity-60"
                />
                <div className="min-w-0 text-xs">
                  <span className="font-semibold text-nx-ink block">
                    Usar precio propio en esta sucursal
                  </span>
                  <span className="text-nx-ink-2 block mt-0.5">
                    {priceOverridden
                      ? "El precio de esta sucursal es propio y no cambia cuando se edite el combo en otras sucursales."
                      : "Al guardar, este precio se copia a las sucursales que no tengan precio propio."}
                  </span>
                </div>
              </label>
            )}
          </div>
        )}

        {renderSummaryBlock()}
        {renderTaxAndDiscountsBlock()}
      </section>
    </div>
  );
};
