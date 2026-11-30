import { jsPDF } from 'jspdf';
import type {
  PreventaLoadingListResponse,
  PreventaPickSheet,
} from 'api-client';
import type { ReportDocument } from '../types/report';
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

export function buildLoadingListHtml(data: LoadingListDocumentData): string {
  const { loadingList } = data;
  const rowsHtml =
    loadingList.products.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:24px;color:#6B7280;">No hay productos para cargar en este filtro.</td></tr>`
      : loadingList.products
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

export function buildPickSheetsHtml(data: PickSheetsDocumentData): string {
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
                const hasShortage = it.preparedQty < it.orderedQty;
                return `
                  <tr>
                    <td>
                      <div class="prod-name">${escapeHtml(it.productName)}</div>
                      ${
                        hasShortage
                          ? `<div class="shortage-note">Ajuste de bodega: pedido ${fmtQty(
                              it.orderedQty,
                            )}, salen ${fmtQty(it.preparedQty)}${
                              it.shortageReason ? ` · ${escapeHtml(it.shortageReason)}` : ''
                            }</div>`
                          : ''
                      }
                    </td>
                    <td>${escapeHtml(it.unitName)}</td>
                    <td class="right mono">${fmtQty(it.orderedQty)}</td>
                    <td class="right mono bold">${fmtQty(it.preparedQty)}</td>
                    <td class="right mono">${escapeHtml(formatCordobas(it.unitPrice))}</td>
                    <td class="right mono bold">${escapeHtml(formatCordobas(it.lineTotal))}</td>
                  </tr>
                `;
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

/**
 * Genera el PDF Letter vectorial de la Lista de carga con casillas de verificación y línea de firma.
 */
export function generateLoadingListPdfBlob(data: LoadingListDocumentData): Blob {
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

  if (data.loadingList.products.length === 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(107, 114, 128);
    pdf.text('No hay productos para cargar en este filtro.', pageWidth / 2, y + 8, {
      align: 'center',
    });
    y += 16;
  } else {
    for (const prod of data.loadingList.products) {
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

/**
 * Genera un único PDF Letter multipágina con 1 página por hoja de pedido.
 */
export function generatePickSheetsPdfBlob(data: PickSheetsDocumentData): Blob {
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
      const hasShortage = it.preparedQty < it.orderedQty;
      const nameLines = pdf.splitTextToSize(safePdfText(it.productName), 70);
      const extraNote = hasShortage
        ? safePdfText(
            `Ajuste: pedido ${fmtQty(it.orderedQty)}, salen ${fmtQty(it.preparedQty)}${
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
      pdf.setTextColor(17, 24, 39);
      pdf.text(nameLines, marginX + 2, y + 3.5);

      if (extraNote) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(180, 83, 9);
        pdf.text(extraNote, marginX + 2, y + 3.5 + nameLines.length * 4);
      }

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(55, 65, 81);
      pdf.text(safePdfText(it.unitName).slice(0, 14), marginX + 76, y + 3.5);

      pdf.setFont('courier', 'normal');
      pdf.text(fmtQty(it.orderedQty), marginX + 114, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'bold');
      pdf.setTextColor(17, 24, 39);
      pdf.text(fmtQty(it.preparedQty), marginX + 132, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'normal');
      pdf.text(formatCordobas(it.unitPrice), marginX + 158, y + 3.5, { align: 'right' });

      pdf.setFont('courier', 'bold');
      pdf.text(formatCordobas(it.lineTotal), pageWidth - marginX - 2, y + 3.5, {
        align: 'right',
      });

      y += rowH;
      pdf.setDrawColor(229, 231, 235);
      pdf.setLineWidth(0.2);
      pdf.line(marginX, y - 0.8, pageWidth - marginX, y - 0.8);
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
