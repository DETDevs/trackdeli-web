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

export interface PreorderReceiptBusinessInfo {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  taxId?: string | null;
}

export interface PreorderReceiptExtra {
  customerRuc?: string | null;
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

/**
 * Modo 'preorder' del generador unificado de comprobantes (receiptHtml.ts).
 * Nunca modifica los modos 'sale' ni 'proforma'.
 */
export function generatePreorderReceiptHtml(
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
    .map(
      (it) => `
      <tr>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;vertical-align:top;">
          <div style="font-weight:600;">${escapeHtml(it.productName)}</div>
          <div style="color:#6b7280;font-size:11px;margin-top:2px;">${escapeHtml(it.unitName)}${
            it.unitsPerPresentation > 1 ? ` (${formatQty(it.unitsPerPresentation)} u)` : ''
          }</div>
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;text-align:center;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatQty(it.orderedQty))}
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#374151;text-align:right;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatCordobas(it.unitPrice))}
        </td>
        <td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#111827;font-weight:600;text-align:right;white-space:nowrap;vertical-align:top;">
          ${escapeHtml(formatCordobas(it.lineTotal))}
        </td>
      </tr>
    `,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Pedido ${escapeHtml(order.orderNumber)}</title>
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

/**
 * Genera el PDF vectorial compacto del pedido (< 30 KB, apto para share-link <= 500 KB).
 */
export function generatePreorderPdfBlob(
  order: PreventaOrder,
  business?: PreorderReceiptBusinessInfo | null,
  extra?: PreorderReceiptExtra,
): { blob: Blob; fileName: string } {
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
    const prodLines = doc.splitTextToSize(it.productName, colPriceX - colProdX - 22);
    const formLines = doc.splitTextToSize(it.unitName, colProdX - colFormX - 3);
    const rowLines = Math.max(prodLines.length, formLines.length);

    doc.text(formatQty(it.orderedQty), colQtyX + 2, y);
    doc.text(formLines, colFormX, y);
    doc.text(prodLines, colProdX, y);
    doc.text(formatCordobas(it.unitPrice), colPriceX, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatCordobas(it.lineTotal), colSubX - 2, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    y += rowLines * 4.8 + 2.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y - 1.2, pageWidth - margin, y - 1.2);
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
  const cached = preorderLinkCache.get(order.id);
  if (cached) return cached;

  const { blob, fileName } = generatePreorderPdfBlob(order, business, extra);
  const res = await uploadPreventaOrderSharePdf(order.id, blob, fileName);
  preorderLinkCache.set(order.id, res);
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
  const { blob, fileName } = generatePreorderPdfBlob(order, business, extra);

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
