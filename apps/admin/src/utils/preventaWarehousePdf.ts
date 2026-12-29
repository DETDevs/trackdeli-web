import { jsPDF } from 'jspdf';
import type {
  PreventaLoadingListResponse,
  PreventaPickSheet,
} from 'api-client';
import type { ReportDocument, ReportPaperFormat } from '../types/report';
import {
  formatCordobas,
  formatHumanDateYmd,
  formatPaymentCondition,
  formatPreorderStatus,
} from './preventaFormatters';

export interface LoadingListDocumentData {
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessTaxId?: string | null;
  deliveryDate: string;
  routeName: string;
  loadingList: PreventaLoadingListResponse;
  printedBy: string;
  printedAt: string;
}

export interface PickSheetsDocumentData {
  businessName: string;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessTaxId?: string | null;
  deliveryDate: string;
  routeName: string;
  sheets: PreventaPickSheet[];
  printedBy: string;
  printedAt: string;
}

function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtQty(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 1000) / 1000);
}

function safePdfText(text: string | null | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2192/g, ' -> ')
    .replace(/\u00B7/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildLoadingListReportDocument(data: LoadingListDocumentData): ReportDocument {
  const slugDate = (data.deliveryDate || 'fecha').replace(/[^0-9-]/g, '');
  return {
    reportKey: 'preventa_loading_list',
    reportSlug: 'Lista_de_carga',
    title: 'Lista de carga',
    variant: 'loadingList',
    business: {
      businessName: data.businessName,
      address: data.businessAddress || null,
      phone: data.businessPhone || null,
      taxId: data.businessTaxId || null,
      showBusinessName: true,
    },
    period: {
      label: `Entrega ${formatHumanDateYmd(data.deliveryDate)}`,
      fromFormatted: data.deliveryDate,
      toFormatted: data.deliveryDate,
      fromSlug: slugDate,
      toSlug: slugDate,
    },
    filtersText: `Ruta: ${data.routeName} · ${data.loadingList.summary.ordersCount} pedidos`,
    printedBy: data.printedBy,
    printedAt: data.printedAt,
    rowCount: data.loadingList.products.length,
    sections: [],
    footerText: `${data.businessName} · Lista de carga de preventa`,
    loadingListData: data,
  };
}

export function buildPickSheetsReportDocument(data: PickSheetsDocumentData): ReportDocument {
  const slugDate = (data.deliveryDate || 'fecha').replace(/[^0-9-]/g, '');
  return {
    reportKey: 'preventa_pick_sheets',
    reportSlug: 'Hojas_de_pedido',
    title: 'Hojas de pedido',
    variant: 'pickSheets',
    business: {
      businessName: data.businessName,
      address: data.businessAddress || null,
      phone: data.businessPhone || null,
      taxId: data.businessTaxId || null,
      showBusinessName: true,
    },
    period: {
      label: `Entrega ${formatHumanDateYmd(data.deliveryDate)}`,
      fromFormatted: data.deliveryDate,
      toFormatted: data.deliveryDate,
      fromSlug: slugDate,
      toSlug: slugDate,
    },
    filtersText: `Ruta: ${data.routeName} · ${data.sheets.length} ${
      data.sheets.length === 1 ? 'hoja' : 'hojas'
    }`,
    printedBy: data.printedBy,
    printedAt: data.printedAt,
    rowCount: data.sheets.length,
    sections: [],
    footerText: `${data.businessName} · Hojas de pedido de preventa`,
    pickSheetsData: data,
  };
}

const THERMAL_80_BASE_CSS = `
    @page { size: 80mm auto; margin: 0; }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      width: 72mm;
      max-width: 72mm;
      margin: 0 auto;
      padding: 3mm 1mm 6mm 1mm;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      line-height: 1.35;
      color: #0F172A;
      background: #FFFFFF;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .biz-name {
      font-size: 13.5px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      line-height: 1.25;
      word-break: break-word;
    }
    .biz-meta {
      font-size: 10px;
      color: #334155;
      text-align: center;
      margin-top: 1px;
      word-break: break-word;
    }
    .doc-title {
      font-size: 13px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      letter-spacing: 0.3px;
    }
    .pv-number {
      font-size: 16px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      margin-top: 2px;
      letter-spacing: 0.3px;
    }
    .divider {
      border-top: 1px dashed #64748B;
      margin: 6px 0;
    }
    .divider-double {
      border-top: 2px dashed #1E293B;
      margin: 7px 0;
    }
    .section-heading {
      font-size: 10.5px;
      font-weight: 800;
      color: #000000;
      margin-bottom: 3px;
      text-transform: uppercase;
      letter-spacing: 0.2px;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      font-size: 10.5px;
      margin-bottom: 2px;
    }
    .meta-label { color: #334155; flex-shrink: 0; }
    .meta-val { color: #0F172A; font-weight: 600; text-align: right; word-break: break-word; }
    .info-line {
      font-size: 10.5px;
      color: #1E293B;
      margin-bottom: 2px;
      word-break: break-word;
    }
    .item-block {
      padding: 5px 0;
      border-bottom: 1px dashed #CBD5E1;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .item-block:last-child { border-bottom: none; }
    .item-head {
      display: flex;
      align-items: flex-start;
      gap: 6px;
    }
    .check-box {
      display: inline-block;
      width: 13px;
      height: 13px;
      border: 1.5px solid #0F172A;
      border-radius: 2px;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .item-name {
      font-size: 11px;
      font-weight: 700;
      color: #0F172A;
      word-break: break-word;
    }
    .item-sub {
      font-size: 10px;
      color: #334155;
      margin-top: 1.5px;
      word-break: break-word;
    }
    .item-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      font-size: 10.5px;
      margin-top: 2px;
    }
    .shortage-note {
      font-size: 10px;
      color: #92400E;
      font-weight: 600;
      margin-top: 2px;
      word-break: break-word;
    }
    .grand-total {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      font-size: 13px;
      font-weight: 800;
      color: #000000;
      padding: 3px 0;
    }
    .sig-block {
      margin-top: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-space { height: 28px; }
    .sig-line {
      border-top: 1px solid #0F172A;
      padding-top: 3px;
      text-align: center;
      font-size: 10px;
      font-weight: 600;
      color: #1E293B;
    }
    .footer-note {
      margin-top: 8px;
      text-align: center;
      font-size: 9.5px;
      color: #475569;
      word-break: break-word;
    }
    .pick-sheet-80 {
      padding-bottom: 4mm;
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }
    @media screen {
      .pick-sheet-80.page-break {
        border-bottom: 2px dotted #94A3B8;
        margin-bottom: 8mm;
        padding-bottom: 6mm;
      }
    }
    @media print {
      body {
        width: 72mm;
        max-width: 72mm;
        margin: 0 auto !important;
        padding: 2mm 1mm 4mm 1mm !important;
      }
      .pick-sheet-80.page-break {
        border-bottom: none;
        margin-bottom: 0;
      }
    }
`;

function buildLoadingListHtml80(data: LoadingListDocumentData): string {
  const { loadingList } = data;
  const activeProducts = loadingList.products.filter(
    (prod) => Number(prod.totalBaseQty) > 0,
  );
  const itemsHtml =
    activeProducts.length === 0
      ? `<div class="center info-line" style="padding:10px 0;color:#475569;">No hay productos para cargar en este filtro.</div>`
      : activeProducts
          .map((prod) => {
            const code = prod.sku || prod.barcode || '';
            const totalBaseLabel = `${fmtQty(prod.totalBaseQty)} ${prod.baseUnit || 'unidades'}`;
            const breakdown = prod.breakdownLabel && prod.breakdownLabel !== totalBaseLabel
              ? prod.breakdownLabel
              : '';
            return `
              <div class="item-block">
                <div class="item-head">
                  <span class="check-box"></span>
                  <div style="min-width:0;flex:1;">
                    <div class="item-name">${escapeHtml(prod.name)}</div>
                    ${code ? `<div class="item-sub mono">Cód.: ${escapeHtml(code)}</div>` : ''}
                    <div class="item-row">
                      <span>Total base:</span>
                      <span class="mono bold">${escapeHtml(totalBaseLabel)}</span>
                    </div>
                    ${breakdown ? `<div class="item-sub"><strong>Cargar:</strong> ${escapeHtml(breakdown)}</div>` : ''}
                  </div>
                </div>
              </div>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Lista de carga 80 mm - ${escapeHtml(data.deliveryDate)}</title>
  <style>${THERMAL_80_BASE_CSS}</style>
</head>
<body>
  <div class="biz-name">${escapeHtml(data.businessName)}</div>
  ${data.businessTaxId ? `<div class="biz-meta">RUC: ${escapeHtml(data.businessTaxId)}</div>` : ''}
  ${data.businessAddress ? `<div class="biz-meta">${escapeHtml(data.businessAddress)}</div>` : ''}
  ${data.businessPhone ? `<div class="biz-meta">Tel.: ${escapeHtml(data.businessPhone)}</div>` : ''}

  <div class="divider-double"></div>
  <div class="doc-title">LISTA DE CARGA</div>
  <div class="divider"></div>

  <div class="meta-row"><span class="meta-label">Entrega:</span><span class="meta-val">${escapeHtml(formatHumanDateYmd(data.deliveryDate))} (${escapeHtml(data.deliveryDate)})</span></div>
  <div class="meta-row"><span class="meta-label">Ruta:</span><span class="meta-val">${escapeHtml(data.routeName)}</span></div>
  <div class="meta-row"><span class="meta-label">Pedidos:</span><span class="meta-val">${loadingList.summary.ordersCount} (${loadingList.summary.customersCount} clientes)</span></div>
  <div class="meta-row"><span class="meta-label">Total est.:</span><span class="meta-val mono">${escapeHtml(formatCordobas(loadingList.summary.totalAmount))}</span></div>
  <div class="meta-row"><span class="meta-label">Impreso:</span><span class="meta-val">${escapeHtml(data.printedAt)}</span></div>

  <div class="divider-double"></div>
  <div class="section-heading">Productos por cargar (${activeProducts.length})</div>
  <div>${itemsHtml}</div>

  <div class="divider-double"></div>
  <div class="sig-block">
    <div class="sig-space"></div>
    <div class="sig-line">Firma de quien carga</div>
  </div>
  <div class="sig-block">
    <div class="sig-space"></div>
    <div class="sig-line">Nombre y hora de despacho</div>
  </div>

  <div class="divider"></div>
  <div class="footer-note">${escapeHtml(data.businessName)} · Preventa · Impreso por ${escapeHtml(data.printedBy)}</div>
</body>
</html>`;
}

export function buildLoadingListHtml(
  data: LoadingListDocumentData,
  paperFormat: ReportPaperFormat = 'letter',
): string {
  if (paperFormat === 'thermal80') {
    return buildLoadingListHtml80(data);
  }
  const { loadingList } = data;
  const activeProducts = loadingList.products.filter(
    (prod) => Number(prod.totalBaseQty) > 0,
  );
  const rowsHtml =
    activeProducts.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:24px;color:#6B7280;">No hay productos para cargar en este filtro.</td></tr>`
      : activeProducts
          .map((prod) => {
            const code = prod.sku || prod.barcode || '—';
            const totalBaseLabel = `${fmtQty(prod.totalBaseQty)} ${prod.baseUnit || 'unidades'}`;
            return `
              <tr>
                <td class="mono">${escapeHtml(code)}</td>
                <td>
                  <div class="prod-name">${escapeHtml(prod.name)}</div>
                </td>
                <td class="right mono bold">${escapeHtml(totalBaseLabel)}</td>
                <td>${escapeHtml(prod.breakdownLabel || totalBaseLabel)}</td>
                <td class="center"><span class="check-box"></span></td>
              </tr>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Lista de carga - ${escapeHtml(data.deliveryDate)}</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: 12px;
      line-height: 1.4;
      color: #111827;
      background: #FFFFFF;
      padding: 20px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #111827;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .biz-name { font-size: 16px; font-weight: 800; color: #0F0F0F; }
    .biz-meta { font-size: 11px; color: #4B5563; margin-top: 2px; }
    .doc-title { font-size: 18px; font-weight: 800; text-align: right; color: #0F0F0F; }
    .doc-sub { font-size: 11px; color: #4B5563; text-align: right; margin-top: 2px; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 16px;
      padding: 10px 12px;
      background: #F9FAFB;
      border: 1px solid #E5E7EB;
      border-radius: 8px;
    }
    .meta-label { font-size: 10px; color: #6B7280; font-weight: 600; }
    .meta-val { font-size: 13px; font-weight: 700; color: #111827; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    th {
      background: #F3F4F6;
      border-top: 1.5px solid #111827;
      border-bottom: 1.5px solid #111827;
      padding: 8px 8px;
      text-align: left;
      font-size: 11px;
      font-weight: 700;
      color: #111827;
    }
    td {
      border-bottom: 1px solid #E5E7EB;
      padding: 8px 8px;
      vertical-align: middle;
      font-size: 12px;
    }
    .right { text-align: right; }
    .center { text-align: center; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .bold { font-weight: 700; }
    .prod-name { font-weight: 600; color: #111827; }
    .check-box {
      display: inline-block;
      width: 16px;
      height: 16px;
      border: 1.5px solid #111827;
      border-radius: 3px;
    }
    .signatures {
      margin-top: 32px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      page-break-inside: avoid;
    }
    .sig-line {
      border-top: 1.5px solid #111827;
      padding-top: 6px;
      text-align: center;
      font-size: 11px;
      font-weight: 600;
      color: #374151;
    }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #E5E7EB;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #6B7280;
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <header class="header">
    <div>
      <div class="biz-name">${escapeHtml(data.businessName)}</div>
      ${data.businessTaxId ? `<div class="biz-meta">RUC: ${escapeHtml(data.businessTaxId)}</div>` : ''}
      ${data.businessAddress ? `<div class="biz-meta">${escapeHtml(data.businessAddress)}</div>` : ''}
      ${data.businessPhone ? `<div class="biz-meta">Tel.: ${escapeHtml(data.businessPhone)}</div>` : ''}
    </div>
    <div>
      <div class="doc-title">Lista de carga</div>
      <div class="doc-sub">Entrega: ${escapeHtml(formatHumanDateYmd(data.deliveryDate))} (${escapeHtml(data.deliveryDate)})</div>
      <div class="doc-sub">Impreso: ${escapeHtml(data.printedAt)}</div>
    </div>
  </header>

  <section class="meta-grid">
    <div>
      <div class="meta-label">Fecha de entrega</div>
      <div class="meta-val">${escapeHtml(data.deliveryDate)}</div>
    </div>
    <div>
      <div class="meta-label">Ruta</div>
      <div class="meta-val">${escapeHtml(data.routeName)}</div>
    </div>
    <div>
      <div class="meta-label">Pedidos</div>
      <div class="meta-val">${loadingList.summary.ordersCount} (${loadingList.summary.customersCount} clientes)</div>
    </div>
    <div>
      <div class="meta-label">Total estimado</div>
      <div class="meta-val">${escapeHtml(formatCordobas(loadingList.summary.totalAmount))}</div>
    </div>
  </section>

  <table>
    <thead>
      <tr>
        <th style="width: 15%;">Código</th>
        <th style="width: 31%;">Producto</th>
        <th class="right" style="width: 16%;">Total base</th>
        <th style="width: 28%;">Desglose para cargar</th>
        <th class="center" style="width: 10%;">Cargado</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <section class="signatures">
    <div>
      <div style="height: 36px;"></div>
      <div class="sig-line">Firma de quien carga</div>
    </div>
    <div>
      <div style="height: 36px;"></div>
      <div class="sig-line">Nombre y hora de despacho</div>
    </div>
  </section>

  <footer class="footer">
    <span>${escapeHtml(data.businessName)} · Preventa</span>
    <span>Impreso por ${escapeHtml(data.printedBy)}</span>
  </footer>
</body>
</html>`;
}

function buildPickSheetsHtml80(data: PickSheetsDocumentData): string {
  const pagesHtml =
    data.sheets.length === 0
      ? `<div class="center info-line" style="padding:14px 0;color:#475569;">No hay pedidos para imprimir en este filtro.</div>`
      : data.sheets
          .map((sheet, idx) => {
            const condLabel =
              (sheet.paymentCondition || '').toUpperCase() === 'CREDITO'
                ? `Crédito${sheet.creditTermDays ? ` (${sheet.creditTermDays} días)` : ''}`
                : formatPaymentCondition(sheet.paymentCondition);

            const itemsHtml = sheet.items
              .map((it) => {
                const prepQty = Number(it.preparedQty);
                const bonusQty = Number(it.bonusQty || 0);
                const totalOut = Math.round((prepQty + bonusQty) * 1000) / 1000;
                const isZero = totalOut <= 0;
                const hasShortage = !isZero && totalOut < Number(it.orderedQty);
                const isOverCharged = prepQty > Number(it.orderedQty) + 0.0001;
                const effectiveSubtotal = isZero ? 0 : it.lineTotal;
                const bonusRowHtml =
                  bonusQty > 0
                    ? `
                      <div class="item-row" style="color:#15803D;font-weight:700;margin-top:2px;">
                        <span>Regalía: ${escapeHtml(fmtQty(bonusQty))} ${escapeHtml(it.unitName)}</span>
                        <span class="mono">C$ 0.00</span>
                      </div>
                    `
                    : '';
                return `
                  <div class="item-block" ${isZero ? 'style="opacity:0.75;"' : ''}>
                    <div class="item-name"${isZero ? ' style="text-decoration:line-through;color:#64748B;"' : ''}>${escapeHtml(it.productName)}</div>
                    <div class="item-row">
                      <span>${
                        isZero
                          ? `<strong style="color:#991B1B;">NO SALE (0)</strong> · Ped: ${escapeHtml(fmtQty(it.orderedQty))} ${escapeHtml(it.unitName)}`
                          : `Ped: ${escapeHtml(fmtQty(it.orderedQty))} · Sale: <strong>${escapeHtml(fmtQty(prepQty))}</strong> ${escapeHtml(it.unitName)}`
                      }</span>
                      <span class="mono bold">${escapeHtml(formatCordobas(effectiveSubtotal))}</span>
                    </div>
                    <div class="item-sub mono">P. unit.: ${escapeHtml(formatCordobas(it.unitPrice))}</div>
                    ${bonusRowHtml}
                    ${
                      isZero
                        ? `<div class="shortage-note" style="color:#991B1B;">No sale (pedido ${escapeHtml(
                            fmtQty(it.orderedQty),
                          )})${it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''}</div>`
                        : hasShortage
                          ? `<div class="shortage-note">Ajuste de bodega: pedido ${escapeHtml(
                              fmtQty(it.orderedQty),
                            )}, salen ${escapeHtml(fmtQty(totalOut))}${
                              it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''
                            }</div>`
                          : isOverCharged
                            ? `<div class="shortage-note" style="color:#15803D;">Despacho adicional: pedido ${escapeHtml(
                                fmtQty(it.orderedQty),
                              )}, salen ${escapeHtml(fmtQty(totalOut))}${
                                it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''
                              }</div>`
                            : ''
                    }
                  </div>
                `;
              })
              .join('');

            return `
              <article class="pick-sheet-80 ${idx < data.sheets.length - 1 ? 'page-break' : ''}">
                <div class="biz-name">${escapeHtml(data.businessName)}</div>
                ${data.businessTaxId ? `<div class="biz-meta">RUC: ${escapeHtml(data.businessTaxId)}</div>` : ''}
                ${data.businessAddress ? `<div class="biz-meta">${escapeHtml(data.businessAddress)}</div>` : ''}
                ${data.businessPhone ? `<div class="biz-meta">Tel.: ${escapeHtml(data.businessPhone)}</div>` : ''}

                <div class="divider-double"></div>
                <div class="doc-title">HOJA DE PEDIDO</div>
                <div class="pv-number">${escapeHtml(sheet.orderNumber)}</div>
                ${
                  data.sheets.length > 1
                    ? `<div class="biz-meta">Hoja ${idx + 1} de ${data.sheets.length}</div>`
                    : ''
                }
                <div class="divider"></div>

                <div class="meta-row"><span class="meta-label">Entrega:</span><span class="meta-val">${escapeHtml(formatHumanDateYmd(sheet.deliveryDate))} (${escapeHtml(sheet.deliveryDate)})</span></div>
                <div class="meta-row"><span class="meta-label">Estado:</span><span class="meta-val">${escapeHtml(formatPreorderStatus(sheet.status))}</span></div>
                <div class="meta-row"><span class="meta-label">Vendedor:</span><span class="meta-val">${escapeHtml(sheet.seller.name)}</span></div>
                <div class="meta-row"><span class="meta-label">Ruta:</span><span class="meta-val">${escapeHtml(sheet.route?.name || 'Sin ruta')}</span></div>
                <div class="meta-row"><span class="meta-label">Condición:</span><span class="meta-val">${escapeHtml(condLabel)}</span></div>

                <div class="divider"></div>
                <div class="section-heading">Datos del cliente</div>
                <div class="info-line bold">${escapeHtml(sheet.customer.name)}</div>
                ${sheet.customer.contactName ? `<div class="info-line">Contacto: ${escapeHtml(sheet.customer.contactName)}</div>` : ''}
                ${sheet.customer.ruc ? `<div class="info-line">RUC: ${escapeHtml(sheet.customer.ruc)}</div>` : ''}
                ${sheet.customer.phone ? `<div class="info-line">Tel.: ${escapeHtml(sheet.customer.phone)}</div>` : ''}
                ${sheet.customer.address ? `<div class="info-line">Dir.: ${escapeHtml(sheet.customer.address)}</div>` : ''}
                ${sheet.customer.reference ? `<div class="info-line">Ref.: ${escapeHtml(sheet.customer.reference)}</div>` : ''}
                ${sheet.notes ? `<div class="info-line"><strong>Notas:</strong> ${escapeHtml(sheet.notes)}</div>` : ''}

                <div class="divider"></div>
                <div class="section-heading">Detalle de productos</div>
                <div>${itemsHtml}</div>

                <div class="divider-double"></div>
                <div class="meta-row"><span class="meta-label">Condición de pago:</span><span class="meta-val">${escapeHtml(condLabel)}</span></div>
                ${
                  sheet.previousBalance !== null && sheet.previousBalance !== undefined
                    ? `<div class="meta-row"><span class="meta-label">Saldo anterior:</span><span class="meta-val mono">${escapeHtml(formatCordobas(sheet.previousBalance))}</span></div>`
                    : ''
                }
                <div class="grand-total">
                  <span>TOTAL PEDIDO</span>
                  <span class="mono">${escapeHtml(formatCordobas(sheet.total))}</span>
                </div>

                <div class="divider"></div>
                <div class="section-heading">Recibí conforme</div>
                <div class="info-line" style="font-size:9.5px;color:#475569;">
                  Declaro haber recibido la mercadería detallada en esta hoja de pedido.
                </div>
                <div class="sig-block">
                  <div class="sig-space"></div>
                  <div class="sig-line">Firma del cliente</div>
                </div>
                <div class="sig-block">
                  <div class="sig-space"></div>
                  <div class="sig-line">Nombre de quien recibe</div>
                </div>

                <div class="divider"></div>
                <div class="footer-note">${escapeHtml(data.businessName)} · ${escapeHtml(sheet.orderNumber)} · Hoja ${idx + 1} de ${data.sheets.length}</div>
              </article>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Hojas de pedido 80 mm - ${escapeHtml(data.deliveryDate)}</title>
  <style>${THERMAL_80_BASE_CSS}</style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

export function buildPickSheetsHtml(
  data: PickSheetsDocumentData,
  paperFormat: ReportPaperFormat = 'letter',
): string {
  if (paperFormat === 'thermal80') {
    return buildPickSheetsHtml80(data);
  }
  const pagesHtml =
    data.sheets.length === 0
      ? `<div style="padding:32px;text-align:center;color:#6B7280;">No hay pedidos para imprimir en este filtro.</div>`
      : data.sheets
          .map((sheet, idx) => {
            const condLabel =
              (sheet.paymentCondition || '').toUpperCase() === 'CREDITO'
                ? `Crédito${sheet.creditTermDays ? ` (${sheet.creditTermDays} días)` : ''}`
                : formatPaymentCondition(sheet.paymentCondition);

            const itemsHtml = sheet.items
              .map((it) => {
                const prepQty = Number(it.preparedQty);
                const bonusQty = Number(it.bonusQty || 0);
                const totalOut = Math.round((prepQty + bonusQty) * 1000) / 1000;
                const isZero = totalOut <= 0;
                const hasShortage = !isZero && totalOut < Number(it.orderedQty);
                const isOverCharged = prepQty > Number(it.orderedQty) + 0.0001;
                const effectiveSubtotal = isZero ? 0 : it.lineTotal;
                const mainRow = `
                  <tr${isZero ? ' style="opacity:0.72;background:#F9FAFB;"' : ''}>
                    <td>
                      <div class="prod-name"${isZero ? ' style="text-decoration:line-through;color:#6B7280;"' : ''}>${escapeHtml(it.productName)}</div>
                      ${
                        isZero
                          ? `<div class="shortage-note" style="color:#B91C1C;font-weight:700;">NO SALE · Pedido original: ${fmtQty(
                              it.orderedQty,
                            )}${it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''}</div>`
                          : hasShortage
                            ? `<div class="shortage-note">Ajuste de bodega: pedido ${fmtQty(
                                it.orderedQty,
                              )}, salen ${fmtQty(totalOut)}${
                                it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''
                              }</div>`
                            : isOverCharged
                              ? `<div class="shortage-note" style="color:#15803D;">Despacho adicional: pedido ${fmtQty(
                                  it.orderedQty,
                                )}, salen ${fmtQty(totalOut)}${
                                  it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''
                                }</div>`
                              : ''
                      }
                    </td>
                    <td>${escapeHtml(it.unitName)}</td>
                    <td class="right mono">${fmtQty(it.orderedQty)}</td>
                    <td class="right mono bold"${isZero ? ' style="color:#B91C1C;"' : ''}>${isZero ? '0 (No sale)' : fmtQty(prepQty)}</td>
                    <td class="right mono">${escapeHtml(formatCordobas(it.unitPrice))}</td>
                    <td class="right mono bold">${escapeHtml(formatCordobas(effectiveSubtotal))}</td>
                  </tr>
                `;
                const bonusRow =
                  bonusQty > 0
                    ? `
                      <tr style="background:#F0FDF4;">
                        <td>
                          <div class="prod-name" style="color:#15803D;">${escapeHtml(it.productName)} · <strong>Regalía</strong></div>
                        </td>
                        <td>${escapeHtml(it.unitName)}</td>
                        <td class="right mono">—</td>
                        <td class="right mono bold" style="color:#15803D;">${fmtQty(bonusQty)}</td>
                        <td class="right mono" style="color:#15803D;">C$ 0.00</td>
                        <td class="right mono bold" style="color:#15803D;">C$ 0.00</td>
                      </tr>
                    `
                    : '';
                return mainRow + bonusRow;
              })
              .join('');

            return `
              <article class="pick-sheet-page ${idx < data.sheets.length - 1 ? 'page-break' : ''}">
                <header class="header">
                  <div>
                    <div class="biz-name">${escapeHtml(data.businessName)}</div>
                    ${data.businessTaxId ? `<div class="biz-meta">RUC: ${escapeHtml(data.businessTaxId)}</div>` : ''}
                    ${data.businessAddress ? `<div class="biz-meta">${escapeHtml(data.businessAddress)}</div>` : ''}
                    ${data.businessPhone ? `<div class="biz-meta">Tel.: ${escapeHtml(data.businessPhone)}</div>` : ''}
                  </div>
                  <div style="text-align:right;">
                    <div class="doc-kicker">Hoja de pedido</div>
                    <div class="pv-number">${escapeHtml(sheet.orderNumber)}</div>
                    <div class="biz-meta">Entrega: ${escapeHtml(formatHumanDateYmd(sheet.deliveryDate))} (${escapeHtml(sheet.deliveryDate)})</div>
                    <div class="biz-meta">Estado: ${escapeHtml(formatPreorderStatus(sheet.status))}</div>
                  </div>
                </header>

                <section class="info-cards">
                  <div class="info-card">
                    <div class="card-title">Datos del cliente</div>
                    <div class="client-name">${escapeHtml(sheet.customer.name)}</div>
                    ${sheet.customer.contactName ? `<div class="info-row"><strong>Contacto:</strong> ${escapeHtml(sheet.customer.contactName)}</div>` : ''}
                    ${sheet.customer.ruc ? `<div class="info-row"><strong>RUC:</strong> ${escapeHtml(sheet.customer.ruc)}</div>` : ''}
                    ${sheet.customer.phone ? `<div class="info-row"><strong>Teléfono:</strong> ${escapeHtml(sheet.customer.phone)}</div>` : ''}
                    ${sheet.customer.address ? `<div class="info-row"><strong>Dirección:</strong> ${escapeHtml(sheet.customer.address)}</div>` : ''}
                    ${sheet.customer.reference ? `<div class="info-row"><strong>Referencia:</strong> ${escapeHtml(sheet.customer.reference)}</div>` : ''}
                  </div>
                  <div class="info-card">
                    <div class="card-title">Ruta y condiciones</div>
                    <div class="info-row"><strong>Vendedor:</strong> ${escapeHtml(sheet.seller.name)}</div>
                    <div class="info-row"><strong>Ruta:</strong> ${escapeHtml(sheet.route?.name || 'Sin ruta')}</div>
                    <div class="info-row"><strong>Condición:</strong> ${escapeHtml(condLabel)}</div>
                    ${
                      sheet.previousBalance !== null && sheet.previousBalance !== undefined
                        ? `<div class="info-row"><strong>Saldo anterior:</strong> ${escapeHtml(formatCordobas(sheet.previousBalance))}</div>`
                        : ''
                    }
                    ${sheet.notes ? `<div class="info-row"><strong>Notas:</strong> ${escapeHtml(sheet.notes)}</div>` : ''}
                  </div>
                </section>

                <table>
                  <thead>
                    <tr>
                      <th style="width: 36%;">Producto</th>
                      <th style="width: 14%;">Unidad</th>
                      <th class="right" style="width: 10%;">Pedido</th>
                      <th class="right" style="width: 10%;">Sale</th>
                      <th class="right" style="width: 15%;">Precio unit.</th>
                      <th class="right" style="width: 15%;">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${itemsHtml}
                  </tbody>
                </table>

                <section class="totals-box">
                  <div class="total-row">
                    <span>Condición de pago</span>
                    <strong>${escapeHtml(condLabel)}</strong>
                  </div>
                  ${
                    sheet.previousBalance !== null && sheet.previousBalance !== undefined
                      ? `<div class="total-row">
                          <span>Saldo anterior en cartera</span>
                          <strong class="mono">${escapeHtml(formatCordobas(sheet.previousBalance))}</strong>
                        </div>`
                      : ''
                  }
                  <div class="total-row grand-total">
                    <span>Total del pedido</span>
                    <strong class="mono">${escapeHtml(formatCordobas(sheet.total))}</strong>
                  </div>
                </section>

                <section class="received-box">
                  <div class="received-title">Recibí conforme</div>
                  <p class="received-sub">
                    Declaro haber recibido la mercadería detallada en esta hoja de pedido.
                  </p>
                  <div class="sig-grid">
                    <div>
                      <div style="height: 36px;"></div>
                      <div class="sig-line">Firma del cliente</div>
                    </div>
                    <div>
                      <div style="height: 36px;"></div>
                      <div class="sig-line">Nombre de quien recibe</div>
                    </div>
                  </div>
                </section>

                <footer class="footer">
                  <span>${escapeHtml(data.businessName)} · ${escapeHtml(sheet.orderNumber)}</span>
                  <span>Hoja ${idx + 1} de ${data.sheets.length}</span>
                </footer>
              </article>
            `;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Hojas de pedido - ${escapeHtml(data.deliveryDate)}</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: 12px;
      line-height: 1.4;
      color: #111827;
      background: #F3F4F6;
      padding: 16px;
    }
    .pick-sheet-page {
      background: #FFFFFF;
      padding: 20px 22px;
      margin-bottom: 18px;
      border-radius: 8px;
      box-shadow: 0 1px 4px rgba(0,0,0,0.08);
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #111827;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .biz-name { font-size: 16px; font-weight: 800; color: #0F0F0F; }
    .biz-meta { font-size: 11px; color: #4B5563; margin-top: 2px; }
    .doc-kicker { font-size: 11px; font-weight: 700; color: #4B5563; }
    .pv-number { font-size: 20px; font-weight: 800; color: #0F0F0F; letter-spacing: 0.02em; }
    .info-cards {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 12px;
      margin-bottom: 14px;
    }
    .info-card {
      background: #F9FAFB;
      border: 1px solid #E5E7EB;
      border-radius: 8px;
      padding: 10px 12px;
    }
    .card-title { font-size: 10px; font-weight: 700; color: #6B7280; margin-bottom: 4px; }
    .client-name { font-size: 14px; font-weight: 700; color: #111827; margin-bottom: 4px; }
    .info-row { font-size: 11.5px; color: #374151; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th {
      background: #F3F4F6;
      border-top: 1.5px solid #111827;
      border-bottom: 1.5px solid #111827;
      padding: 7px 7px;
      text-align: left;
      font-size: 11px;
      font-weight: 700;
    }
    td {
      border-bottom: 1px solid #E5E7EB;
      padding: 7px 7px;
      vertical-align: top;
      font-size: 11.5px;
    }
    .right { text-align: right; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .bold { font-weight: 700; }
    .prod-name { font-weight: 600; color: #111827; }
    .shortage-note { font-size: 10.5px; color: #B45309; margin-top: 2px; }
    .totals-box {
      margin-left: auto;
      width: 52%;
      border: 1.5px solid #111827;
      border-radius: 8px;
      padding: 8px 12px;
      margin-bottom: 20px;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 3px 0;
      font-size: 11.5px;
    }
    .grand-total {
      border-top: 1px solid #D1D5DB;
      margin-top: 4px;
      padding-top: 6px;
      font-size: 14px;
    }
    .received-box {
      border: 1px solid #D1D5DB;
      border-radius: 8px;
      padding: 12px 14px;
      page-break-inside: avoid;
    }
    .received-title { font-size: 13px; font-weight: 700; color: #111827; }
    .received-sub { font-size: 10.5px; color: #6B7280; margin-top: 2px; }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 8px;
    }
    .sig-line {
      border-top: 1.5px solid #111827;
      padding-top: 5px;
      text-align: center;
      font-size: 11px;
      font-weight: 600;
      color: #374151;
    }
    .footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #E5E7EB;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #6B7280;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .pick-sheet-page { box-shadow: none; border-radius: 0; padding: 0; margin: 0; }
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

function drawThermalDashedLine(
  pdf: jsPDF,
  x1: number,
  y: number,
  x2: number,
  double = false,
  dryRun = false,
) {
  if (dryRun) return;
  pdf.setDrawColor(double ? 30 : 100, double ? 41 : 116, double ? 59 : 139);
  pdf.setLineWidth(double ? 0.45 : 0.25);
  const seg = 1.6;
  const gap = 1.1;
  let cx = x1;
  while (cx < x2) {
    const end = Math.min(cx + seg, x2);
    pdf.line(cx, y, end, y);
    if (double) {
      pdf.line(cx, y + 0.9, end, y + 0.9);
    }
    cx += seg + gap;
  }
}

function renderLoadingList80Pass(
  pdf: jsPDF,
  data: LoadingListDocumentData,
  dryRun: boolean,
): number {
  const pageW = 80;
  const marginX = 4;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;
  let y = 6;

  const drawCentered = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
  ) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(safePdfText(text), contentW) as string[];
    if (!dryRun) {
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => {
        pdf.text(ln, centerX, y + i * lineH, { align: 'center' });
      });
    }
    y += lines.length * lineH;
  };

  const drawKv = (label: string, value: string, monoVal = false) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    const cleanLabel = safePdfText(label);
    const labelW = pdf.getTextWidth(cleanLabel) + 2;
    const valW = Math.max(24, contentW - labelW);
    pdf.setFont(monoVal ? 'courier' : 'helvetica', 'bold');
    const valLines = pdf.splitTextToSize(safePdfText(value), valW) as string[];
    if (!dryRun) {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(51, 65, 85);
      pdf.text(cleanLabel, marginX, y);
      pdf.setFont(monoVal ? 'courier' : 'helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
      valLines.forEach((ln, i) => {
        pdf.text(ln, pageW - marginX, y + i * 3.6, { align: 'right' });
      });
    }
    y += Math.max(1, valLines.length) * 3.6 + 0.6;
  };

  drawCentered(data.businessName, 10.5, 'bold', [0, 0, 0], 4.2);
  if (data.businessTaxId) drawCentered(`RUC: ${data.businessTaxId}`, 7.5, 'normal', [51, 65, 85], 3.3);
  if (data.businessAddress) drawCentered(data.businessAddress, 7.5, 'normal', [51, 65, 85], 3.3);
  if (data.businessPhone) drawCentered(`Tel.: ${data.businessPhone}`, 7.5, 'normal', [51, 65, 85], 3.3);

  y += 1.5;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 4.5;

  drawCentered('LISTA DE CARGA', 10, 'bold', [0, 0, 0], 4.2);
  y += 0.8;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 4;

  const { loadingList } = data;
  drawKv('Entrega:', `${formatHumanDateYmd(data.deliveryDate)} (${data.deliveryDate})`);
  drawKv('Ruta:', data.routeName);
  drawKv(
    'Pedidos:',
    `${loadingList.summary.ordersCount} (${loadingList.summary.customersCount} clientes)`,
  );
  drawKv('Total est.:', formatCordobas(loadingList.summary.totalAmount), true);
  drawKv('Impreso:', data.printedAt);

  y += 1;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 4.5;

  const activeProducts = loadingList.products.filter((p) => Number(p.totalBaseQty) > 0);
  if (!dryRun) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(0, 0, 0);
    pdf.text(`PRODUCTOS POR CARGAR (${activeProducts.length})`, marginX, y);
  }
  y += 4;

  if (activeProducts.length === 0) {
    drawCentered('No hay productos para cargar en este filtro.', 8, 'normal', [71, 85, 105], 3.8);
    y += 2;
  } else {
    activeProducts.forEach((prod, idx) => {
      const boxSize = 3.6;
      const textX = marginX + boxSize + 2;
      const textW = pageW - marginX - textX;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      const nameLines = pdf.splitTextToSize(safePdfText(prod.name), textW) as string[];
      if (!dryRun) {
        pdf.setDrawColor(15, 23, 42);
        pdf.setLineWidth(0.35);
        pdf.rect(marginX, y - 2.6, boxSize, boxSize);
        pdf.setTextColor(15, 23, 42);
        nameLines.forEach((ln, i) => {
          pdf.text(ln, textX, y + i * 3.7);
        });
      }
      y += nameLines.length * 3.7;

      const code = safePdfText(prod.sku || prod.barcode || '');
      if (code) {
        pdf.setFont('courier', 'normal');
        pdf.setFontSize(7.5);
        if (!dryRun) {
          pdf.setTextColor(71, 85, 105);
          pdf.text(`Cód.: ${code}`, textX, y);
        }
        y += 3.3;
      }

      const totalBaseLabel = safePdfText(
        `${fmtQty(prod.totalBaseQty)} ${prod.baseUnit || 'unidades'}`,
      );
      if (!dryRun) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(51, 65, 85);
        pdf.text('Total base:', textX, y);
        pdf.setFont('courier', 'bold');
        pdf.setTextColor(15, 23, 42);
        pdf.text(totalBaseLabel, pageW - marginX, y, { align: 'right' });
      }
      y += 3.6;

      if (prod.breakdownLabel && safePdfText(prod.breakdownLabel) !== totalBaseLabel) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.8);
        const brkLines = pdf.splitTextToSize(
          safePdfText(`Cargar: ${prod.breakdownLabel}`),
          textW,
        ) as string[];
        if (!dryRun) {
          pdf.setTextColor(30, 41, 59);
          brkLines.forEach((ln, i) => {
            pdf.text(ln, textX, y + i * 3.4);
          });
        }
        y += brkLines.length * 3.4;
      }

      if (idx < activeProducts.length - 1) {
        y += 1.2;
        drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
        y += 3.8;
      } else {
        y += 1.5;
      }
    });
  }

  y += 1;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 12;

  if (!dryRun) {
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(marginX + 4, y, pageW - marginX - 4, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 41, 59);
    pdf.text('Firma de quien carga', centerX, y + 3.6, { align: 'center' });
  }
  y += 14;

  if (!dryRun) {
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(marginX + 4, y, pageW - marginX - 4, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 41, 59);
    pdf.text('Nombre y hora de despacho', centerX, y + 3.6, { align: 'center' });
  }
  y += 8;

  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;
  drawCentered(
    `${data.businessName} - Preventa - Impreso por ${data.printedBy}`,
    7.2,
    'normal',
    [71, 85, 105],
    3.2,
  );

  return y + 4;
}

function generateLoadingListPdfBlob80(data: LoadingListDocumentData): Blob {
  const probe = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });
  const heightMm = Math.max(90, Math.ceil(renderLoadingList80Pass(probe, data, true)));
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, heightMm],
  });
  renderLoadingList80Pass(pdf, data, false);
  return pdf.output('blob');
}

/**
 * Genera el PDF vectorial de la Lista de carga en hoja carta o rollo térmico 80 mm.
 */
export function generateLoadingListPdfBlob(
  data: LoadingListDocumentData,
  paperFormat: ReportPaperFormat = 'letter',
): Blob {
  if (paperFormat === 'thermal80') {
    return generateLoadingListPdfBlob80(data);
  }
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;
  let y = 16;

  const drawHeader = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(15, 15, 15);
    pdf.text(safePdfText(data.businessName), marginX, y);

    pdf.setFontSize(15);
    pdf.text('Lista de carga', pageWidth - marginX, y, { align: 'right' });

    y += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(75, 85, 99);
    const leftMeta = [
      data.businessTaxId ? `RUC: ${data.businessTaxId}` : null,
      data.businessPhone ? `Tel.: ${data.businessPhone}` : null,
    ]
      .filter(Boolean)
      .join(' - ');
    if (leftMeta) pdf.text(safePdfText(leftMeta), marginX, y);
    pdf.text(
      safePdfText(`Entrega: ${formatHumanDateYmd(data.deliveryDate)} (${data.deliveryDate})`),
      pageWidth - marginX,
      y,
      { align: 'right' },
    );

    y += 4;
    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.6);
    pdf.line(marginX, y, pageWidth - marginX, y);
    y += 5;

    // Caja resumen
    pdf.setFillColor(249, 250, 251);
    pdf.setDrawColor(229, 231, 235);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(marginX, y, contentW, 13, 2, 2, 'FD');

    const colW = contentW / 4;
    const metas = [
      ['Fecha de entrega', data.deliveryDate],
      ['Ruta', data.routeName],
      [
        'Pedidos',
        `${data.loadingList.summary.ordersCount} (${data.loadingList.summary.customersCount} clientes)`,
      ],
      ['Total estimado', formatCordobas(data.loadingList.summary.totalAmount)],
    ];
    metas.forEach(([label, val], i) => {
      const cx = marginX + i * colW + 3;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(107, 114, 128);
      pdf.text(safePdfText(label), cx, y + 4.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(17, 24, 39);
      const valLines = pdf.splitTextToSize(safePdfText(val), colW - 5);
      pdf.text(valLines[0] || '', cx, y + 10);
    });
    y += 18;
  };

  const drawTableHeader = () => {
    pdf.setFillColor(243, 244, 246);
    pdf.rect(marginX, y, contentW, 8, 'F');
    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.4);
    pdf.line(marginX, y, pageWidth - marginX, y);
    pdf.line(marginX, y + 8, pageWidth - marginX, y + 8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(17, 24, 39);
    pdf.text('Código', marginX + 2, y + 5.3);
    pdf.text('Producto', marginX + 28, y + 5.3);
    pdf.text('Total base', marginX + 114, y + 5.3, { align: 'right' });
    pdf.text('Desglose', marginX + 118, y + 5.3);
    pdf.text('Cargado', pageWidth - marginX - 2, y + 5.3, { align: 'right' });
    y += 10;
  };

  drawHeader();
  drawTableHeader();

  const activeProducts = data.loadingList.products.filter((p) => Number(p.totalBaseQty) > 0);
  if (activeProducts.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(107, 114, 128);
    pdf.text('No hay productos para cargar en este filtro.', pageWidth / 2, y + 8, {
      align: 'center',
    });
    y += 16;
  } else {
    for (const prod of activeProducts) {
      const code = safePdfText(prod.sku || prod.barcode || '-');
      const nameLines = pdf.splitTextToSize(safePdfText(prod.name), 56);
      const totalBaseLabel = safePdfText(`${fmtQty(prod.totalBaseQty)} ${prod.baseUnit || 'unidades'}`);
      const breakLines = pdf.splitTextToSize(
        safePdfText(prod.breakdownLabel || totalBaseLabel),
        50,
      );
      const rowLines = Math.max(nameLines.length, breakLines.length, 1);
      const rowH = Math.max(8, rowLines * 4.5 + 3.5);

      if (y + rowH > pageHeight - 34) {
        pdf.addPage();
        y = 16;
        drawTableHeader();
      }

      pdf.setFont('courier', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(55, 65, 81);
      pdf.text(code.slice(0, 14), marginX + 2, y + 4.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(17, 24, 39);
      pdf.text(nameLines, marginX + 28, y + 4.5);

      pdf.setFont('courier', 'bold');
      pdf.setFontSize(9);
      pdf.text(totalBaseLabel, marginX + 114, y + 4.5, { align: 'right' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(31, 41, 55);
      pdf.text(breakLines, marginX + 118, y + 4.5);

      // Casilla para tachar al cargar
      pdf.setDrawColor(17, 24, 39);
      pdf.setLineWidth(0.4);
      pdf.rect(pageWidth - marginX - 11, y + 1.5, 4.5, 4.5);

      y += rowH;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.2);
      pdf.line(marginX, y - 1, pageWidth - marginX, y - 1);
    }
  }

  // Firma de quien carga
  if (y + 28 > pageHeight - 16) {
    pdf.addPage();
    y = 24;
  } else {
    y += 14;
  }

  pdf.setDrawColor(17, 24, 39);
  pdf.setLineWidth(0.4);
  const sigW = (contentW - 20) / 2;
  pdf.line(marginX, y + 10, marginX + sigW, y + 10);
  pdf.line(marginX + sigW + 20, y + 10, pageWidth - marginX, y + 10);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(55, 65, 81);
  pdf.text('Firma de quien carga', marginX + sigW / 2, y + 15, { align: 'center' });
  pdf.text('Nombre y hora de despacho', marginX + sigW + 20 + sigW / 2, y + 15, {
    align: 'center',
  });

  // Paginado
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text(
      safePdfText(`${data.businessName} - Lista de carga - Impreso por ${data.printedBy}`),
      marginX,
      pageHeight - 9,
    );
    pdf.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 9, {
      align: 'right',
    });
  }

  return pdf.output('blob');
}

function renderSinglePickSheet80Pass(
  pdf: jsPDF,
  data: PickSheetsDocumentData,
  sheet: PreventaPickSheet,
  idx: number,
  totalSheets: number,
  dryRun: boolean,
): number {
  const pageW = 80;
  const marginX = 4;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;
  let y = 6;

  const drawCentered = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
  ) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(safePdfText(text), contentW) as string[];
    if (!dryRun) {
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => {
        pdf.text(ln, centerX, y + i * lineH, { align: 'center' });
      });
    }
    y += lines.length * lineH;
  };

  const drawKv = (label: string, value: string, monoVal = false) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    const cleanLabel = safePdfText(label);
    const labelW = pdf.getTextWidth(cleanLabel) + 2;
    const valW = Math.max(24, contentW - labelW);
    pdf.setFont(monoVal ? 'courier' : 'helvetica', 'bold');
    const valLines = pdf.splitTextToSize(safePdfText(value), valW) as string[];
    if (!dryRun) {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(51, 65, 85);
      pdf.text(cleanLabel, marginX, y);
      pdf.setFont(monoVal ? 'courier' : 'helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
      valLines.forEach((ln, i) => {
        pdf.text(ln, pageW - marginX, y + i * 3.6, { align: 'right' });
      });
    }
    y += Math.max(1, valLines.length) * 3.6 + 0.6;
  };

  const drawLeftLines = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
  ) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(safePdfText(text), contentW) as string[];
    if (!dryRun) {
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => {
        pdf.text(ln, marginX, y + i * lineH);
      });
    }
    y += lines.length * lineH + 0.4;
  };

  const condLabel =
    (sheet.paymentCondition || '').toUpperCase() === 'CREDITO'
      ? `Crédito${sheet.creditTermDays ? ` (${sheet.creditTermDays} días)` : ''}`
      : formatPaymentCondition(sheet.paymentCondition);

  drawCentered(data.businessName, 10.5, 'bold', [0, 0, 0], 4.2);
  if (data.businessTaxId) drawCentered(`RUC: ${data.businessTaxId}`, 7.5, 'normal', [51, 65, 85], 3.3);
  if (data.businessAddress) drawCentered(data.businessAddress, 7.5, 'normal', [51, 65, 85], 3.3);
  if (data.businessPhone) drawCentered(`Tel.: ${data.businessPhone}`, 7.5, 'normal', [51, 65, 85], 3.3);

  y += 1.5;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 4.5;

  drawCentered('HOJA DE PEDIDO', 9.5, 'bold', [0, 0, 0], 4);
  drawCentered(sheet.orderNumber, 12.5, 'bold', [0, 0, 0], 5);
  if (totalSheets > 1) {
    drawCentered(`Hoja ${idx + 1} de ${totalSheets}`, 7.5, 'normal', [51, 65, 85], 3.3);
  }
  y += 0.8;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawKv('Entrega:', `${formatHumanDateYmd(sheet.deliveryDate)} (${sheet.deliveryDate})`);
  drawKv('Estado:', formatPreorderStatus(sheet.status));
  drawKv('Vendedor:', sheet.seller.name);
  drawKv('Ruta:', sheet.route?.name || 'Sin ruta');
  drawKv('Condición:', condLabel);

  y += 1;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawLeftLines('DATOS DEL CLIENTE', 8, 'bold', [0, 0, 0], 3.5);
  drawLeftLines(sheet.customer.name, 9, 'bold', [15, 23, 42], 3.8);
  if (sheet.customer.contactName) {
    drawLeftLines(`Contacto: ${sheet.customer.contactName}`, 8, 'normal', [30, 41, 59], 3.4);
  }
  if (sheet.customer.ruc) {
    drawLeftLines(`RUC: ${sheet.customer.ruc}`, 8, 'normal', [30, 41, 59], 3.4);
  }
  if (sheet.customer.phone) {
    drawLeftLines(`Tel.: ${sheet.customer.phone}`, 8, 'normal', [30, 41, 59], 3.4);
  }
  if (sheet.customer.address) {
    drawLeftLines(`Dir.: ${sheet.customer.address}`, 8, 'normal', [30, 41, 59], 3.4);
  }
  if (sheet.customer.reference) {
    drawLeftLines(`Ref.: ${sheet.customer.reference}`, 8, 'normal', [30, 41, 59], 3.4);
  }
  if (sheet.notes) {
    drawLeftLines(`Notas: ${sheet.notes}`, 8, 'normal', [30, 41, 59], 3.4);
  }

  y += 1;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawLeftLines('DETALLE DE PRODUCTOS', 8, 'bold', [0, 0, 0], 3.8);

  sheet.items.forEach((it, itemIdx) => {
    const prepQty = Number(it.preparedQty);
    const bonusQty = Number(it.bonusQty || 0);
    const totalOut = Math.round((prepQty + bonusQty) * 1000) / 1000;
    const isZero = totalOut <= 0;
    const hasShortage = !isZero && totalOut < Number(it.orderedQty);
    const isOverCharged = prepQty > Number(it.orderedQty) + 0.0001;
    const effectiveSubtotal = isZero ? 0 : it.lineTotal;
    drawLeftLines(
      isZero ? `${it.productName} [NO SALE]` : it.productName,
      8.5,
      'bold',
      isZero ? [100, 116, 139] : [15, 23, 42],
      3.6,
    );

    const qtySummary = safePdfText(
      isZero
        ? `NO SALE (0) - Ped: ${fmtQty(it.orderedQty)} ${it.unitName}`
        : `Ped: ${fmtQty(it.orderedQty)} - Sale: ${fmtQty(prepQty)} ${it.unitName}`,
    );
    const lineSub = safePdfText(formatCordobas(effectiveSubtotal));
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(8.2);
    const subW = pdf.getTextWidth(lineSub) + 2;
    pdf.setFont('helvetica', isZero ? 'bold' : 'normal');
    pdf.setFontSize(7.8);
    const qtyLines = pdf.splitTextToSize(qtySummary, Math.max(24, contentW - subW)) as string[];
    if (!dryRun) {
      pdf.setTextColor(isZero ? 153 : 30, isZero ? 27 : 41, isZero ? 27 : 59);
      qtyLines.forEach((ln, i) => {
        pdf.text(ln, marginX, y + i * 3.4);
      });
      pdf.setFont('courier', 'bold');
      pdf.setFontSize(8.2);
      pdf.setTextColor(15, 23, 42);
      pdf.text(lineSub, pageW - marginX, y, { align: 'right' });
    }
    y += Math.max(1, qtyLines.length) * 3.4 + 0.4;

    if (!dryRun) {
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(7.4);
      pdf.setTextColor(71, 85, 105);
      pdf.text(safePdfText(`P. unit.: ${formatCordobas(it.unitPrice)}`), marginX, y);
    }
    y += 3.3;

    if (bonusQty > 0) {
      const bonusLabel = safePdfText(`Regalía: ${fmtQty(bonusQty)} ${it.unitName}`);
      if (!dryRun) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.8);
        pdf.setTextColor(21, 128, 61);
        pdf.text(bonusLabel, marginX, y);
        pdf.setFont('courier', 'bold');
        pdf.text('C$ 0.00', pageW - marginX, y, { align: 'right' });
      }
      y += 3.4;
    }

    if (isZero) {
      drawLeftLines(
        `No sale (pedido ${fmtQty(it.orderedQty)})${
          it.shortageReason ? ` - ${it.shortageReason}` : ''
        }`,
        7.4,
        'bold',
        [153, 27, 27],
        3.2,
      );
    } else if (hasShortage) {
      drawLeftLines(
        `Ajuste de bodega: pedido ${fmtQty(it.orderedQty)}, salen ${fmtQty(totalOut)}${
          it.shortageReason ? ` - ${it.shortageReason}` : ''
        }`,
        7.4,
        'bold',
        [146, 64, 14],
        3.2,
      );
    } else if (isOverCharged) {
      drawLeftLines(
        `Despacho adicional: pedido ${fmtQty(it.orderedQty)}, salen ${fmtQty(totalOut)}${
          it.shortageReason ? ` - ${it.shortageReason}` : ''
        }`,
        7.4,
        'bold',
        [21, 128, 61],
        3.2,
      );
    }

    if (itemIdx < sheet.items.length - 1) {
      y += 0.8;
      drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
      y += 3.4;
    } else {
      y += 1.2;
    }
  });

  y += 0.8;
  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 4.5;

  drawKv('Condición de pago:', condLabel);
  if (sheet.previousBalance !== null && sheet.previousBalance !== undefined) {
    drawKv('Saldo anterior:', formatCordobas(sheet.previousBalance), true);
  }
  y += 1;
  if (!dryRun) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(0, 0, 0);
    pdf.text('TOTAL PEDIDO', marginX, y);
    pdf.setFont('courier', 'bold');
    pdf.text(safePdfText(formatCordobas(sheet.total)), pageW - marginX, y, { align: 'right' });
  }
  y += 4.5;

  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawLeftLines('RECIBÍ CONFORME', 8, 'bold', [0, 0, 0], 3.4);
  drawLeftLines(
    'Declaro haber recibido la mercadería detallada en esta hoja de pedido.',
    7.4,
    'normal',
    [71, 85, 105],
    3.2,
  );
  y += 10;

  if (!dryRun) {
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(marginX + 4, y, pageW - marginX - 4, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 41, 59);
    pdf.text('Firma del cliente', centerX, y + 3.6, { align: 'center' });
  }
  y += 13;

  if (!dryRun) {
    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(marginX + 4, y, pageW - marginX - 4, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 41, 59);
    pdf.text('Nombre de quien recibe', centerX, y + 3.6, { align: 'center' });
  }
  y += 8;

  drawThermalDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;
  drawCentered(
    `${data.businessName} - ${sheet.orderNumber} - Hoja ${idx + 1} de ${totalSheets}`,
    7.2,
    'normal',
    [71, 85, 105],
    3.2,
  );

  return y + 4;
}

function generatePickSheetsPdfBlob80(data: PickSheetsDocumentData): Blob {
  if (data.sheets.length === 0) {
    const emptyPdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 60] });
    emptyPdf.setFont('helvetica', 'normal');
    emptyPdf.setFontSize(9);
    emptyPdf.text('No hay hojas de pedido para imprimir.', 40, 28, { align: 'center' });
    return emptyPdf.output('blob');
  }

  const probe = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });
  const heights = data.sheets.map((sheet, idx) =>
    Math.max(
      95,
      Math.ceil(renderSinglePickSheet80Pass(probe, data, sheet, idx, data.sheets.length, true)),
    ),
  );

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, heights[0]],
  });

  data.sheets.forEach((sheet, idx) => {
    if (idx > 0) {
      pdf.addPage([80, heights[idx]], 'portrait');
    }
    renderSinglePickSheet80Pass(pdf, data, sheet, idx, data.sheets.length, false);
  });

  return pdf.output('blob');
}

/**
 * Genera un único PDF multipágina con 1 página por hoja de pedido (carta u 80 mm).
 */
export function generatePickSheetsPdfBlob(
  data: PickSheetsDocumentData,
  paperFormat: ReportPaperFormat = 'letter',
): Blob {
  if (paperFormat === 'thermal80') {
    return generatePickSheetsPdfBlob80(data);
  }
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;

  if (data.sheets.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.text('No hay hojas de pedido para imprimir.', pageWidth / 2, 40, { align: 'center' });
    return pdf.output('blob');
  }

  data.sheets.forEach((sheet, idx) => {
    if (idx > 0) pdf.addPage();
    let y = 16;

    // Header
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(15, 15, 15);
    pdf.text(safePdfText(data.businessName), marginX, y);

    pdf.setFontSize(9);
    pdf.setTextColor(75, 85, 99);
    pdf.text('Hoja de pedido', pageWidth - marginX, y - 2, { align: 'right' });
    pdf.setFontSize(16);
    pdf.setTextColor(15, 15, 15);
    pdf.text(safePdfText(sheet.orderNumber), pageWidth - marginX, y + 4.5, { align: 'right' });

    y += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(75, 85, 99);
    const bizMeta = [
      data.businessTaxId ? `RUC: ${data.businessTaxId}` : null,
      data.businessPhone ? `Tel.: ${data.businessPhone}` : null,
      data.businessAddress || null,
    ]
      .filter(Boolean)
      .join(' - ');
    if (bizMeta) {
      const metaLines = pdf.splitTextToSize(safePdfText(bizMeta), 110);
      pdf.text(metaLines[0] || '', marginX, y);
    }

    y += 4;
    pdf.text(
      safePdfText(`Entrega: ${formatHumanDateYmd(sheet.deliveryDate)} (${sheet.deliveryDate})`),
      pageWidth - marginX,
      y,
      { align: 'right' },
    );

    y += 3.5;
    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.6);
    pdf.line(marginX, y, pageWidth - marginX, y);
    y += 5;

    // Datos del cliente + ruta
    const leftW = contentW * 0.57;
    const rightW = contentW - leftW - 4;
    const rightX = marginX + leftW + 4;

    const clientLines: string[] = [];
    if (sheet.customer.contactName) clientLines.push(`Contacto: ${sheet.customer.contactName}`);
    if (sheet.customer.ruc) clientLines.push(`RUC: ${sheet.customer.ruc}`);
    if (sheet.customer.phone) clientLines.push(`Teléfono: ${sheet.customer.phone}`);
    if (sheet.customer.address) clientLines.push(`Dirección: ${sheet.customer.address}`);
    if (sheet.customer.reference) clientLines.push(`Referencia: ${sheet.customer.reference}`);

    const condLabel =
      (sheet.paymentCondition || '').toUpperCase() === 'CREDITO'
        ? `Crédito${sheet.creditTermDays ? ` (${sheet.creditTermDays} días)` : ''}`
        : formatPaymentCondition(sheet.paymentCondition);

    const routeLines: string[] = [
      `Vendedor: ${sheet.seller.name}`,
      `Ruta: ${sheet.route?.name || 'Sin ruta'}`,
      `Condición: ${condLabel}`,
    ];
    if (sheet.previousBalance !== null && sheet.previousBalance !== undefined) {
      routeLines.push(`Saldo anterior: ${formatCordobas(sheet.previousBalance)}`);
    }
    if (sheet.notes) routeLines.push(`Notas: ${sheet.notes}`);

    const wrappedClient: string[] = [];
    clientLines.forEach((line) => {
      wrappedClient.push(...pdf.splitTextToSize(safePdfText(line), leftW - 6));
    });
    const wrappedRoute: string[] = [];
    routeLines.forEach((line) => {
      wrappedRoute.push(...pdf.splitTextToSize(safePdfText(line), rightW - 6));
    });

    const cardH = Math.max(
      26,
      Math.max(wrappedClient.length + 2, wrappedRoute.length + 1) * 4.2 + 8,
    );

    pdf.setFillColor(249, 250, 251);
    pdf.setDrawColor(229, 231, 235);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(marginX, y, leftW, cardH, 2, 2, 'FD');
    pdf.roundedRect(rightX, y, rightW, cardH, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text('Datos del cliente', marginX + 3, y + 4.5);
    pdf.text('Ruta y condiciones', rightX + 3, y + 4.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(17, 24, 39);
    pdf.text(safePdfText(sheet.customer.name), marginX + 3, y + 9.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(55, 65, 81);
    wrappedClient.slice(0, 8).forEach((ln, i) => {
      pdf.text(ln, marginX + 3, y + 14 + i * 4);
    });
    wrappedRoute.slice(0, 8).forEach((ln, i) => {
      pdf.text(ln, rightX + 3, y + 9.5 + i * 4.2);
    });

    y += cardH + 6;

    // Tabla de líneas
    pdf.setFillColor(243, 244, 246);
    pdf.rect(marginX, y, contentW, 7.5, 'F');
    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.4);
    pdf.line(marginX, y, pageWidth - marginX, y);
    pdf.line(marginX, y + 7.5, pageWidth - marginX, y + 7.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(17, 24, 39);
    pdf.text('Producto', marginX + 2, y + 5);
    pdf.text('Unidad', marginX + 76, y + 5);
    pdf.text('Pedido', marginX + 114, y + 5, { align: 'right' });
    pdf.text('Sale', marginX + 132, y + 5, { align: 'right' });
    pdf.text('Precio', marginX + 158, y + 5, { align: 'right' });
    pdf.text('Subtotal', pageWidth - marginX - 2, y + 5, { align: 'right' });
    y += 9.5;

    for (const it of sheet.items) {
      const prepQty = Number(it.preparedQty);
      const bonusQty = Number(it.bonusQty || 0);
      const totalOut = Math.round((prepQty + bonusQty) * 1000) / 1000;
      const isZero = totalOut <= 0;
      const hasShortage = !isZero && totalOut < Number(it.orderedQty);
      const isOverCharged = prepQty > Number(it.orderedQty) + 0.0001;
      const effectiveSubtotal = isZero ? 0 : it.lineTotal;
      const nameLines = pdf.splitTextToSize(
        safePdfText(isZero ? `${it.productName} [NO SALE]` : it.productName),
        70,
      );
      const extraNote = isZero
        ? safePdfText(
            `NO SALE - Pedido original: ${fmtQty(it.orderedQty)}${
              it.shortageReason ? ` - ${it.shortageReason}` : ''
            }`,
          )
        : hasShortage
          ? safePdfText(
              `Ajuste: pedido ${fmtQty(it.orderedQty)}, salen ${fmtQty(totalOut)}${
                it.shortageReason ? ` - ${it.shortageReason}` : ''
              }`,
            )
          : isOverCharged
            ? safePdfText(
                `Despacho adicional: pedido ${fmtQty(it.orderedQty)}, salen ${fmtQty(totalOut)}${
                  it.shortageReason ? ` - ${it.shortageReason}` : ''
                }`,
              )
            : null;
      const rowH = Math.max(7, nameLines.length * 4 + (extraNote ? 4.5 : 2.5));

      if (y + rowH > pageHeight - 62) {
        // Si un pedido tiene demasiadas líneas, continuar en hoja adicional manteniendo orden
        pdf.addPage();
        y = 18;
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(isZero ? 107 : 17, isZero ? 114 : 24, isZero ? 128 : 39);
      pdf.text(nameLines, marginX + 2, y + 3.5);

      if (extraNote) {
        pdf.setFont('helvetica', isZero ? 'bold' : 'normal');
        pdf.setFontSize(7.5);
        if (isZero) pdf.setTextColor(185, 28, 28);
        else if (isOverCharged && !hasShortage) pdf.setTextColor(21, 128, 61);
        else pdf.setTextColor(180, 83, 9);
        pdf.text(extraNote, marginX + 2, y + 3.5 + nameLines.length * 4);
      }

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(55, 65, 81);
      pdf.text(safePdfText(it.unitName).slice(0, 14), marginX + 76, y + 3.5);

      pdf.setFont('courier', 'normal');
      pdf.text(fmtQty(it.orderedQty), marginX + 114, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'bold');
      pdf.setTextColor(isZero ? 185 : 17, isZero ? 28 : 24, isZero ? 28 : 39);
      pdf.text(isZero ? '0' : fmtQty(prepQty), marginX + 132, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'normal');
      pdf.setTextColor(55, 65, 81);
      pdf.text(formatCordobas(it.unitPrice), marginX + 158, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'bold');
      pdf.setTextColor(17, 24, 39);
      pdf.text(formatCordobas(effectiveSubtotal), pageWidth - marginX - 2, y + 3.5, {
        align: 'right',
      });

      y += rowH;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.2);
      pdf.line(marginX, y - 0.8, pageWidth - marginX, y - 0.8);

      if (bonusQty > 0) {
        if (y + 7 > pageHeight - 62) {
          pdf.addPage();
          y = 18;
        }
        pdf.setFillColor(240, 253, 244);
        pdf.rect(marginX, y - 0.5, contentW, 6.8, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.2);
        pdf.setTextColor(21, 128, 61);
        pdf.text(safePdfText(`${it.productName} - Regalía`).slice(0, 48), marginX + 2, y + 3.5);
        pdf.setFont('helvetica', 'normal');
        pdf.text(safePdfText(it.unitName).slice(0, 14), marginX + 76, y + 3.5);
        pdf.setFont('courier', 'normal');
        pdf.text('-', marginX + 114, y + 3.5, { align: 'right' });
        pdf.setFont('courier', 'bold');
        pdf.text(fmtQty(bonusQty), marginX + 132, y + 3.5, { align: 'right' });
        pdf.text('C$ 0.00', marginX + 158, y + 3.5, { align: 'right' });
        pdf.text('C$ 0.00', pageWidth - marginX - 2, y + 3.5, { align: 'right' });
        y += 7;
        pdf.setDrawColor(229, 231, 235);
        pdf.line(marginX, y - 0.8, pageWidth - marginX, y - 0.8);
      }
    }

    y += 4;
    // Caja de totales alineada a la derecha
    const boxW = 90;
    const boxX = pageWidth - marginX - boxW;
    const hasPrevBal = sheet.previousBalance !== null && sheet.previousBalance !== undefined;
    const boxH = hasPrevBal ? 22 : 16;

    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.4);
    pdf.roundedRect(boxX, y, boxW, boxH, 2, 2, 'S');

    let ty = y + 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(75, 85, 99);
    pdf.text('Condición:', boxX + 3, ty);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(17, 24, 39);
    pdf.text(safePdfText(condLabel), boxX + boxW - 3, ty, { align: 'right' });
    ty += 5;

    if (hasPrevBal) {
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(75, 85, 99);
      pdf.text('Saldo anterior:', boxX + 3, ty);
      pdf.setFont('courier', 'bold');
      pdf.setTextColor(17, 24, 39);
      pdf.text(formatCordobas(sheet.previousBalance), boxX + boxW - 3, ty, { align: 'right' });
      ty += 5;
    }

    pdf.setDrawColor(209, 213, 219);
    pdf.line(boxX + 2, ty - 2.5, boxX + boxW - 2, ty - 2.5);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 15, 15);
    pdf.text('Total del pedido:', boxX + 3, ty + 2);
    pdf.setFont('courier', 'bold');
    pdf.text(formatCordobas(sheet.total), boxX + boxW - 3, ty + 2, { align: 'right' });

    // Recibí conforme cerca del pie de la hoja
    const recY = Math.max(y + boxH + 10, pageHeight - 48);
    pdf.setDrawColor(209, 213, 219);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(marginX, recY, contentW, 30, 2, 2, 'S');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(17, 24, 39);
    pdf.text('Recibí conforme', marginX + 4, recY + 6);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text(
      'Declaro haber recibido la mercadería detallada en esta hoja de pedido.',
      marginX + 4,
      recY + 10.5,
    );

    const sigW = (contentW - 24) / 2;
    pdf.setDrawColor(17, 24, 39);
    pdf.setLineWidth(0.4);
    pdf.line(marginX + 4, recY + 23, marginX + 4 + sigW, recY + 23);
    pdf.line(marginX + 20 + sigW, recY + 23, pageWidth - marginX - 4, recY + 23);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(55, 65, 81);
    pdf.text('Firma del cliente', marginX + 4 + sigW / 2, recY + 27.5, { align: 'center' });
    pdf.text('Nombre de quien recibe', marginX + 20 + sigW + sigW / 2, recY + 27.5, {
      align: 'center',
    });

    // Pie de hoja
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text(
      safePdfText(`${data.businessName} - ${sheet.orderNumber}`),
      marginX,
      pageHeight - 9,
    );
    pdf.text(`Hoja ${idx + 1} de ${data.sheets.length}`, pageWidth - marginX, pageHeight - 9, {
      align: 'right',
    });
  });

  return pdf.output('blob');
}
