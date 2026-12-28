import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Printer,
  FilePdf,
  WarningCircle,
  ArrowsClockwise,
  CheckCircle,
  FileText,
  Receipt,
} from "@phosphor-icons/react";
import { ReportDocument, ReportModalOption } from "../../types/report";
import {
  buildReportPdfHtml,
  downloadReportPdfDocument,
  printReportHtmlViaIframe,
} from "../../utils/reportPdfHtml";
import { buildSuggestedReportPdfName } from "../../utils/reportHelpers";
import {
  getSavedPreventaPrintFormat,
  setSavedPreventaPrintFormat,
  type PreventaPaperFormat,
} from "../../utils/preventaPrintFormat";

interface ReportPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: ReportDocument | null;
  isPreparing?: boolean;
  options?: ReportModalOption[];
  headerContent?: React.ReactNode;
  allowThermal80?: boolean;
}

export const ReportPrintModal: React.FC<ReportPrintModalProps> = ({
  isOpen,
  onClose,
  document,
  isPreparing = false,
  options = [],
  headerContent,
  allowThermal80 = false,
}) => {
  const [paperFormat, setPaperFormat] = useState<PreventaPaperFormat>(() =>
    getSavedPreventaPrintFormat(),
  );
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [isSavingPdf, setIsSavingPdf] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen && allowThermal80) {
      setPaperFormat(getSavedPreventaPrintFormat());
    }
  }, [isOpen, allowThermal80]);

  const effectiveDocument = useMemo<ReportDocument | null>(() => {
    if (!document) return null;
    if (!allowThermal80) return document;
    return {
      ...document,
      paperFormat,
    };
  }, [document, allowThermal80, paperFormat]);

  const isThermal80 = allowThermal80 && paperFormat === "thermal80";

  const handlePaperFormatChange = (next: PreventaPaperFormat) => {
    setPaperFormat(next);
    setSavedPreventaPrintFormat(next);
  };

  useEffect(() => {
    setFeedback(null);
  }, [isOpen, effectiveDocument]);

  const previewHtml = useMemo(() => {
    if (!effectiveDocument) return "";
    try {
      return buildReportPdfHtml(effectiveDocument);
    } catch (err) {
      console.error(
        "[ReportPrintModal] Error construyendo HTML de reporte:",
        err,
      );
      return '<div style="padding:20px;color:red;">Error al generar la vista previa del reporte.</div>';
    }
  }, [effectiveDocument]);

  const suggestedPdfName = useMemo(() => {
    if (!effectiveDocument) return "Reporte.pdf";
    return buildSuggestedReportPdfName(effectiveDocument);
  }, [effectiveDocument]);

  if (!isOpen) return null;

  const handlePrint = async () => {
    if (!effectiveDocument || isPrinting || isSavingPdf || isPreparing) return;
    setIsPrinting(true);
    setFeedback(null);

    try {
      await printReportHtmlViaIframe(
        previewHtml,
        suggestedPdfName.replace(/\.pdf$/, ""),
      );
      setFeedback({
        type: "success",
        message: "Diálogo de impresión del navegador abierto.",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "No se pudo abrir el diálogo de impresión.",
      });
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSavePdf = async () => {
    if (!effectiveDocument || isSavingPdf || isPrinting || isPreparing) return;
    setIsSavingPdf(true);
    setFeedback(null);

    try {
      await downloadReportPdfDocument(effectiveDocument);
      setFeedback({
        type: "success",
        message: `PDF preparado: ${suggestedPdfName}`,
      });
    } catch (err: any) {
      console.warn(
        "[ReportPrintModal] Falló generación directa jsPDF, abriendo diálogo nativo:",
        err,
      );
      try {
        await printReportHtmlViaIframe(
          previewHtml,
          suggestedPdfName.replace(/\.pdf$/, ""),
        );
        setFeedback({
          type: "success",
          message: 'Usá "Guardar como PDF" en el diálogo del navegador.',
        });
      } catch (innerErr: any) {
        setFeedback({
          type: "error",
          message:
            innerErr?.message || "Error al generar o guardar el archivo PDF.",
        });
      }
    } finally {
      setIsSavingPdf(false);
    }
  };

  const rowCount = effectiveDocument?.rowCount || 0;
  const isLargeDocument = rowCount > 150;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-print-modal-title"
        className="bg-nx-surface rounded-2xl shadow-2xl border border-nx-border-strong w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-nx-border bg-nx-surface">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shadow-xs">
              <Printer size={18} weight="bold" />
            </div>
            <div>
              <h2
                id="report-print-modal-title"
                className="text-sm sm:text-base font-bold text-nx-ink tracking-tight"
              >
                Imprimir reporte
              </h2>
              <p className="text-xs text-nx-ink-2">
                {effectiveDocument?.title
                  ? `${effectiveDocument.title} · ${isThermal80 ? "Rollo 80 mm" : "Hoja carta (PDF)"}`
                  : isThermal80
                    ? "Vista previa en rollo 80 mm"
                    : "Vista previa de hoja carta"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
            title="Cerrar modal"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Controles personalizados (ej. modo Hoja de ruta y título) */}
        {headerContent && (
          <div className="px-5 py-3 bg-nx-surface border-b border-nx-border">
            {headerContent}
          </div>
        )}

        {/* Barra de opciones y avisos */}
        <div className="px-5 py-2.5 bg-nx-surface-2 border-b border-nx-border flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Opciones configurables del reporte + selector de papel (solo cuando allowThermal80 está activo) */}
          <div className="flex items-center gap-3 flex-wrap">
            {allowThermal80 && (
              <div
                role="group"
                aria-label="Tamaño de papel"
                className="inline-flex rounded-xl border border-nx-border-strong bg-nx-surface p-0.5 gap-0.5"
              >
                <button
                  type="button"
                  data-testid="report-format-letter"
                  aria-pressed={!isThermal80}
                  disabled={isPreparing}
                  onClick={() => handlePaperFormatChange("letter")}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                    !isThermal80
                      ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink"
                      : "text-nx-ink-2 hover:text-nx-ink"
                  }`}
                >
                  <FileText size={14} weight="bold" />
                  <span>Carta</span>
                </button>
                <button
                  type="button"
                  data-testid="report-format-thermal80"
                  aria-pressed={isThermal80}
                  disabled={isPreparing}
                  onClick={() => handlePaperFormatChange("thermal80")}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                    isThermal80
                      ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink"
                      : "text-nx-ink-2 hover:text-nx-ink"
                  }`}
                >
                  <Receipt size={14} weight="bold" />
                  <span>Rollo 80 mm</span>
                </button>
              </div>
            )}

            {options.map((opt) => (
              <label
                key={opt.id}
                className="flex items-center gap-2 text-xs font-medium text-nx-ink-2 cursor-pointer select-none hover:text-nx-ink"
              >
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.onChange(e.target.checked)}
                  disabled={isPreparing}
                  className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink w-4 h-4 cursor-pointer"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <div className="text-xs text-nx-ink-2 font-mono">
            {rowCount} {rowCount === 1 ? "fila" : "filas"} en el filtro
          </div>
        </div>

        {/* Aviso de más de 150 filas */}
        {isLargeDocument && (
          <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
            <WarningCircle
              size={16}
              className="text-amber-600 dark:text-amber-300 shrink-0"
              weight="fill"
            />
            <span>
              Este reporte tiene <strong>{rowCount}</strong> filas. El PDF puede
              tener varias páginas.
            </span>
          </div>
        )}

        {/* Feedback de estado */}
        {feedback && (
          <div
            className={`px-5 py-2 text-xs flex items-center gap-2 border-b ${
              feedback.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60"
                : "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle
                size={15}
                weight="fill"
                className="text-emerald-600 dark:text-emerald-300 shrink-0"
              />
            ) : (
              <WarningCircle
                size={15}
                weight="fill"
                className="text-red-600 dark:text-red-300 shrink-0"
              />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
        )}

        {/* Área de Vista Previa (Hoja Carta) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-nx-surface-2/80 flex justify-center">
          {isPreparing ? (
            <div className="m-auto text-center space-y-2 py-16">
              <div className="w-8 h-8 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-medium text-nx-ink-2">
                Preparando reporte...
              </p>
            </div>
          ) : !effectiveDocument ? (
            <div className="m-auto text-center py-16 text-xs text-nx-ink-3">
              No hay documento para previsualizar.
            </div>
          ) : (
            <div
              data-print-light="true"
              className={`paper-surface w-full bg-white rounded-xl shadow-lg border border-gray-200/90 overflow-hidden flex flex-col min-h-[580px] ${
                isThermal80 ? "max-w-[340px]" : "max-w-[780px]"
              }`}
            >
              {/* Vista previa real mediante iframe con aislamiento de estilos */}
              <iframe
                title="Vista previa del reporte"
                srcDoc={previewHtml}
                className="w-full h-[62vh] border-0"
              />
            </div>
          )}
        </div>

        {/* Footer con botones de acción */}
        <div className="px-5 py-3.5 bg-nx-surface border-t border-nx-border flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-nx-ink-2 truncate max-w-sm hidden sm:block">
            Archivo sugerido:{" "}
            <span className="font-mono text-nx-ink-2">{suggestedPdfName}</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors shadow-2xs cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              onClick={handleSavePdf}
              disabled={isSavingPdf || isPreparing || !effectiveDocument}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Guardar archivo PDF"
            >
              {isSavingPdf ? (
                <ArrowsClockwise size={14} className="animate-spin" />
              ) : (
                <FilePdf size={15} weight="bold" />
              )}
              <span>Guardar PDF</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting || isPreparing || !effectiveDocument}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Abrir diálogo de impresión del navegador"
            >
              {isPrinting ? (
                <ArrowsClockwise size={14} className="animate-spin" />
              ) : (
                <Printer size={15} weight="bold" />
              )}
              <span>Imprimir</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
