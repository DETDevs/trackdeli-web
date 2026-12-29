import { jsPDF } from 'jspdf';
import {
  uploadPreventaOrderSharePdf,
  type PreventaOrder,
  type SharePreorderLinkResponse,
} from 'api-client';
import {
  formatCordobas,
  formatPaymentCondition,
  formatVisitTime,
} from './preventaFormatters';
import {
  getSavedPreventaPrintFormat,
  type PreventaPaperFormat,
} from './preventaPrintFormat';

export interface PreorderReceiptBusinessInfo {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  taxId?: string | null;
}

export interface PreorderReceiptExtra {
  customerRuc?: string | null;
  paperFormat?: PreventaPaperFormat;
}

function safePdfText(text?: string | null): string {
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

function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDateShortYmd(ymd?: string | null): string {
  if (!ymd) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatIsoDateManagua(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const datePart = new Intl.DateTimeFormat('es-NI', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Managua',
  }).format(dt);
  const timePart = formatVisitTime(iso);
  return timePart ? `${datePart} ${timePart}` : datePart;
}

function formatQty(qty: number): string {
  const n = Number(qty || 0);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

function generatePreorderReceiptHtml80(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): string {
  const businessName = business?.name?.trim() || 'Tu negocio';
  const customerName = order.customer?.name || 'Cliente';
  const customerRuc = extra?.customerRuc || order.customer?.ruc || null;
  const customerPhone = order.customer?.phone || order.customer?.whatsapp || null;
  const customerAddress = order.customer?.address || null;
  const conditionLabel = formatPaymentCondition(order.paymentCondition);
  const createdStr = formatIsoDateManagua(order.createdAt);
  const deliveryStr = formatDateShortYmd(order.deliveryDate);

  const linesHtml = (order.items || [])
    .map((it) => {
      const chargedQty = Number(it.preparedQty ?? it.orderedQty);
      const bonusQty = Number(it.bonusQty || 0);
      return `
      <div class="item-block">
        <div class="item-name">${escapeHtml(it.productName)}</div>
        <div class="item-row">
          <span>${escapeHtml(formatQty(chargedQty))} ${escapeHtml(it.unitName)}${
            it.unitsPerPresentation > 1 ? ` (${escapeHtml(formatQty(it.unitsPerPresentation))} u)` : ''
          } × ${escapeHtml(formatCordobas(it.unitPrice))}</span>
          <span class="mono bold">${escapeHtml(formatCordobas(it.lineTotal))}</span>
        </div>
        ${
          bonusQty > 0
            ? `<div class="item-row" style="color:#15803d;font-weight:700;">
                <span>Regalía: ${escapeHtml(formatQty(bonusQty))} ${escapeHtml(it.unitName)}</span>
                <span class="mono">C$ 0.00</span>
              </div>`
            : ''
        }
      </div>
    `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Pedido ${escapeHtml(order.orderNumber)} (80 mm)</title>
  <style>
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
    .bold { font-weight: 700; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .biz-name {
      font-size: 13.5px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      word-break: break-word;
    }
    .biz-meta {
      font-size: 10px;
      color: #334155;
      text-align: center;
      margin-top: 1px;
    }
    .notice-pill {
      margin: 6px auto 0 auto;
      padding: 4px 8px;
      border: 1.5px solid #B45309;
      background: #FEF3C7;
      color: #92400E;
      font-size: 10.5px;
      font-weight: 800;
      text-align: center;
      border-radius: 4px;
    }
    .pv-number {
      font-size: 15px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      margin-top: 4px;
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
      font-size: 10px;
      font-weight: 800;
      color: #000000;
      text-transform: uppercase;
      margin-bottom: 3px;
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
      padding: 4px 0;
      border-bottom: 1px dashed #CBD5E1;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .item-block:last-child { border-bottom: none; }
    .item-name {
      font-size: 11px;
      font-weight: 700;
      color: #0F172A;
      word-break: break-word;
    }
    .item-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      font-size: 10px;
      color: #334155;
      margin-top: 1.5px;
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
    .footer-note {
      margin-top: 8px;
      text-align: center;
      font-size: 9.5px;
      color: #475569;
    }
    @media print {
      body {
        width: 72mm;
        max-width: 72mm;
        margin: 0 auto !important;
        padding: 2mm 1mm 4mm 1mm !important;
      }
    }
  </style>
</head>
<body>
  <div class="biz-name">${escapeHtml(businessName)}</div>
  ${business?.taxId ? `<div class="biz-meta">RUC: ${escapeHtml(business.taxId)}</div>` : ''}
  ${business?.phone ? `<div class="biz-meta">Tel.: ${escapeHtml(business.phone)}</div>` : ''}
  <div class="notice-pill">PEDIDO — No es comprobante</div>
  <div class="pv-number">Pedido ${escapeHtml(order.orderNumber)}</div>

  <div class="divider"></div>
  <div class="meta-row"><span class="meta-label">Fecha:</span><span class="meta-val">${escapeHtml(createdStr)}</span></div>
  <div class="meta-row"><span class="meta-label">Entrega:</span><span class="meta-val">${escapeHtml(deliveryStr)}</span></div>
  <div class="meta-row"><span class="meta-label">Condición:</span><span class="meta-val">${escapeHtml(conditionLabel)}</span></div>
  <div class="meta-row"><span class="meta-label">Vendedor:</span><span class="meta-val">${escapeHtml(order.sellerName || 'Vendedor')}</span></div>

  <div class="divider"></div>
  <div class="section-heading">Cliente</div>
  <div class="info-line bold">${escapeHtml(customerName)}</div>
  ${customerRuc ? `<div class="info-line">RUC / cédula: ${escapeHtml(customerRuc)}</div>` : ''}
  ${customerAddress ? `<div class="info-line">Dirección: ${escapeHtml(customerAddress)}</div>` : ''}
  ${customerPhone ? `<div class="info-line">Teléfono: ${escapeHtml(customerPhone)}</div>` : ''}

  <div class="divider"></div>
  <div class="section-heading">Detalle del pedido</div>
  <div>${linesHtml}</div>

  <div class="divider-double"></div>
  <div class="grand-total">
    <span>Total estimado</span>
    <span class="mono">${escapeHtml(formatCordobas(order.total))}</span>
  </div>

  ${
    order.notes && order.notes.trim()
      ? `<div class="divider"></div>
         <div class="info-line"><strong>Notas:</strong> ${escapeHtml(order.notes.trim())}</div>`
      : ''
  }

  <div class="divider"></div>
  <div class="footer-note">PEDIDO — No es comprobante · Sujeto a preparación y entrega.</div>
</body>
</html>`;
}

/**
 * Modo 'preorder' del generador unificado de comprobantes (receiptHtml.ts).
 * Nunca modifica los modos 'sale' ni 'proforma'.
 */
export function generatePreorderReceiptHtml(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): string {
  if (extra?.paperFormat === 'thermal80') {
    return generatePreorderReceiptHtml80(order, business, extra);
  }
  const businessName = business?.name?.trim() || 'Tu negocio';
  const customerName = order.customer?.name || 'Cliente';
  const customerRuc = extra?.customerRuc || order.customer?.ruc || null;
  const customerPhone = order.customer?.phone || order.customer?.whatsapp || null;
  const customerAddress = order.customer?.address || null;
  const conditionLabel = formatPaymentCondition(order.paymentCondition);
  const createdStr = formatIsoDateManagua(order.createdAt);
  const deliveryStr = formatDateShortYmd(order.deliveryDate);

  const linesHtml = (order.items || [])
    .map((it) => {
      const chargedQty = Number(it.preparedQty ?? it.orderedQty);
      const bonusQty = Number(it.bonusQty || 0);
      const mainRow = `
      <tr>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;vertical-align:top;">
          <div style="font-weight:600;">${escapeHtml(it.productName)}</div>
          <div style="color:#6b7280;font-size:11px;margin-top:2px;">${escapeHtml(it.unitName)}${
            it.unitsPerPresentation > 1 ? ` (${formatQty(it.unitsPerPresentation)} u)` : ''
          }</div>
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;text-align:center;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatQty(chargedQty))}
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#374151;text-align:right;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatCordobas(it.unitPrice))}
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;font-weight:600;text-align:right;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatCordobas(it.lineTotal))}
        </td>
      </tr>
    `;
      const bonusRow =
        bonusQty > 0
          ? `
      <tr style="background:#f0fdf4;">
        <td style="padding:6px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#15803d;vertical-align:top;">
          <div style="font-weight:700;">${escapeHtml(it.productName)} · Regalía</div>
          <div style="color:#15803d;font-size:11px;margin-top:2px;">${escapeHtml(it.unitName)}</div>
        </td>
        <td style="padding:6px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#15803d;font-weight:700;text-align:center;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatQty(bonusQty))}
        </td>
        <td style="padding:6px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#15803d;text-align:right;white-space:nowrap;vertical-align:top;">
          C$ 0.00
        </td>
        <td style="padding:6px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#15803d;font-weight:700;text-align:right;white-space:nowrap;vertical-align:top;">
          C$ 0.00
        </td>
      </tr>
    `
          : '';
      return mainRow + bonusRow;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Pedido ${escapeHtml(order.orderNumber)}</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    @media print { body { padding: 0 !important; } }
  </style>
</head>
<body style="margin:0;padding:16px;background:#ffffff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827;">
  <div style="max-width:520px;margin:0 auto;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;background:#ffffff;">
    <div style="background:#111827;color:#ffffff;padding:14px 18px;text-align:center;">
      <div style="font-size:16px;font-weight:700;letter-spacing:0.2px;">${escapeHtml(businessName)}</div>
      <div style="margin-top:6px;display:inline-block;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;">
        PEDIDO — No es comprobante
      </div>
    </div>

    <div style="padding:16px 18px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:12px;border-bottom:1px solid #e5e7eb;">
        <div>
          <div style="font-size:12px;color:#6b7280;">Número de pedido</div>
          <div style="font-size:18px;font-weight:700;color:#111827;">${escapeHtml(order.orderNumber)}</div>
        </div>
        <div style="text-align:right;font-size:12px;color:#374151;">
          <div><strong>Fecha:</strong> ${escapeHtml(createdStr)}</div>
          <div style="margin-top:3px;"><strong>Entrega:</strong> ${escapeHtml(deliveryStr)}</div>
          <div style="margin-top:3px;"><strong>Condición:</strong> ${escapeHtml(conditionLabel)}</div>
        </div>
      </div>

      <div style="margin-top:12px;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:12px;line-height:1.5;">
        <div style="font-weight:700;color:#111827;margin-bottom:4px;">Cliente</div>
        <div><strong>${escapeHtml(customerName)}</strong></div>
        ${customerRuc ? `<div>RUC / cédula: ${escapeHtml(customerRuc)}</div>` : ''}
        ${customerAddress ? `<div>Dirección: ${escapeHtml(customerAddress)}</div>` : ''}
        ${customerPhone ? `<div>Teléfono: ${escapeHtml(customerPhone)}</div>` : ''}
        <div style="margin-top:4px;color:#4b5563;">Vendedor: ${escapeHtml(order.sellerName || 'Vendedor')}</div>
      </div>

      <table style="width:100%;border-collapse:collapse;margin-top:14px;">
        <thead>
          <tr style="background:#f3f4f6;">
            <th style="padding:8px 6px;font-size:12px;font-weight:600;color:#374151;text-align:left;">Producto / forma</th>
            <th style="padding:8px 6px;font-size:12px;font-weight:600;color:#374151;text-align:center;">Cant.</th>
            <th style="padding:8px 6px;font-size:12px;font-weight:600;color:#374151;text-align:right;">Precio</th>
            <th style="padding:8px 6px;font-size:12px;font-weight:600;color:#374151;text-align:right;">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          ${linesHtml}
        </tbody>
      </table>

      <div style="margin-top:14px;padding-top:12px;border-top:2px solid #111827;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:14px;font-weight:700;color:#111827;">Total estimado</span>
        <span style="font-size:18px;font-weight:700;color:#111827;">${escapeHtml(formatCordobas(order.total))}</span>
      </div>

      ${
        order.notes
          ? `<div style="margin-top:12px;padding:10px 12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:12px;color:#374151;">
              <strong>Notas:</strong> ${escapeHtml(order.notes)}
            </div>`
          : ''
      }

      <div style="margin-top:14px;text-align:center;font-size:11px;color:#6b7280;">
        PEDIDO — No es comprobante · Documento informativo sujeto a preparación y entrega.
      </div>
    </div>
  </div>
</body>
</html>`;
}

function drawPreorderDashedLine(
  doc: jsPDF,
  x1: number,
  y: number,
  x2: number,
  double = false,
  dryRun = false,
) {
  if (dryRun) return;
  doc.setDrawColor(double ? 30 : 100, double ? 41 : 116, double ? 59 : 139);
  doc.setLineWidth(double ? 0.45 : 0.25);
  let cx = x1;
  while (cx < x2) {
    const end = Math.min(cx + 1.6, x2);
    doc.line(cx, y, end, y);
    if (double) doc.line(cx, y + 0.9, end, y + 0.9);
    cx += 2.7;
  }
}

function renderPreorder80Pass(
  doc: jsPDF,
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
  dryRun = false,
): number {
  const businessName = business?.name?.trim() || 'Tu negocio';
  const customerName = order.customer?.name || 'Cliente';
  const customerRuc = extra?.customerRuc || order.customer?.ruc || null;
  const customerPhone = order.customer?.phone || order.customer?.whatsapp || null;
  const customerAddress = order.customer?.address || null;
  const conditionLabel = formatPaymentCondition(order.paymentCondition);
  const createdStr = formatIsoDateManagua(order.createdAt);
  const deliveryStr = formatDateShortYmd(order.deliveryDate);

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
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(safePdfText(text), contentW) as string[];
    if (!dryRun) {
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => doc.text(ln, centerX, y + i * lineH, { align: 'center' }));
    }
    y += lines.length * lineH;
  };

  const drawKv = (label: string, value: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const cleanLabel = safePdfText(label);
    const labelW = doc.getTextWidth(cleanLabel) + 2;
    const valW = Math.max(24, contentW - labelW);
    doc.setFont('helvetica', 'bold');
    const valLines = doc.splitTextToSize(safePdfText(value), valW) as string[];
    if (!dryRun) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(cleanLabel, marginX, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      valLines.forEach((ln, i) => doc.text(ln, pageW - marginX, y + i * 3.5, { align: 'right' }));
    }
    y += Math.max(1, valLines.length) * 3.5 + 0.5;
  };

  const drawLeft = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
  ) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(safePdfText(text), contentW) as string[];
    if (!dryRun) {
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => doc.text(ln, marginX, y + i * lineH));
    }
    y += lines.length * lineH + 0.4;
  };

  drawCentered(businessName, 10.5, 'bold', [0, 0, 0], 4.2);
  if (business?.taxId) drawCentered(`RUC: ${business.taxId}`, 7.5, 'normal', [51, 65, 85], 3.2);
  if (business?.phone) drawCentered(`Tel.: ${business.phone}`, 7.5, 'normal', [51, 65, 85], 3.2);

  y += 1.2;
  if (!dryRun) {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(180, 83, 9);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentW, 6.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(146, 64, 14);
    doc.text('PEDIDO - No es comprobante', centerX, y + 4.4, { align: 'center' });
  }
  y += 10.5;

  drawCentered(`Pedido ${order.orderNumber}`, 11.5, 'bold', [0, 0, 0], 4.6);
  y += 0.8;
  drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawKv('Fecha:', createdStr);
  drawKv('Entrega:', deliveryStr);
  drawKv('Condición:', conditionLabel);
  drawKv('Vendedor:', order.sellerName || 'Vendedor');

  y += 0.8;
  drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawLeft('CLIENTE', 8, 'bold', [0, 0, 0], 3.4);
  drawLeft(customerName, 8.8, 'bold', [15, 23, 42], 3.7);
  if (customerRuc) drawLeft(`RUC / cédula: ${customerRuc}`, 7.8, 'normal', [30, 41, 59], 3.3);
  if (customerAddress) drawLeft(`Dirección: ${customerAddress}`, 7.8, 'normal', [30, 41, 59], 3.3);
  if (customerPhone) drawLeft(`Teléfono: ${customerPhone}`, 7.8, 'normal', [30, 41, 59], 3.3);

  y += 0.8;
  drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  drawLeft('DETALLE DEL PEDIDO', 8, 'bold', [0, 0, 0], 3.6);

  const items = order.items || [];
  items.forEach((it, idx) => {
    const chargedQty = Number(it.preparedQty ?? it.orderedQty);
    const bonusQty = Number(it.bonusQty || 0);
    drawLeft(it.productName, 8.4, 'bold', [15, 23, 42], 3.5);
    const leftText = safePdfText(
      `${formatQty(chargedQty)} ${it.unitName}${
        it.unitsPerPresentation > 1 ? ` (${formatQty(it.unitsPerPresentation)} u)` : ''
      } x ${formatCordobas(it.unitPrice)}`,
    );
    const rightText = safePdfText(formatCordobas(it.lineTotal));
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    const rightW = doc.getTextWidth(rightText) + 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    const leftLines = doc.splitTextToSize(leftText, Math.max(24, contentW - rightW)) as string[];
    if (!dryRun) {
      doc.setTextColor(51, 65, 85);
      leftLines.forEach((ln, i) => doc.text(ln, marginX, y + i * 3.3));
      doc.setFont('courier', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      doc.text(rightText, pageW - marginX, y, { align: 'right' });
    }
    y += Math.max(1, leftLines.length) * 3.3 + 0.6;

    if (bonusQty > 0) {
      if (!dryRun) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(21, 128, 61);
        doc.text(safePdfText(`Regalía: ${formatQty(bonusQty)} ${it.unitName}`), marginX, y);
        doc.setFont('courier', 'bold');
        doc.text('C$ 0.00', pageW - marginX, y, { align: 'right' });
      }
      y += 3.5;
    }

    if (idx < items.length - 1) {
      y += 0.6;
      drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
      y += 3.2;
    } else {
      y += 1.2;
    }
  });

  y += 0.6;
  drawPreorderDashedLine(doc, marginX, y, pageW - marginX, true, dryRun);
  y += 5;

  if (!dryRun) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text('Total estimado', marginX, y);
    doc.setFont('courier', 'bold');
    doc.text(safePdfText(formatCordobas(order.total)), pageW - marginX, y, { align: 'right' });
  }
  y += 4.5;

  if (order.notes && order.notes.trim()) {
    drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
    y += 3.8;
    drawLeft(`Notas: ${order.notes.trim()}`, 7.8, 'normal', [30, 41, 59], 3.3);
    y += 1;
  }

  drawPreorderDashedLine(doc, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;
  drawCentered(
    'PEDIDO - No es comprobante - Sujeto a preparación y entrega.',
    7.2,
    'normal',
    [71, 85, 105],
    3.2,
  );

  return y + 4;
}

/**
 * Genera el PDF vectorial compacto del pedido en hoja carta o rollo 80 mm (< 30 KB).
 */
export function generatePreorderPdfBlob(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): { blob: Blob; fileName: string } {
  if (extra?.paperFormat === 'thermal80') {
    const probe = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });
    const heightMm = Math.max(85, Math.ceil(renderPreorder80Pass(probe, order, business, extra, true)));
    const doc80 = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, heightMm] });
    renderPreorder80Pass(doc80, order, business, extra, false);
    const arrayBuffer = doc80.output('arraybuffer');
    const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
    return { blob, fileName: `pedido-${order.orderNumber}-80mm.pdf` };
  }

  const businessName = business?.name?.trim() || 'Tu negocio';
  const customerName = order.customer?.name || 'Cliente';
  const customerRuc = extra?.customerRuc || order.customer?.ruc || null;
  const customerPhone = order.customer?.phone || order.customer?.whatsapp || null;
  const customerAddress = order.customer?.address || null;
  const conditionLabel = formatPaymentCondition(order.paymentCondition);
  const createdStr = formatIsoDateManagua(order.createdAt);
  const deliveryStr = formatDateShortYmd(order.deliveryDate);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Cabecera negocio
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(businessName, margin, y);
  y += 7;

  // Franja bien visible "PEDIDO — No es comprobante"
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.roundedRect(margin, y, contentWidth, 10, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(146, 64, 14);
  doc.text('PEDIDO — No es comprobante', pageWidth / 2, y + 6.7, { align: 'center' });
  y += 16;

  // Datos del pedido
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`Pedido ${order.orderNumber}`, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Fecha: ${createdStr}`, pageWidth - margin, y, { align: 'right' });
  y += 5.5;
  doc.text(`Condición: ${conditionLabel}`, margin, y);
  doc.text(`Fecha de entrega: ${deliveryStr}`, pageWidth - margin, y, { align: 'right' });
  y += 5.5;
  doc.text(`Vendedor: ${order.sellerName || 'Vendedor'}`, margin, y);
  y += 8;

  // Bloque cliente
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  const clientLines: string[] = [`Cliente: ${customerName}`];
  if (customerRuc) clientLines.push(`RUC / cédula: ${customerRuc}`);
  if (customerAddress) clientLines.push(`Dirección: ${customerAddress}`);
  if (customerPhone) clientLines.push(`Teléfono: ${customerPhone}`);

  const wrappedClient: string[] = [];
  for (const line of clientLines) {
    const split = doc.splitTextToSize(line, contentWidth - 8);
    wrappedClient.push(...split);
  }
  const boxHeight = wrappedClient.length * 5 + 6;
  doc.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  let cy = y + 6;
  wrappedClient.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.text(line, margin + 4, cy);
    cy += 5;
  });
  y += boxHeight + 7;

  // Encabezado de tabla
  const colQtyX = margin;
  const colFormX = margin + 18;
  const colProdX = margin + 44;
  const colPriceX = pageWidth - margin - 30;
  const colSubX = pageWidth - margin;

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Cant.', colQtyX + 2, y + 5.3);
  doc.text('Forma', colFormX, y + 5.3);
  doc.text('Producto', colProdX, y + 5.3);
  doc.text('Precio', colPriceX, y + 5.3, { align: 'right' });
  doc.text('Subtotal', colSubX - 2, y + 5.3, { align: 'right' });
  y += 10;

  // Líneas
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);

  for (const it of order.items || []) {
    if (y > 250) {
      doc.addPage();
      y = 18;
    }
    const chargedQty = Number(it.preparedQty ?? it.orderedQty);
    const bonusQty = Number(it.bonusQty || 0);
    const prodLines = doc.splitTextToSize(it.productName, colPriceX - colProdX - 22);
    const formLines = doc.splitTextToSize(it.unitName, colProdX - colFormX - 3);
    const rowLines = Math.max(prodLines.length, formLines.length);

    doc.text(formatQty(chargedQty), colQtyX + 2, y);
    doc.text(formLines, colFormX, y);
    doc.text(prodLines, colProdX, y);
    doc.text(formatCordobas(it.unitPrice), colPriceX, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCordobas(it.lineTotal), colSubX - 2, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    y += rowLines * 4.8 + 2.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y - 1.2, pageWidth - margin, y - 1.2);

    if (bonusQty > 0) {
      if (y > 250) {
        doc.addPage();
        y = 18;
      }
      doc.setTextColor(21, 128, 61);
      doc.setFont('helvetica', 'bold');
      doc.text(formatQty(bonusQty), colQtyX + 2, y);
      doc.setFont('helvetica', 'normal');
      doc.text(it.unitName.slice(0, 14), colFormX, y);
      doc.setFont('helvetica', 'bold');
      doc.text(safePdfText(`${it.productName} - Regalía`).slice(0, 46), colProdX, y);
      doc.text('C$ 0.00', colPriceX, y, { align: 'right' });
      doc.text('C$ 0.00', colSubX - 2, y, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      y += 6.5;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y - 1.2, pageWidth - margin, y - 1.2);
    }
  }

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Total', margin, y);
  doc.text(formatCordobas(order.total), pageWidth - margin, y, { align: 'right' });
  y += 9;

  if (order.notes && order.notes.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Notas:', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(order.notes.trim(), contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4.8 + 4;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'PEDIDO — No es comprobante. Sujeto a confirmación de bodega y entrega.',
    pageWidth / 2,
    Math.min(270, y + 6),
    { align: 'center' },
  );

  const arrayBuffer = doc.output('arraybuffer');
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  const fileName = `pedido-${order.orderNumber}.pdf`;
  return { blob, fileName };
}

const preorderLinkCache = new Map<string, SharePreorderLinkResponse>();

export async function ensurePreorderShareLink(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): Promise<SharePreorderLinkResponse> {
  const paperFormat = extra?.paperFormat ?? getSavedPreventaPrintFormat();
  const cacheKey = `${order.id}:${paperFormat}`;
  const cached = preorderLinkCache.get(cacheKey);
  if (cached) return cached;

  const { blob, fileName } = generatePreorderPdfBlob(order, business, {
    ...extra,
    paperFormat,
  });
  const res = await uploadPreventaOrderSharePdf(order.id, blob, fileName);
  preorderLinkCache.set(cacheKey, res);
  return res;
}

export function buildPreorderWhatsAppUrl(
  order: PreventaOrder,
  businessName?: string | null,
  shareUrl?: string | null,
): string {
  const biz = businessName?.trim() || 'Tu negocio';
  const customerName = order.customer?.name || 'Cliente';
  const deliveryStr = formatDateShortYmd(order.deliveryDate);
  const linesSummary = (order.items || [])
    .slice(0, 12)
    .map(
      (it) =>
        `• ${formatQty(it.orderedQty)} ${it.unitName} - ${it.productName} (${formatCordobas(it.lineTotal)})`,
    )
    .join('\n');

  const parts = [
    `*${biz}* — PEDIDO ${order.orderNumber} (No es comprobante)`,
    `Cliente: ${customerName}`,
    `Entrega estimada: ${deliveryStr}`,
    `Condición: ${formatPaymentCondition(order.paymentCondition)}`,
    '',
    linesSummary,
    '',
    `*Total: ${formatCordobas(order.total)}*`,
  ];
  if (shareUrl) {
    parts.push('', `Ver pedido en PDF: ${shareUrl}`);
  }
  const text = parts.join('\n');

  const rawPhone = (order.customer?.whatsapp || order.customer?.phone || '').replace(/\D/g, '');
  if (rawPhone) {
    const full = rawPhone.length === 8 ? `505${rawPhone}` : rawPhone;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function sharePreorderPdfFile(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): Promise<{ shared: boolean; downloaded: boolean }> {
  const paperFormat = extra?.paperFormat ?? getSavedPreventaPrintFormat();
  const { blob, fileName } = generatePreorderPdfBlob(order, business, {
    ...extra,
    paperFormat,
  });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Pedido ${order.orderNumber}`,
          text: `Pedido ${order.orderNumber} (PEDIDO — No es comprobante)`,
        });
        return { shared: true, downloaded: false };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { shared: true, downloaded: false };
      }
    }
  }

  // Fallback limpio: descargar el PDF
  if (typeof window !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { shared: false, downloaded: true };
}
