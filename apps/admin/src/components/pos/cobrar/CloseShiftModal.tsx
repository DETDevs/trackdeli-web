import React, { useEffect, useState } from 'react';
import {
  X,
  CashRegister,
  Coins,
  Calculator,
  WarningCircle,
  CheckCircle,
  Eye,
  CircleNotch,
  FilePdf,
  Printer,
  Key,
} from '@phosphor-icons/react';
import {
  apiClient,
  type CloseCashRegisterDto,
  type DenominationItemDto,
  type CashRegisterTipsSummary,
} from 'api-client';
import { useAuthStore } from '../../../store/auth.store';
import { formatCurrency } from '../../../utils/formatters';
import { TipsSummaryBlock } from '../TipsSummaryBlock';
import type { ReceiptBusinessInfo } from '../../../utils/receiptPdf';
import {
  buildCashCloseDocumentData,
  downloadCashCloseLetterPdf,
  printCashClose80,
  type CashCloseDocumentData,
} from '../../../utils/cashClosePrint';

interface CloseShiftModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  currentShift: {
    shiftId: string;
    cashierName?: string | null;
    openedAt: string;
    openingCash?: number;
    expectedCash?: number;
    movementsIn?: number | null;
    movementsOut?: number | null;
    creditPaymentsIn?: number | null;
    otherMovementsIn?: number | null;
    tipsSummary?: CashRegisterTipsSummary | null;
    [key: string]: any;
  } | null;
  policies: {
    blindCashClose?: boolean;
    cashCloseDiscrepancyPolicy?: 'AUTORIZACION' | 'LIBRE';
    cashCloseTolerance?: number;
    cashCloseMaxRecounts?: number;
    multiCurrencyEnabled?: boolean;
  };
  isSupervisor: boolean; // ENCARGADO or SUPERADMIN
  businessInfo?: ReceiptBusinessInfo;
  onCloseShift: (dto: CloseCashRegisterDto) => Promise<any>;
  onRefreshShift?: () => Promise<{ expectedCash?: number | null } | void>;
  isClosing: boolean;
}

const NIO_DENOMINATIONS = [
  { value: 1000, label: 'C$ 1,000' },
  { value: 500, label: 'C$ 500' },
  { value: 200, label: 'C$ 200' },
  { value: 100, label: 'C$ 100' },
  { value: 50, label: 'C$ 50' },
  { value: 20, label: 'C$ 20' },
  { value: 10, label: 'C$ 10' },
  { value: 5, label: 'C$ 5' },
  { value: 1, label: 'C$ 1' },
];

const USD_DENOMINATIONS = [
  { value: 100, label: 'US$ 100' },
  { value: 50, label: 'US$ 50' },
  { value: 20, label: 'US$ 20' },
  { value: 10, label: 'US$ 10' },
  { value: 5, label: 'US$ 5' },
  { value: 1, label: 'US$ 1' },
];

const DISCREPANCY_REASONS = [
  { value: 'FALTANTE_CONTEO', label: 'Faltante en conteo' },
  { value: 'SOBRANTE_CAMBIO', label: 'Sobrante por cambio no reclamado' },
  { value: 'ERROR_DE_COBRO', label: 'Error de cobro' },
  { value: 'VUELTO_INCORRECTO', label: 'Vuelto incorrecto' },
  { value: 'GASTO_NO_REGISTRADO', label: 'Gasto no registrado' },
  { value: 'RETIRO_NO_REGISTRADO', label: 'Retiro no registrado' },
  { value: 'OTRO', label: 'Otro motivo (requiere detalle)' },
];

const INITIAL_DENOMS_NIO: Record<number, number> = {
  1000: 0,
  500: 0,
  200: 0,
  100: 0,
  50: 0,
  20: 0,
  10: 0,
  5: 0,
  1: 0,
};

const INITIAL_DENOMS_USD: Record<number, number> = {
  100: 0,
  50: 0,
  20: 0,
  10: 0,
  5: 0,
  1: 0,
};

export const CloseShiftModal: React.FC<CloseShiftModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  currentShift,
  policies,
  isSupervisor,
  businessInfo,
  onCloseShift,
  onRefreshShift,
  isClosing,
}) => {
  const [countingMode, setCountingMode] = useState<'DENOMINATIONS' | 'DIRECT'>('DENOMINATIONS');

  // Cantidades de denominaciones NIO
  const [denomsNio, setDenomsNio] = useState<Record<number, number>>(() => ({
    ...INITIAL_DENOMS_NIO,
  }));

  // Cantidades de denominaciones USD (si multi-currency)
  const [denomsUsd, setDenomsUsd] = useState<Record<number, number>>(() => ({
    ...INITIAL_DENOMS_USD,
  }));

  // Monto directo alternativo
  const [directAmountNioStr, setDirectAmountNioStr] = useState('');
  const [directAmountUsdStr, setDirectAmountUsdStr] = useState('');

  // Cierre ciego: si policy está activa y no es supervisor que reveló
  const [revealExpected, setRevealExpected] = useState(false);
  const isBlind = Boolean(policies.blindCashClose) && (!isSupervisor || !revealExpected);

  // Estados de autorización / nota por descuadre
  const [showAuthFields, setShowAuthFields] = useState(false);
  const [showNoteFields, setShowNoteFields] = useState(false);
  const [discrepancyReason, setDiscrepancyReason] = useState('FALTANTE_CONTEO');
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [authorizerPin, setAuthorizerPin] = useState('');
  const [notes, setNotes] = useState('');

  const authUser = useAuthStore((s) => s.user);
  const authBranches = useAuthStore((s) => s.branches);
  const activeBranchName =
    Array.isArray(authBranches) && authBranches.length > 1
      ? authBranches.find((b) => b.id === authUser?.businessId)?.name || null
      : null;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closedDocData, setClosedDocData] = useState<CashCloseDocumentData | null>(null);
  const [isLoadingClosedDetail, setIsLoadingClosedDetail] = useState(false);
  const [isPrinting80, setIsPrinting80] = useState(false);
  const [printErrorMsg, setPrintErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCountingMode('DENOMINATIONS');
      setDenomsNio({ ...INITIAL_DENOMS_NIO });
      setDenomsUsd({ ...INITIAL_DENOMS_USD });
      setDirectAmountNioStr('');
      setDirectAmountUsdStr('');
      setDiscrepancyReason('FALTANTE_CONTEO');
      setDiscrepancyNote('');
      setNotes('');
      setErrorMessage(null);
      setAuthorizerPin('');
      setShowAuthFields(false);
      setShowNoteFields(false);
      setRevealExpected(false);
      setClosedDocData(null);
      setIsLoadingClosedDetail(false);
      setIsPrinting80(false);
      setPrintErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Totales contados
  const totalNioFromDenoms = Object.entries(denomsNio).reduce(
    (sum, [val, qty]) => sum + Number(val) * (Number(qty) || 0),
    0,
  );
  const totalUsdFromDenoms = Object.entries(denomsUsd).reduce(
    (sum, [val, qty]) => sum + Number(val) * (Number(qty) || 0),
    0,
  );

  const effectiveClosingCash =
    countingMode === 'DENOMINATIONS'
      ? totalNioFromDenoms
      : parseFloat(directAmountNioStr) || 0;

  const effectiveClosingCashUsd =
    countingMode === 'DENOMINATIONS'
      ? totalUsdFromDenoms
      : parseFloat(directAmountUsdStr) || 0;

  const expectedCash = currentShift?.expectedCash ?? currentShift?.openingCash ?? 0;
  const difference = effectiveClosingCash - expectedCash;
  const tolerance = policies.cashCloseTolerance || 0;
  const hasDiscrepancy = !isBlind && Math.abs(difference) > tolerance;
  const requiresDiscrepancyFields = showAuthFields || showNoteFields || hasDiscrepancy;
  const requiresPinField =
    !isSupervisor &&
    policies.cashCloseDiscrepancyPolicy === 'AUTORIZACION' &&
    (showAuthFields || hasDiscrepancy);

  // 450c: Al cambiar cualquier monto del conteo, limpiar error, PIN y estados de autorización/nota
  // para que el siguiente intento vuelva a consultar al API (sin reiniciar intentos/bloqueos del servidor).
  const resetCountValidationState = () => {
    setErrorMessage(null);
    setAuthorizerPin('');
    setShowAuthFields(false);
    setShowNoteFields(false);
  };

  const handleCountingModeChange = (mode: 'DENOMINATIONS' | 'DIRECT') => {
    if (mode === countingMode) return;
    resetCountValidationState();
    setCountingMode(mode);
  };

  const handleDenomNioChange = (val: number, qtyStr: string) => {
    const qty = Math.max(0, parseInt(qtyStr, 10) || 0);
    resetCountValidationState();
    setDenomsNio((prev) => ({ ...prev, [val]: qty }));
  };

  const handleDenomUsdChange = (val: number, qtyStr: string) => {
    const qty = Math.max(0, parseInt(qtyStr, 10) || 0);
    resetCountValidationState();
    setDenomsUsd((prev) => ({ ...prev, [val]: qty }));
  };

  const handleDirectAmountNioChange = (val: string) => {
    resetCountValidationState();
    setDirectAmountNioStr(val);
  };

  const handleDirectAmountUsdChange = (val: string) => {
    resetCountValidationState();
    setDirectAmountUsdStr(val);
  };

  const refreshShiftAndCheckExpectedChange = async (prevExpected: number): Promise<boolean> => {
    if (!onRefreshShift) return false;
    try {
      const refreshed = await onRefreshShift();
      if (isBlind) return false;
      const nextExpected =
        refreshed && typeof refreshed === 'object' && refreshed.expectedCash != null
          ? Number(refreshed.expectedCash)
          : null;
      return (
        nextExpected !== null &&
        Number.isFinite(nextExpected) &&
        Math.abs(nextExpected - prevExpected) >= 0.01
      );
    } catch {
      return false;
    }
  };

  const handleCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const prevExpectedCash = expectedCash;

    // Si hay descuadre y es 'OTRO', exige al menos 10 caracteres
    if (requiresDiscrepancyFields && discrepancyReason === 'OTRO' && discrepancyNote.trim().length < 10) {
      setErrorMessage('Para el motivo "Otro motivo", la nota debe tener al menos 10 caracteres explicativos.');
      return;
    }

    // Si es cajero y requiere autorización por descuadre, pedir PIN
    if (requiresPinField && !authorizerPin.trim()) {
      setShowAuthFields(true);
      setErrorMessage('El conteo presenta un descuadre. Ingresá el motivo y el PIN del encargado para autorizar el cierre.');
      return;
    }

    try {
      const denominationsNioPayload: DenominationItemDto[] =
        countingMode === 'DENOMINATIONS'
          ? Object.entries(denomsNio)
              .filter(([_, qty]) => Number(qty) > 0)
              .map(([val, qty]) => ({ value: Number(val), qty: Number(qty) }))
          : [];

      const payload: CloseCashRegisterDto = {
        closingCash: effectiveClosingCash,
        closingCashUsd: policies.multiCurrencyEnabled ? effectiveClosingCashUsd : undefined,
        denominations: denominationsNioPayload.length > 0 ? denominationsNioPayload : undefined,
        countMode: countingMode === 'DENOMINATIONS' ? 'DENOMINATIONS' : 'TOTAL',
        notes: notes.trim() || undefined,
        discrepancyReason: requiresDiscrepancyFields ? discrepancyReason : undefined,
        discrepancyNote: requiresDiscrepancyFields ? discrepancyNote.trim() : undefined,
        authorizerPin:
          requiresPinField && authorizerPin.trim() ? authorizerPin.trim() : undefined,
      };

      const result = await onCloseShift(payload);

      // Respetar cierre a ciegas igual que el API y la pantalla: si es cierre ciego
      // para rol no supervisor o el API ofuscó expectedCash en null, no exponer totales ni cuadre.
      const isBlindCloseResult = Boolean(
        (policies.blindCashClose && !isSupervisor) || result?.expectedCash === null,
      );

      const resolvedBusinessContext = {
        ...(businessInfo || {}),
        name: businessInfo?.name || (authUser as any)?.business?.name || 'NEXOL POS',
        branchName: activeBranchName,
      };

      const baseRegisterForDoc = {
        ...result,
        id: result?.id || currentShift?.shiftId || currentShift?.id || 'TURNO',
        openedAt: result?.openedAt || currentShift?.openedAt || new Date().toISOString(),
        closedAt: result?.closedAt || new Date().toISOString(),
        openingCash: result?.openingCash ?? result?.initialAmount ?? currentShift?.openingCash ?? null,
        closingCash: result?.closingCash ?? effectiveClosingCash,
        expectedCash: isBlindCloseResult ? null : (result?.expectedCash ?? expectedCash),
        difference: isBlindCloseResult ? null : (result?.difference ?? difference),
        movementsIn: isBlindCloseResult
          ? null
          : (result?.movementsIn ?? currentShift?.movementsIn ?? null),
        movementsOut: isBlindCloseResult
          ? null
          : (result?.movementsOut ?? currentShift?.movementsOut ?? null),
        creditPaymentsIn: isBlindCloseResult
          ? null
          : (result?.creditPaymentsIn ?? currentShift?.creditPaymentsIn ?? null),
        creditPaymentsInUsd: isBlindCloseResult
          ? null
          : (result?.creditPaymentsInUsd ?? null),
        otherMovementsIn: isBlindCloseResult
          ? null
          : (result?.otherMovementsIn ?? currentShift?.otherMovementsIn ?? null),
        otherMovementsInUsd: isBlindCloseResult
          ? null
          : (result?.otherMovementsInUsd ?? null),
        closingCashUsd: policies.multiCurrencyEnabled
          ? (result?.closingCashUsd ?? effectiveClosingCashUsd)
          : undefined,
        notes: isBlindCloseResult ? null : (result?.notes ?? (notes.trim() || null)),
        discrepancyReason: isBlindCloseResult
          ? null
          : (result?.discrepancyReason ?? (requiresDiscrepancyFields ? discrepancyReason : null)),
        discrepancyNote: isBlindCloseResult
          ? null
          : (result?.discrepancyNote ?? (requiresDiscrepancyFields ? discrepancyNote.trim() || null : null)),
        discrepancyAuthorizer: isBlindCloseResult
          ? null
          : (result?.discrepancyAuthorizer ||
            (requiresPinField && authorizerPin ? { name: 'Encargado (PIN)' } : null)),
        tipsSummary: isBlindCloseResult
          ? null
          : (result?.closingBreakdown?.tipsSummary ??
            result?.tipsSummary ??
            (!isBlind ? currentShift?.tipsSummary ?? null : null)),
      };

      const initialDoc = buildCashCloseDocumentData({
        register: baseRegisterForDoc,
        businessInfo: resolvedBusinessContext,
        isBlindClose: isBlindCloseResult,
        isReprint: false,
        detailFetchFailed: false,
        fallbackCashierName:
          currentShift?.cashierName || currentShift?.openedBy?.name || authUser?.name || 'Cajero',
        fallbackStationName: currentShift?.deviceName || 'Caja web',
        fallbackOpenedAt: currentShift?.openedAt,
        fallbackOpeningCash: currentShift?.openingCash ?? null,
        fallbackClosingCash: effectiveClosingCash,
      });

      setClosedDocData(initialDoc);
      setPrintErrorMsg(null);
      onSuccess?.();

      // 453b: En modo no ciego, enriquecer con GET /pos/cash-register/:id/summary para incluir ventas por método
      // (cantidades sin anuladas), devoluciones, anulaciones y movimientos, manteniendo los totales oficiales del cierre.
      // Si falla, avisar en el comprobante sin omitirlo en silencio (OK #4).
      const closedShiftId = result?.id || currentShift?.shiftId || currentShift?.id;
      if (!isBlindCloseResult && closedShiftId && closedShiftId !== 'ACTIVO' && closedShiftId !== 'TURNO') {
        setIsLoadingClosedDetail(true);
        try {
          const sumRes = await apiClient.get<any>(`/pos/cash-register/${closedShiftId}/summary`);
          const sumPayload = sumRes?.data || {};
          const sumReg = sumPayload.register || sumPayload;
          const sumTotals = sumPayload.summary || {};
          const mergedReg = {
            ...sumReg,
            ...baseRegisterForDoc,
            sales: Array.isArray(sumReg?.sales) ? sumReg.sales : baseRegisterForDoc.sales,
            movements: Array.isArray(sumReg?.movements) ? sumReg.movements : baseRegisterForDoc.movements,
          };
          setClosedDocData(
            buildCashCloseDocumentData({
              register: mergedReg,
              summary: sumTotals,
              businessInfo: resolvedBusinessContext,
              isBlindClose: false,
              isReprint: false,
              detailFetchFailed: false,
              fallbackCashierName:
                currentShift?.cashierName || currentShift?.openedBy?.name || authUser?.name || 'Cajero',
              fallbackStationName: sumReg?.deviceName || currentShift?.deviceName || 'Caja web',
              fallbackOpenedAt: currentShift?.openedAt,
              fallbackOpeningCash: currentShift?.openingCash ?? null,
              fallbackClosingCash: effectiveClosingCash,
            }),
          );
        } catch {
          setClosedDocData(
            buildCashCloseDocumentData({
              register: baseRegisterForDoc,
              businessInfo: resolvedBusinessContext,
              isBlindClose: false,
              isReprint: false,
              detailFetchFailed: true,
              fallbackCashierName:
                currentShift?.cashierName || currentShift?.openedBy?.name || authUser?.name || 'Cajero',
              fallbackStationName: currentShift?.deviceName || 'Caja web',
              fallbackOpenedAt: currentShift?.openedAt,
              fallbackOpeningCash: currentShift?.openingCash ?? null,
              fallbackClosingCash: effectiveClosingCash,
            }),
          );
        } finally {
          setIsLoadingClosedDetail(false);
        }
      }
    } catch (err: any) {
      const code = err?.response?.data?.code || '';
      const msg = err?.response?.data?.message || '';

      if (code === 'CASH_DIFFERENCE_NOTE_REQUIRED') {
        setShowNoteFields(true);
        const expectedChanged = await refreshShiftAndCheckExpectedChange(prevExpectedCash);
        if (!isBlind && expectedChanged) {
          setErrorMessage('El esperado cambió porque hubo un movimiento nuevo. Revisá el conteo.');
        } else {
          setErrorMessage(msg || 'Se requiere indicar motivo y nota explicativa del descuadre.');
        }
      } else if (code === 'CASH_CLOSE_AUTH_REQUIRED') {
        setShowAuthFields(true);
        const expectedChanged = await refreshShiftAndCheckExpectedChange(prevExpectedCash);
        if (!isBlind && expectedChanged) {
          setErrorMessage('El esperado cambió porque hubo un movimiento nuevo. Revisá el conteo.');
        } else {
          setErrorMessage(msg || 'Se requiere autorización del encargado (PIN) para cerrar la caja con descuadre.');
        }
      } else if (code === 'CASH_CLOSE_COUNT_MISMATCH') {
        const expectedChanged = await refreshShiftAndCheckExpectedChange(prevExpectedCash);
        if (!isBlind && expectedChanged) {
          setErrorMessage('El esperado cambió porque hubo un movimiento nuevo. Revisá el conteo.');
        } else {
          setErrorMessage(msg || 'El conteo no coincide con lo registrado. Revisá el efectivo y volvé a contar.');
        }
      } else if (code === 'CASH_CLOSE_PIN_LOCKED') {
        setErrorMessage(msg || 'Demasiados intentos con el PIN. Esperá unos minutos o pedile al encargado que cierre el turno.');
      } else {
        setErrorMessage(msg || 'Ocurrió un error al cerrar el turno de caja.');
      }
    }
  };

  const handlePrintClosed80 = async () => {
    if (!closedDocData || isPrinting80) return;
    setIsPrinting80(true);
    setPrintErrorMsg(null);
    try {
      await printCashClose80(closedDocData);
    } catch {
      setPrintErrorMsg(
        'El cierre ya quedó registrado, pero no se pudo imprimir. Podés reintentar o descargar el PDF.',
      );
    } finally {
      setIsPrinting80(false);
    }
  };

  const handleDownloadClosedPdf = () => {
    if (!closedDocData) return;
    setPrintErrorMsg(null);
    try {
      downloadCashCloseLetterPdf(closedDocData);
    } catch {
      setPrintErrorMsg(
        'El cierre ya quedó registrado, pero no se pudo generar el PDF. Intentá de nuevo.',
      );
    }
  };

  // Pantalla de cierre exitoso con salida 80 mm y PDF tamaño carta (solo bajo pedido del usuario)
  if (closedDocData) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
        <div className="bg-nx-surface rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto p-6 text-center space-y-5 shadow-2xl border border-nx-border-strong">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto border border-emerald-100 dark:border-emerald-800/60">
            <CheckCircle size={36} weight="duotone" />
          </div>

          <div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60 uppercase tracking-wide mb-1.5">
              Turno cerrado
            </span>
            <h3 className="text-xl font-black text-nx-ink tracking-tight">
              Cierre de caja completado
            </h3>
            <p className="text-xs text-nx-ink-2 mt-1">
              El turno ha sido cerrado y auditado correctamente.
            </p>
          </div>

          <div
            data-testid="close-shift-success-summary"
            data-closed-shift-id={closedDocData.registerId}
            className="bg-nx-surface-2 rounded-2xl p-4 border border-nx-border space-y-2 text-left text-xs"
          >
            {closedDocData.isBlindClose ? (
              <>
                {closedDocData.openingCash != null && (
                  <div className="flex justify-between">
                    <span className="text-nx-ink-2">Fondo inicial:</span>
                    <span className="font-mono font-bold text-nx-ink">
                      {formatCurrency(closedDocData.openingCash)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-nx-ink-2">Efectivo contado:</span>
                  <span className="font-mono font-bold text-nx-ink">
                    {formatCurrency(closedDocData.closingCash)}
                  </span>
                </div>
                <p className="pt-1.5 border-t border-nx-border-strong text-nx-ink-2 leading-snug">
                  Arqueo ciego: el efectivo esperado, la diferencia y los totales del turno los revisa el encargado.
                </p>
              </>
            ) : (
              <>
                {closedDocData.creditPaymentsIn != null && closedDocData.creditPaymentsIn > 0 && (
                  <div className="flex justify-between">
                    <span className="text-nx-ink-2">Abonos de clientes:</span>
                    <span
                      data-testid="close-shift-success-credit-payments-in"
                      className="font-mono font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      +{formatCurrency(closedDocData.creditPaymentsIn)}
                    </span>
                  </div>
                )}
                {closedDocData.otherMovementsIn != null && closedDocData.otherMovementsIn > 0 && (
                  <div className="flex justify-between">
                    <span className="text-nx-ink-2">Otras entradas:</span>
                    <span
                      data-testid="close-shift-success-other-movements-in"
                      className="font-mono font-bold text-nx-ink"
                    >
                      +{formatCurrency(closedDocData.otherMovementsIn)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-nx-ink-2">Efectivo esperado:</span>
                  <span className="font-mono font-bold text-nx-ink">
                    {formatCurrency(closedDocData.expectedCash ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-nx-ink-2">Efectivo contado:</span>
                  <span className="font-mono font-bold text-nx-ink">
                    {formatCurrency(closedDocData.closingCash)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-nx-border-strong font-semibold">
                  <span className="text-nx-ink-2">Diferencia:</span>
                  <span
                    className={`font-mono ${
                      Math.abs(closedDocData.difference ?? 0) < 0.01
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : (closedDocData.difference ?? 0) < 0
                        ? 'text-red-700 dark:text-red-300'
                        : 'text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {formatCurrency(closedDocData.difference ?? 0)}
                  </span>
                </div>
              </>
            )}
          </div>

          {!closedDocData.isBlindClose && closedDocData.tipsSummary != null && (
            <TipsSummaryBlock tipsSummary={closedDocData.tipsSummary} compact />
          )}

          {closedDocData.detailFetchFailed && (
            <div
              data-testid="close-shift-detail-warning"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 text-left"
            >
              No se pudo cargar el detalle de movimientos y ventas. El comprobante saldrá con los datos básicos del cierre.
            </div>
          )}

          {printErrorMsg && (
            <div
              role="alert"
              data-testid="close-shift-print-error"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 text-left"
            >
              {printErrorMsg}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              data-testid="print-shift-close-80-btn"
              data-shift-id={closedDocData.registerId}
              disabled={isPrinting80 || isLoadingClosedDetail}
              onClick={handlePrintClosed80}
              className="w-full py-3 px-4 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 min-h-[44px] cursor-pointer disabled:opacity-50"
            >
              {isPrinting80 || isLoadingClosedDetail ? (
                <CircleNotch size={18} className="animate-spin" />
              ) : (
                <Printer size={18} />
              )}
              <span>
                {isLoadingClosedDetail
                  ? 'Preparando comprobante…'
                  : isPrinting80
                    ? 'Imprimiendo…'
                    : 'Imprimir en 80 mm'}
              </span>
            </button>

            <button
              type="button"
              data-testid="download-shift-close-pdf-btn"
              data-shift-id={closedDocData.registerId}
              disabled={isLoadingClosedDetail}
              onClick={handleDownloadClosedPdf}
              className="w-full py-3 px-4 border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 min-h-[44px] cursor-pointer disabled:opacity-50"
            >
              <FilePdf size={18} />
              <span>Descargar PDF (carta)</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 text-nx-ink-2 hover:text-nx-ink text-xs font-semibold rounded-xl transition-colors min-h-[44px] cursor-pointer"
            >
              Finalizar y salir
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs select-none">
      <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-nx-border-strong">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-nx-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <CashRegister size={22} weight="duotone" />
            </div>
            <div>
              <h3 className="text-base font-bold text-nx-ink leading-tight">Cerrar turno de caja</h3>
              <p className="text-xs text-nx-ink-2">Realizá el arqueo y conteo final de efectivo</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isClosing}
            className="w-10 h-10 rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleCloseSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {errorMessage && (
            <div
              role="alert"
              data-testid="close-shift-error"
              className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-xs text-red-700 dark:text-red-300 font-medium leading-relaxed"
            >
              {errorMessage}
            </div>
          )}

          {/* Banner de información de cierre ciego vs supervisor */}
          {isBlind ? (
            <div className="p-3 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60 rounded-xl flex items-center justify-between text-xs text-blue-900 dark:text-blue-200">
              <span className="font-medium">
                Arqueo ciego activo: contá el dinero sin ver el monto esperado del sistema.
              </span>
              {isSupervisor && (
                <button
                  type="button"
                  onClick={() => setRevealExpected(true)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200 ml-2 cursor-pointer shrink-0"
                >
                  <Eye size={14} />
                  <span>Revelar</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div
                data-testid="close-shift-expected-box"
                className="p-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl space-y-1.5 text-xs text-nx-ink-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-nx-ink-2">Efectivo esperado en caja:</span>
                  <span data-testid="close-shift-expected-cash" className="font-mono font-bold text-nx-ink">
                    {formatCurrency(expectedCash)}
                  </span>
                </div>
                {((currentShift?.creditPaymentsIn != null && Number(currentShift.creditPaymentsIn) > 0) ||
                  (currentShift?.otherMovementsIn != null && Number(currentShift.otherMovementsIn) > 0)) && (
                  <div
                    data-testid="close-shift-entries-breakdown"
                    className="pt-1.5 border-t border-nx-border space-y-1 text-xs"
                  >
                    {currentShift?.creditPaymentsIn != null && Number(currentShift.creditPaymentsIn) > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-nx-ink-2">Abonos de clientes:</span>
                        <span
                          data-testid="close-shift-credit-payments-in"
                          className="font-mono font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          +{formatCurrency(Number(currentShift.creditPaymentsIn))}
                        </span>
                      </div>
                    )}
                    {currentShift?.otherMovementsIn != null && Number(currentShift.otherMovementsIn) > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-nx-ink-2">Otras entradas:</span>
                        <span
                          data-testid="close-shift-other-movements-in"
                          className="font-mono font-semibold text-nx-ink"
                        >
                          +{formatCurrency(Number(currentShift.otherMovementsIn))}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {currentShift?.tipsSummary != null && (
                <TipsSummaryBlock tipsSummary={currentShift.tipsSummary} compact />
              )}
            </div>
          )}

          {/* Selector de modo de conteo */}
          <div className="flex rounded-xl bg-nx-surface-2 p-1">
            <button
              type="button"
              onClick={() => handleCountingModeChange('DENOMINATIONS')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all min-h-[44px] cursor-pointer ${
                countingMode === 'DENOMINATIONS'
                  ? 'bg-nx-surface text-nx-ink shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              <Coins size={16} />
              <span>Por denominaciones</span>
            </button>
            <button
              type="button"
              onClick={() => handleCountingModeChange('DIRECT')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all min-h-[44px] cursor-pointer ${
                countingMode === 'DIRECT'
                  ? 'bg-nx-surface text-nx-ink shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              <Calculator size={16} />
              <span>Monto directo</span>
            </button>
          </div>

          {/* Conteo de Billetes y Monedas */}
          {countingMode === 'DENOMINATIONS' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-nx-ink-2 px-1">
                <span>Billetes y monedas (Córdobas C$)</span>
                <span>Cantidad</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {NIO_DENOMINATIONS.map((d) => (
                  <div
                    key={d.value}
                    className="flex items-center justify-between p-2 bg-nx-surface-2 rounded-xl border border-nx-border"
                  >
                    <span className="text-xs font-bold text-nx-ink">{d.label}</span>
                    <input
                      type="number"
                      min="0"
                      value={denomsNio[d.value] || ''}
                      onChange={(e) => handleDenomNioChange(d.value, e.target.value)}
                      placeholder="0"
                      className="w-20 px-2 py-1.5 bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-mono text-center text-nx-ink focus:border-nx-ink focus:outline-hidden min-h-[44px]"
                    />
                  </div>
                ))}
              </div>

              {/* Si multimoneda está activa, conteo en USD */}
              {policies.multiCurrencyEnabled && (
                <div className="pt-2 border-t border-nx-border space-y-2">
                  <span className="text-xs font-semibold text-nx-ink-2 block">
                    Billetes en Dólares (US$)
                  </span>
                  <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                    {USD_DENOMINATIONS.map((d) => (
                      <div
                        key={d.value}
                        className="flex items-center justify-between p-2 bg-nx-surface-2 rounded-xl border border-nx-border"
                      >
                        <span className="text-xs font-bold text-nx-ink">{d.label}</span>
                        <input
                          type="number"
                          min="0"
                          value={denomsUsd[d.value] || ''}
                          onChange={(e) => handleDenomUsdChange(d.value, e.target.value)}
                          placeholder="0"
                          className="w-16 px-2 py-1.5 bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-mono text-center text-nx-ink focus:border-nx-ink focus:outline-hidden min-h-[44px]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1.5">
                  Efectivo total contado (C$)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-nx-ink-3">
                    C$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    data-testid="close-shift-direct-nio"
                    value={directAmountNioStr}
                    onChange={(e) => handleDirectAmountNioChange(e.target.value)}
                    placeholder="0.00"
                    required
                    className="w-full pl-11 pr-3 py-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-base font-bold text-nx-ink focus:bg-nx-surface focus:border-nx-ink focus:outline-hidden transition-colors min-h-[44px]"
                  />
                </div>
              </div>

              {policies.multiCurrencyEnabled && (
                <div>
                  <label className="block text-xs font-semibold text-nx-ink-2 mb-1.5">
                    Efectivo contado en Dólares (US$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-nx-ink-3">
                      $
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      data-testid="close-shift-direct-usd"
                      value={directAmountUsdStr}
                      onChange={(e) => handleDirectAmountUsdChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-9 pr-3 py-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-base font-bold text-nx-ink focus:bg-nx-surface focus:border-nx-ink focus:outline-hidden transition-colors min-h-[44px]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Resumen del conteo antes de enviar */}
          <div className="p-3 bg-nx-surface-2 rounded-2xl border border-nx-border-strong space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-nx-ink-2">Total contado:</span>
              <span className="font-mono font-bold text-nx-ink text-sm">
                {formatCurrency(effectiveClosingCash)}
              </span>
            </div>
            {!isBlind && (
              <div className="flex justify-between pt-1 border-t border-nx-border-strong">
                <span className="text-nx-ink-2">Diferencia:</span>
                <span
                  className={`font-mono font-bold ${
                    Math.abs(difference) <= tolerance
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : difference < 0
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-blue-700 dark:text-blue-300'
                  }`}
                >
                  {formatCurrency(difference)}
                </span>
              </div>
            )}
          </div>

          {/* Campos de motivo, nota y autorización (si el API los pidió o si hay descuadre visible) */}
          {requiresDiscrepancyFields && (
            <div
              data-testid="close-shift-discrepancy-fields"
              className="p-4 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl space-y-3"
            >
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 text-xs font-bold">
                <WarningCircle size={18} />
                <span>
                  {isBlind
                    ? 'Se requiere motivo y nota para completar el cierre'
                    : 'Descuadre fuera de tolerancia detectado'}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                  Motivo del descuadre (obligatorio)
                </label>
                <select
                  data-testid="close-shift-reason-select"
                  value={discrepancyReason}
                  onChange={(e) => setDiscrepancyReason(e.target.value)}
                  className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink focus:outline-hidden min-h-[44px] cursor-pointer"
                >
                  {DISCREPANCY_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                  Nota explicativa {discrepancyReason === 'OTRO' ? '(mínimo 10 caracteres)' : '(obligatoria)'}
                </label>
                <input
                  type="text"
                  data-testid="close-shift-note-input"
                  value={discrepancyNote}
                  onChange={(e) => setDiscrepancyNote(e.target.value)}
                  placeholder="Detalle o justificación de la diferencia"
                  required
                  className="w-full px-3.5 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink focus:outline-hidden min-h-[44px]"
                />
              </div>

              {/* PIN de autorización si no es supervisor y la política lo exige */}
              {requiresPinField && (
                <div>
                  <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                    PIN del encargado (obligatorio)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3">
                      <Key size={16} />
                    </span>
                    <input
                      type="password"
                      maxLength={6}
                      data-testid="close-shift-pin-input"
                      value={authorizerPin}
                      onChange={(e) => setAuthorizerPin(e.target.value)}
                      placeholder="PIN de autorización"
                      required
                      className="w-full pl-10 pr-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs font-mono text-nx-ink focus:outline-hidden min-h-[44px]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notas generales opcionales */}
          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1.5">
              Observaciones adicionales (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas generales del turno"
              className="w-full px-3.5 py-2.5 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink focus:bg-nx-surface focus:outline-hidden min-h-[44px]"
            />
          </div>

          {/* Footer Submit */}
          <div className="pt-2">
            <button
              type="submit"
              data-testid="close-shift-submit-btn"
              disabled={isClosing}
              className="w-full py-3 px-4 bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-xs font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
            >
              {isClosing ? (
                <>
                  <CircleNotch size={18} className="animate-spin" />
                  <span>Procesando cierre de caja...</span>
                </>
              ) : (
                <span>Confirmar y cerrar turno de caja</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
