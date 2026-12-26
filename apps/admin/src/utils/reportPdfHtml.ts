import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  ReportChartTableSection,
  ReportDocument,
  ReportKeyValueRow,
  ReportKeyValueSection,
  ReportSection,
  ReportTableSection,
  ReportTone,
} from '../types/report';
import {
  buildSuggestedReportPdfName,
  DEFAULT_REPORT_FOOTER_TEXT,
  sanitizeForbiddenPrintTerms,
} from './reportHelpers';
import {
  buildLoadingListHtml,
  buildPickSheetsHtml,
  generateLoadingListPdfBlob,
  generatePickSheetsPdfBlob,
} from './preventaWarehousePdf';

if (typeof window !== 'undefined') {
  (window as any).html2canvas = html2canvas;
}

function stripNonWinAnsiEmojis(text: string): string {
  return text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s{2,}/g, ' ').trim();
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

function toneClass(tone?: ReportTone): string {
  switch (tone) {
    case 'positive':
      return 'tone-positive';
    case 'negative':
      return 'tone-negative';
    case 'warning':
      return 'tone-warning';
    case 'accent':
      return 'tone-accent';
    default:
      return '';
  }
}

function renderKeyValueRowsHtml(rows: ReportKeyValueRow[]): string {
  return rows
    .map((row) => {
      const classes = [
        'kv-row',
        row.isTotal ? 'kv-total' : '',
        row.doubleHeight ? 'kv-grand-total' : '',
        row.indent ? 'kv-indent' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const valClasses = ['kv-value', toneClass(row.tone)].filter(Boolean).join(' ');

      return `
        <div class="${classes}">
          <div class="kv-left">
            <div class="kv-label">${escapeHtml(sanitizeForbiddenPrintTerms(row.label))}</div>
            ${row.sublabel ? `<div class="kv-sublabel">${escapeHtml(sanitizeForbiddenPrintTerms(row.sublabel))}</div>` : ''}
            ${row.comparisonText ? `<div class="kv-comparison">${escapeHtml(sanitizeForbiddenPrintTerms(row.comparisonText))}</div>` : ''}
          </div>
          <div class="${valClasses}">${escapeHtml(row.value)}</div>
        </div>
      `;
    })
    .join('');
}

function renderKeyValueSectionHtml(section: ReportKeyValueSection): string {
  return `
    <section class="report-section">
      ${section.title ? `<h2 class="section-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</h2>` : ''}
      ${section.subtitle ? `<p class="section-subtitle">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</p>` : ''}
      ${section.notice ? `<div class="section-notice">${escapeHtml(sanitizeForbiddenPrintTerms(section.notice))}</div>` : ''}
      ${
        !section.rows || section.rows.length === 0
          ? `<p class="empty-msg">${escapeHtml(section.emptyMessage || 'Sin datos en el período')}</p>`
          : `<div class="kv-list">${renderKeyValueRowsHtml(section.rows)}</div>`
      }
    </section>
  `;
}

function renderTableSectionHtml(section: ReportTableSection): string {
  const colCount = Math.max(1, section.columns.length);

  const theadHtml = `
    <thead>
      <tr>
        ${section.columns
          .map((col) => {
            const align = col.align || 'left';
            const style = col.width ? ` style="width: ${escapeHtml(col.width)};"` : '';
            return `<th class="align-${align}"${style}>${escapeHtml(sanitizeForbiddenPrintTerms(col.label))}</th>`;
          })
          .join('')}
      </tr>
    </thead>
  `;

  const tbodyRowsHtml =
    !section.rows || section.rows.length === 0
      ? `<tr><td colspan="${colCount}" class="empty-cell">${escapeHtml(
          section.emptyMessage || 'Sin datos en el período'
        )}</td></tr>`
      : section.rows
          .map((row) => {
            const mainCells = section.columns
              .map((col) => {
                const align = col.align || 'left';
                const mono = col.mono ? ' cell-mono' : '';
                const val = sanitizeForbiddenPrintTerms(row.cells[col.key] ?? '');
                return `<td class="align-${align}${mono}">${escapeHtml(val)}</td>`;
              })
              .join('');

            const subRowsHtml =
              row.subRows && row.subRows.length > 0
                ? `
                  <tr class="sub-row-container">
                    <td colspan="${colCount}" class="sub-row-cell">
                      <div class="sub-row-box">
                        ${row.subRows
                          .map((sr) => {
                            const srTone = toneClass(sr.tone);
                            return `
                              <div class="sub-row-line">
                                <span class="sub-row-left">${escapeHtml(sanitizeForbiddenPrintTerms(sr.left))}</span>
                                ${
                                  sr.right
                                    ? `<span class="sub-row-right ${srTone}">${escapeHtml(sr.right)}</span>`
                                    : ''
                                }
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    </td>
                  </tr>
                `
                : '';

            return `<tr class="data-row${row.highlight ? ' row-highlight' : ''}">${mainCells}</tr>${subRowsHtml}`;
          })
          .join('');

  const totalsHtml =
    section.totalsRows && section.totalsRows.length > 0
      ? `<div class="table-totals-box">${renderKeyValueRowsHtml(section.totalsRows)}</div>`
      : '';

  return `
    <section class="report-section">
      ${section.title ? `<h2 class="section-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</h2>` : ''}
      ${section.subtitle ? `<p class="section-subtitle">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</p>` : ''}
      <table class="report-table">
        ${theadHtml}
        <tbody>
          ${tbodyRowsHtml}
        </tbody>
      </table>
      ${totalsHtml}
    </section>
  `;
}

function renderChartTableSectionHtml(section: ReportChartTableSection): string {
  const hasCount = Boolean(section.headers.countLabel);
  const hasExtra = Boolean(section.headers.extraLabel);
  const colCount = 2 + (hasCount ? 1 : 0) + (hasExtra ? 1 : 0);

  return `
    <section class="report-section">
      <h2 class="section-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</h2>
      ${section.subtitle ? `<p class="section-subtitle">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</p>` : ''}
      <table class="report-table">
        <thead>
          <tr>
            <th class="align-left">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.label))}</th>
            ${hasCount ? `<th class="align-right">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.countLabel))}</th>` : ''}
            <th class="align-right">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.valueLabel))}</th>
            ${hasExtra ? `<th class="align-right">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.extraLabel))}</th>` : ''}
          </tr>
        </thead>
        <tbody>
          ${
            !section.rows || section.rows.length === 0
              ? `<tr><td colspan="${colCount}" class="empty-cell">${escapeHtml(
                  section.emptyMessage || 'Sin datos en el período'
                )}</td></tr>`
              : section.rows
                  .map(
                    (r) => `
                <tr class="data-row">
                  <td class="align-left">${escapeHtml(sanitizeForbiddenPrintTerms(r.label))}</td>
                  ${hasCount ? `<td class="align-right cell-mono">${escapeHtml(r.count || '0')}</td>` : ''}
                  <td class="align-right cell-mono">${escapeHtml(r.value)}</td>
                  ${hasExtra ? `<td class="align-right">${escapeHtml(r.extra || '')}</td>` : ''}
                </tr>
              `
                  )
                  .join('')
          }
          ${
            section.totalsRow
              ? `
            <tr class="data-row row-highlight">
              <td class="align-left"><strong>${escapeHtml(sanitizeForbiddenPrintTerms(section.totalsRow.label))}</strong></td>
              ${
                hasCount
                  ? `<td class="align-right cell-mono"><strong>${escapeHtml(
                      section.totalsRow.count || ''
                    )}</strong></td>`
                  : ''
              }
              <td class="align-right cell-mono"><strong>${escapeHtml(section.totalsRow.value)}</strong></td>
              ${hasExtra ? `<td class="align-right"><strong>${escapeHtml(section.totalsRow.extra || '')}</strong></td>` : ''}
            </tr>
          `
              : ''
          }
        </tbody>
      </table>
    </section>
  `;
}

function renderSectionHtml(section: ReportSection): string {
  if (section.type === 'keyValue') return renderKeyValueSectionHtml(section);
  if (section.type === 'table') return renderTableSectionHtml(section);
  return renderChartTableSectionHtml(section);
}

function safeThermalPdfText(text: string | null | undefined): string {
  if (!text) return '';
  return stripNonWinAnsiEmojis(sanitizeForbiddenPrintTerms(text))
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2192/g, ' -> ')
    .replace(/\u00B7/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderThermal80SectionHtml(section: ReportSection): string {
  if (section.type === 'keyValue') {
    const rowsHtml =
      !section.rows || section.rows.length === 0
        ? `<div class="empty-msg">${escapeHtml(section.emptyMessage || 'Sin datos en el período')}</div>`
        : section.rows
            .map((row) => {
              const cls = [
                'kv-row',
                row.isTotal || row.doubleHeight ? 'kv-total' : '',
                row.indent ? 'kv-indent' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return `
                <div class="${cls}">
                  <div class="kv-left">
                    <div class="kv-label">${escapeHtml(sanitizeForbiddenPrintTerms(row.label))}</div>
                    ${row.sublabel ? `<div class="kv-sub">${escapeHtml(sanitizeForbiddenPrintTerms(row.sublabel))}</div>` : ''}
                    ${row.comparisonText ? `<div class="kv-sub">${escapeHtml(sanitizeForbiddenPrintTerms(row.comparisonText))}</div>` : ''}
                  </div>
                  <div class="kv-val mono ${toneClass(row.tone)}">${escapeHtml(row.value)}</div>
                </div>
              `;
            })
            .join('');

    return `
      <section class="t80-section">
        ${section.title ? `<div class="t80-sec-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</div>` : ''}
        ${section.subtitle ? `<div class="t80-sec-sub">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</div>` : ''}
        ${section.notice ? `<div class="t80-notice">${escapeHtml(sanitizeForbiddenPrintTerms(section.notice))}</div>` : ''}
        <div>${rowsHtml}</div>
      </section>
    `;
  }

  if (section.type === 'table') {
    const cols = section.columns || [];
    const primaryCol = cols[0];
    const secondaryCols = cols.slice(1);
    const rowsHtml =
      !section.rows || section.rows.length === 0
        ? `<div class="empty-msg">${escapeHtml(section.emptyMessage || 'Sin datos en el período')}</div>`
        : section.rows
            .map((row) => {
              const primaryVal = primaryCol
                ? sanitizeForbiddenPrintTerms(row.cells[primaryCol.key] ?? '')
                : '';
              const detailLines = secondaryCols
                .map((col) => {
                  const val = sanitizeForbiddenPrintTerms(row.cells[col.key] ?? '');
                  if (!val) return '';
                  return `
                    <div class="t80-detail-row">
                      <span class="t80-detail-label">${escapeHtml(sanitizeForbiddenPrintTerms(col.label))}:</span>
                      <span class="t80-detail-val${col.mono ? ' mono' : ''}">${escapeHtml(val)}</span>
                    </div>
                  `;
                })
                .join('');

              const subRowsHtml =
                row.subRows && row.subRows.length > 0
                  ? row.subRows
                      .map(
                        (sr) => `
                        <div class="t80-detail-row">
                          <span class="t80-detail-label">${escapeHtml(sanitizeForbiddenPrintTerms(sr.left))}</span>
                          ${sr.right ? `<span class="t80-detail-val mono ${toneClass(sr.tone)}">${escapeHtml(sr.right)}</span>` : ''}
                        </div>
                      `,
                      )
                      .join('')
                  : '';

              return `
                <div class="t80-card${row.highlight ? ' t80-card-hi' : ''}">
                  ${primaryVal ? `<div class="t80-card-title">${escapeHtml(primaryVal)}</div>` : ''}
                  ${detailLines}
                  ${subRowsHtml}
                </div>
              `;
            })
            .join('');

    const totalsHtml =
      section.totalsRows && section.totalsRows.length > 0
        ? `<div class="t80-totals">${section.totalsRows
            .map(
              (r) => `
              <div class="kv-row kv-total">
                <div class="kv-left"><div class="kv-label">${escapeHtml(sanitizeForbiddenPrintTerms(r.label))}</div></div>
                <div class="kv-val mono ${toneClass(r.tone)}">${escapeHtml(r.value)}</div>
              </div>`,
            )
            .join('')}</div>`
        : '';

    return `
      <section class="t80-section">
        ${section.title ? `<div class="t80-sec-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</div>` : ''}
        ${section.subtitle ? `<div class="t80-sec-sub">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</div>` : ''}
        <div>${rowsHtml}</div>
        ${totalsHtml}
      </section>
    `;
  }

  // chartTable
  const hasCount = Boolean(section.headers.countLabel);
  const hasExtra = Boolean(section.headers.extraLabel);
  const rowsHtml =
    !section.rows || section.rows.length === 0
      ? `<div class="empty-msg">${escapeHtml(section.emptyMessage || 'Sin datos en el período')}</div>`
      : section.rows
          .map(
            (r) => `
            <div class="t80-card">
              <div class="t80-card-title">${escapeHtml(sanitizeForbiddenPrintTerms(r.label))}</div>
              ${hasCount ? `<div class="t80-detail-row"><span class="t80-detail-label">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.countLabel))}:</span><span class="t80-detail-val mono">${escapeHtml(r.count || '0')}</span></div>` : ''}
              <div class="t80-detail-row"><span class="t80-detail-label">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.valueLabel))}:</span><span class="t80-detail-val mono">${escapeHtml(r.value)}</span></div>
              ${hasExtra && r.extra ? `<div class="t80-detail-row"><span class="t80-detail-label">${escapeHtml(sanitizeForbiddenPrintTerms(section.headers.extraLabel))}:</span><span class="t80-detail-val">${escapeHtml(r.extra)}</span></div>` : ''}
            </div>
          `,
          )
          .join('');

  const totalHtml = section.totalsRow
    ? `
      <div class="t80-totals">
        <div class="kv-row kv-total">
          <div class="kv-left"><div class="kv-label">${escapeHtml(sanitizeForbiddenPrintTerms(section.totalsRow.label))}</div></div>
          <div class="kv-val mono">${escapeHtml(section.totalsRow.value)}</div>
        </div>
      </div>`
    : '';

  return `
    <section class="t80-section">
      <div class="t80-sec-title">${escapeHtml(sanitizeForbiddenPrintTerms(section.title))}</div>
      ${section.subtitle ? `<div class="t80-sec-sub">${escapeHtml(sanitizeForbiddenPrintTerms(section.subtitle))}</div>` : ''}
      <div>${rowsHtml}</div>
      ${totalHtml}
    </section>
  `;
}

function buildThermalReportHtml80(doc: ReportDocument): string {
  const b = doc.business;
  const footerLegend = doc.footerText || DEFAULT_REPORT_FOOTER_TEXT;
  const metaParts: string[] = [];
  if (b.branchName) metaParts.push(`Sucursal: ${escapeHtml(b.branchName)}`);
  if (b.showTaxId !== false && b.taxId) metaParts.push(`RUC: ${escapeHtml(b.taxId)}`);
  if (b.showPhone !== false && b.phone) metaParts.push(`Tel.: ${escapeHtml(b.phone)}`);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(buildSuggestedReportPdfName(doc).replace(/\.pdf$/, ''))}</title>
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
      word-break: break-word;
    }
    .doc-title {
      font-size: 12.5px;
      font-weight: 800;
      text-align: center;
      color: #000000;
      line-height: 1.25;
      word-break: break-word;
    }
    .divider {
      border-top: 1px dashed #64748B;
      margin: 6px 0;
    }
    .divider-double {
      border-top: 2px dashed #1E293B;
      margin: 7px 0;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      font-size: 10px;
      margin-bottom: 2px;
    }
    .meta-label { color: #334155; flex-shrink: 0; }
    .meta-val { color: #0F172A; font-weight: 600; text-align: right; word-break: break-word; }
    .t80-section {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1.5px dashed #334155;
    }
    .t80-sec-title {
      font-size: 10.5px;
      font-weight: 800;
      color: #000000;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .t80-sec-sub {
      font-size: 9.5px;
      color: #475569;
      margin-bottom: 4px;
    }
    .t80-notice {
      background: #FFFBEB;
      border: 1px solid #FDE68A;
      color: #92400E;
      border-radius: 4px;
      padding: 4px 6px;
      font-size: 9.5px;
      margin-bottom: 5px;
      word-break: break-word;
    }
    .kv-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      padding: 2.5px 0;
      font-size: 10.5px;
    }
    .kv-indent { padding-left: 8px; }
    .kv-total {
      border-top: 1px dashed #1E293B;
      margin-top: 3px;
      padding-top: 4px;
      font-weight: 800;
      font-size: 11px;
    }
    .kv-left { flex: 1; min-width: 0; }
    .kv-label { color: #1E293B; word-break: break-word; }
    .kv-sub { font-size: 9.5px; color: #475569; }
    .kv-val { font-weight: 700; text-align: right; white-space: nowrap; color: #0F172A; }
    .tone-positive { color: #047857; }
    .tone-negative { color: #B91C1C; }
    .tone-warning { color: #B45309; }
    .tone-accent { color: #6D28D9; }
    .t80-card {
      padding: 4.5px 0;
      border-bottom: 1px dashed #CBD5E1;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .t80-card:last-child { border-bottom: none; }
    .t80-card-hi { font-weight: 700; }
    .t80-card-title {
      font-size: 10.5px;
      font-weight: 700;
      color: #0F172A;
      margin-bottom: 2px;
      word-break: break-word;
    }
    .t80-detail-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      font-size: 10px;
      margin-bottom: 1.5px;
    }
    .t80-detail-label { color: #475569; flex-shrink: 0; }
    .t80-detail-val { color: #0F172A; font-weight: 600; text-align: right; word-break: break-word; }
    .t80-totals { margin-top: 4px; }
    .empty-msg {
      text-align: center;
      color: #64748B;
      font-style: italic;
      font-size: 10px;
      padding: 6px 0;
    }
    .footer-note {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed #64748B;
      text-align: center;
      font-size: 9.5px;
      color: #475569;
      word-break: break-word;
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
  ${b.showBusinessName !== false && b.businessName ? `<div class="biz-name">${escapeHtml(b.businessName)}</div>` : ''}
  ${metaParts.length > 0 ? `<div class="biz-meta">${metaParts.join(' · ')}</div>` : ''}
  ${b.showAddress !== false && b.address ? `<div class="biz-meta">${escapeHtml(b.address)}</div>` : ''}

  <div class="divider-double"></div>
  <div class="doc-title">${escapeHtml(sanitizeForbiddenPrintTerms(doc.title))}</div>
  <div class="divider"></div>

  ${doc.period.label ? `<div class="meta-row"><span class="meta-label">Período:</span><span class="meta-val">${escapeHtml(doc.period.label)}</span></div>` : ''}
  <div class="meta-row"><span class="meta-label">Rango:</span><span class="meta-val">${escapeHtml(doc.period.fromFormatted)} a ${escapeHtml(doc.period.toFormatted)}</span></div>
  <div class="meta-row"><span class="meta-label">Filtros:</span><span class="meta-val">${escapeHtml(sanitizeForbiddenPrintTerms(doc.filtersText || '—'))}</span></div>
  <div class="meta-row"><span class="meta-label">Impreso:</span><span class="meta-val">${escapeHtml(doc.printedBy)} · ${escapeHtml(doc.printedAt)}</span></div>

  <main>
    ${doc.sections.map(renderThermal80SectionHtml).join('\n')}
  </main>

  <div class="footer-note">${escapeHtml(footerLegend)}</div>
</body>
</html>`;
}

/**
 * Construye el documento HTML completo para hoja carta vertical o rollo 80 mm.
 */
export function buildReportPdfHtml(doc: ReportDocument): string {
  if (doc.variant === 'loadingList' && doc.loadingListData) {
    return buildLoadingListHtml(doc.loadingListData, doc.paperFormat);
  }
  if (doc.variant === 'pickSheets' && doc.pickSheetsData) {
    return buildPickSheetsHtml(doc.pickSheetsData, doc.paperFormat);
  }
  if (doc.paperFormat === 'thermal80') {
    return buildThermalReportHtml80(doc);
  }
  const b = doc.business;
  const footerLegend = doc.footerText || DEFAULT_REPORT_FOOTER_TEXT;
  const isRouteSheet = doc.variant === 'routeSheet';

  const metaDetails: string[] = [];
  if (b.branchName) metaDetails.push(`Sucursal: ${escapeHtml(b.branchName)}`);
  if (b.showTaxId !== false && b.taxId) metaDetails.push(`RUC: ${escapeHtml(b.taxId)}`);
  if (b.showPhone !== false && b.phone) metaDetails.push(`Tel: ${escapeHtml(b.phone)}`);

  const headerLinesHtml =
    b.headerLines && b.headerLines.length > 0
      ? b.headerLines
          .filter((l) => Boolean(l && l.trim()))
          .map((l) => `<div class="biz-extra">${escapeHtml(l)}</div>`)
          .join('')
      : '';

  const compactHeaderHtml = isRouteSheet
    ? `
    <header class="route-header">
      <div>
        <div class="route-title">${escapeHtml(sanitizeForbiddenPrintTerms(doc.title))}</div>
        ${doc.filtersText ? `<div class="route-subtitle">${escapeHtml(sanitizeForbiddenPrintTerms(doc.filtersText))}</div>` : ''}
      </div>
      <div class="route-biz">
        ${
          b.showBusinessName !== false && b.businessName
            ? `<div class="route-biz-name">${escapeHtml(b.businessName)}</div>`
            : ''
        }
        <div class="route-biz-meta">${escapeHtml(doc.period.fromFormatted)} – ${escapeHtml(doc.period.toFormatted)} · ${doc.rowCount} ${doc.rowCount === 1 ? 'cliente' : 'clientes'}</div>
      </div>
    </header>`
    : `
    <header class="doc-header">
      <div class="biz-block">
        ${
          b.showLogo && b.logoImage
            ? `<img src="${b.logoImage}" alt="Logo" class="biz-logo" />`
            : ''
        }
        <div>
          ${
            b.showBusinessName !== false && b.businessName
              ? `<div class="biz-name">${escapeHtml(b.businessName)}</div>`
              : ''
          }
          ${metaDetails.length > 0 ? `<div class="biz-meta">${metaDetails.join(' · ')}</div>` : ''}
          ${
            b.showAddress !== false && b.address
              ? `<div class="biz-meta">${escapeHtml(b.address)}</div>`
              : ''
          }
          ${headerLinesHtml}
        </div>
      </div>

      <div class="report-meta-block">
        <div class="report-title">${escapeHtml(sanitizeForbiddenPrintTerms(doc.title))}</div>
        ${
          doc.period.label
            ? `<div class="report-period">Período: ${escapeHtml(doc.period.label)}</div>`
            : ''
        }
        <div class="report-meta biz-meta">
          Desde ${escapeHtml(doc.period.fromFormatted)} hasta ${escapeHtml(doc.period.toFormatted)} (Managua)
        </div>
        <div class="report-printed">
          Impreso por ${escapeHtml(doc.printedBy)} el ${escapeHtml(doc.printedAt)}
        </div>
      </div>
    </header>

    <div class="filters-bar">
      <strong>Filtros aplicados:</strong> ${escapeHtml(sanitizeForbiddenPrintTerms(doc.filtersText || '—'))}
    </div>`;

  const routeSheetCss = isRouteSheet
    ? `
    @page {
      size: letter portrait;
      margin: 11mm 14mm;
    }
    .route-header {
      border-bottom: 2px solid #111827;
      padding-bottom: 6px;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .route-title {
      font-size: 15px;
      font-weight: 800;
      color: #0F0F0F;
      letter-spacing: 0.02em;
    }
    .route-subtitle {
      font-size: 10px;
      color: #4B5563;
      margin-top: 2px;
    }
    .route-biz {
      text-align: right;
      flex-shrink: 0;
    }
    .route-biz-name {
      font-size: 11px;
      font-weight: 700;
      color: #111827;
    }
    .route-biz-meta {
      font-size: 9.5px;
      color: #4B5563;
    }
    .report-section {
      margin-bottom: 8px;
    }
    .report-table {
      font-size: 11px;
    }
    .report-table th {
      padding: 4px 6px;
      font-size: 10.5px;
    }
    .report-table td {
      padding: 3.5px 6px;
      line-height: 1.25;
      border-bottom: 1px solid #E5E7EB;
    }
    .cell-mono {
      white-space: nowrap;
    }
    .table-totals-box {
      margin-top: 6px;
      border: 1.5px solid #111827;
      border-radius: 4px;
    }
    .kv-grand-total {
      font-size: 13px;
      padding: 6px 10px;
    }
    `
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(buildSuggestedReportPdfName(doc).replace(/\.pdf$/, ''))}</title>
  <style>
    @page {
      size: letter portrait;
      margin: 15mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      font-size: 11px;
      line-height: 1.42;
      color: #111827;
      background: #FFFFFF;
      padding: 0;
      margin: 0;
    }
    .doc-container {
      width: 100%;
      max-width: 100%;
    }
    .doc-header {
      border-bottom: 2px solid #111827;
      padding-bottom: 10px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .biz-block {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      max-width: 58%;
    }
    .biz-logo {
      max-height: 48px;
      max-width: 80px;
      object-fit: contain;
    }
    .biz-name {
      font-size: 15px;
      font-weight: 700;
      color: #0F0F0F;
      margin-bottom: 2px;
      line-height: 1.2;
    }
    .biz-meta, .biz-extra {
      font-size: 10.5px;
      color: #4B5563;
      line-height: 1.35;
    }
    .report-meta-block {
      text-align: right;
      max-width: 42%;
    }
    .report-title {
      font-size: 15px;
      font-weight: 700;
      color: #0F0F0F;
      margin-bottom: 3px;
      line-height: 1.2;
    }
    .report-period {
      font-size: 10.5px;
      color: #1F2937;
      font-weight: 600;
    }
    .report-printed {
      font-size: 10px;
      color: #6B7280;
      margin-top: 2px;
    }
    .filters-bar {
      background: #F9FAFB;
      border: 1px solid #E5E7EB;
      border-radius: 6px;
      padding: 6px 10px;
      margin-bottom: 14px;
      font-size: 10px;
      color: #374151;
    }
    .filters-bar strong {
      color: #111827;
    }
    .report-section {
      margin-bottom: 16px;
      page-break-inside: auto;
      break-inside: auto;
    }
    .section-title {
      font-size: 12px;
      font-weight: 700;
      color: #111827;
      border-bottom: 1px solid #D1D5DB;
      padding-bottom: 4px;
      margin-bottom: 8px;
      page-break-after: avoid;
      break-after: avoid;
    }
    .section-subtitle {
      font-size: 10px;
      color: #6B7280;
      margin-bottom: 6px;
    }
    .section-notice {
      background: #FFFBEB;
      border: 1px solid #FDE68A;
      color: #92400E;
      border-radius: 5px;
      padding: 5px 8px;
      font-size: 10px;
      margin-bottom: 8px;
    }
    .kv-list {
      border: 1px solid #E5E7EB;
      border-radius: 6px;
      overflow: hidden;
    }
    .kv-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding: 5px 10px;
      border-bottom: 1px solid #F3F4F6;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .kv-row:last-child {
      border-bottom: none;
    }
    .kv-indent {
      padding-left: 20px;
      background: #FCFCFD;
    }
    .kv-total {
      background: #F3F4F6;
      border-top: 1px solid #D1D5DB;
      font-weight: 700;
    }
    .kv-grand-total {
      background: #EEF2FF;
      border-top: 1.5px solid #111827;
      font-size: 12px;
      font-weight: 700;
      padding: 7px 10px;
    }
    .kv-left {
      flex: 1;
      min-width: 0;
    }
    .kv-label {
      color: #111827;
    }
    .kv-sublabel {
      font-size: 9.5px;
      color: #6B7280;
      margin-top: 1px;
    }
    .kv-comparison {
      font-size: 9.5px;
      color: #4B5563;
      margin-top: 1px;
    }
    .kv-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-weight: 600;
      white-space: nowrap;
      text-align: right;
      color: #111827;
    }
    .tone-positive { color: #047857; }
    .tone-negative { color: #B91C1C; }
    .tone-warning { color: #B45309; }
    .tone-accent { color: #6D28D9; }

    .report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      table-layout: auto;
    }
    .report-table thead {
      display: table-header-group;
    }
    .report-table tfoot {
      display: table-footer-group;
    }
    .report-table th {
      background: #F3F4F6;
      color: #111827;
      font-weight: 700;
      padding: 6px 7px;
      border-top: 1px solid #D1D5DB;
      border-bottom: 1.5px solid #9CA3AF;
    }
    .report-table td {
      padding: 5px 7px;
      border-bottom: 1px solid #E5E7EB;
      vertical-align: top;
      color: #1F2937;
    }
    .report-table tr.data-row {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .report-table tr.row-highlight td {
      background: #F9FAFB;
      font-weight: 700;
    }
    .sub-row-container {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sub-row-cell {
      padding: 0 7px 5px 18px !important;
      background: #FAFAFA;
      border-bottom: 1px solid #D1D5DB !important;
    }
    .sub-row-box {
      border-left: 2px solid #D1D5DB;
      padding-left: 8px;
      padding-top: 3px;
    }
    .sub-row-line {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 9.5px;
      color: #4B5563;
      padding: 1px 0;
    }
    .sub-row-right {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      white-space: nowrap;
    }
    .table-totals-box {
      margin-top: 8px;
      border: 1px solid #D1D5DB;
      border-radius: 6px;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .align-left { text-align: left; }
    .align-right { text-align: right; }
    .align-center { text-align: center; }
    .cell-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .empty-msg, .empty-cell {
      text-align: center;
      color: #6B7280;
      font-style: italic;
      padding: 12px;
    }
    .doc-footer {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #E5E7EB;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9px;
      color: #6B7280;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    @media screen {
      body {
        padding: 18px 20px;
      }
    }
    @media print {
      body {
        background: transparent !important;
        padding: 0;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .no-print {
        display: none !important;
      }
    }
    ${routeSheetCss}
  </style>
</head>
<body>
  <div class="doc-container">
    ${compactHeaderHtml}

    <main>
      ${doc.sections.map(renderSectionHtml).join('\n')}
    </main>

    <footer class="doc-footer">
      <span>${escapeHtml(footerLegend)}</span>
      <span class="page-legend">Página 1</span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Abre el diálogo de impresión nativo del navegador de forma aislada e instantánea mediante un iframe oculto.
 */
export function printReportHtmlViaIframe(html: string, title?: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = 'none';
    iframe.style.visibility = 'hidden';

    document.body.appendChild(iframe);

    let settled = false;
    let removeTimer: ReturnType<typeof setTimeout> | null = null;
    const removeIframe = () => {
      if (removeTimer) {
        clearTimeout(removeTimer);
        removeTimer = null;
      }
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const scheduleSafeCleanup = () => {
      // En móviles/Android cw.print() es asíncrono y el spooler de impresión lee el iframe
      // durante varios segundos; evitar destruirlo a los 500ms.
      removeTimer = setTimeout(removeIframe, 60000);
      setTimeout(resolveOnce, 400);
    };

    const triggerPrint = () => {
      try {
        const cw = iframe.contentWindow;
        if (!cw) {
          removeIframe();
          resolveOnce();
          return;
        }

        if (title && cw.document) {
          cw.document.title = title;
        }

        cw.addEventListener('afterprint', removeIframe, { once: true });
        cw.focus();
        cw.print();
        scheduleSafeCleanup();
      } catch (err) {
        console.error('[printReportHtmlViaIframe] Error al invocar print:', err);
        removeIframe();
        resolveOnce();
      }
    };

    iframe.onload = triggerPrint;

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
    } else {
      removeIframe();
      resolveOnce();
    }
  });
}

function buildIsolatedReportDom(html: string, targetPx: number): {
  wrapper: HTMLDivElement;
  container: HTMLDivElement;
} {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const styleEl = parsed.querySelector('style');
  let scopedCss = styleEl ? styleEl.textContent || '' : '';

  // Encapsular estilos al contenedor para evitar fugas CSS hacia/desde Tailwind
  scopedCss = scopedCss
    .replace(/@page\s*\{[\s\S]*?\}/g, '')
    .replace(/(^|[\s,}])body(?=[\s,{:])/gi, '$1.report-pdf-root')
    .replace(/^\s*\*\s*\{/gm, '.report-pdf-root, .report-pdf-root * {');

  // El HTML incluye .doc-footer ("Página 1") para ventana de impresión del navegador;
  // en PDF generado por jsPDF estampamos el paginado real ("Página X de Y") en cada hoja.
  // Usar Arial/Helvetica en .report-pdf-root coincide métricamente con las fuentes estándar de jsPDF
  // para evitar palabras pegadas en negrita o recortes en texto alineado a la derecha.
  scopedCss += `
    .report-pdf-root {
      width: ${targetPx - 8}px;
      background: #FFFFFF;
      color: #111827;
      padding: 0 4px 0 0 !important;
      margin: 0 !important;
      font-family: Arial, Helvetica, sans-serif !important;
    }
    .report-pdf-root .kv-value,
    .report-pdf-root .cell-mono,
    .report-pdf-root .sub-row-right {
      font-family: 'Courier New', Courier, monospace !important;
    }
    .report-pdf-root .doc-footer {
      display: none !important;
    }
  `;

  // Contenedor anclado dentro del viewport (nunca left:-9999px, porque html2canvas clona
  // estilos computados del nodo y desplazaría todo el contenido fuera del lienzo -> PDF blanco).
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-print-light', 'true');
  wrapper.className = 'paper-surface';
  wrapper.style.position = 'fixed';
  wrapper.style.left = '0';
  wrapper.style.top = '0';
  wrapper.style.width = `${targetPx}px`;
  wrapper.style.height = '0';
  wrapper.style.overflow = 'hidden';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zIndex = '-1';
  wrapper.style.background = '#FFFFFF';
  wrapper.style.colorScheme = 'light';

  const container = document.createElement('div');
  container.setAttribute('data-print-light', 'true');
  container.className = 'report-pdf-root paper-surface';
  container.style.colorScheme = 'light';
  container.innerHTML = `<style>${scopedCss}</style>${parsed.body.innerHTML}`;

  wrapper.appendChild(container);
  document.body.appendChild(wrapper);

  return { wrapper, container };
}

async function waitForReportImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map((img) => {
      const src = img.getAttribute('src') || '';
      if (src && !src.startsWith('data:') && !src.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
        // Reasignar src fuerza recarga CORS si ya estaba en caché sin CORS headers
        img.src = src;
      }

      if (img.complete && img.naturalWidth > 0) {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          resolve();
        }, 4000);
        img.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          clearTimeout(timer);
          // Evitar que una imagen fallida rompa la captura de html2canvas
          img.style.display = 'none';
          resolve();
        };
      });
    })
  );
}

function drawThermalReportDashedLine(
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
  let cx = x1;
  while (cx < x2) {
    const end = Math.min(cx + 1.6, x2);
    pdf.line(cx, y, end, y);
    if (double) pdf.line(cx, y + 0.9, end, y + 0.9);
    cx += 2.7;
  }
}

function renderThermalReport80Pass(
  pdf: jsPDF,
  doc: ReportDocument,
  dryRun: boolean,
  maxPageHeightMm: number | null = null,
): number {
  const pageW = 80;
  const marginX = 4;
  const contentW = pageW - marginX * 2;
  const centerX = pageW / 2;
  let y = 6;

  const ensureSpace = (neededMm: number) => {
    if (!dryRun && maxPageHeightMm !== null && y + neededMm > maxPageHeightMm - 6) {
      pdf.addPage([80, maxPageHeightMm], 'portrait');
      y = 6;
    }
  };

  const drawCentered = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
  ) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(safeThermalPdfText(text), contentW) as string[];
    ensureSpace(lines.length * lineH + 1);
    if (!dryRun) {
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => pdf.text(ln, centerX, y + i * lineH, { align: 'center' }));
    }
    y += lines.length * lineH;
  };

  const drawLeft = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold',
    rgb: [number, number, number],
    lineH: number,
    indent = 0,
  ) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(safeThermalPdfText(text), contentW - indent) as string[];
    ensureSpace(lines.length * lineH + 1);
    if (!dryRun) {
      pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
      lines.forEach((ln, i) => pdf.text(ln, marginX + indent, y + i * lineH));
    }
    y += lines.length * lineH + 0.3;
  };

  const drawKvLine = (
    label: string,
    value: string,
    opts?: {
      bold?: boolean;
      monoVal?: boolean;
      indent?: number;
      fontSize?: number;
      tone?: ReportTone;
    },
  ) => {
    const fs = opts?.fontSize ?? 7.8;
    const indent = opts?.indent ?? 0;
    const lineH = fs >= 8.2 ? 3.7 : 3.4;
    const cleanLabel = safeThermalPdfText(label);
    const cleanVal = safeThermalPdfText(value);

    pdf.setFont(opts?.monoVal ? 'courier' : 'helvetica', 'bold');
    pdf.setFontSize(fs);
    const rawValW = pdf.getTextWidth(cleanVal);
    const maxValW = Math.min(Math.max(24, rawValW + 1), contentW * 0.56);
    const valLines = pdf.splitTextToSize(cleanVal, maxValW) as string[];

    const labelW = Math.max(20, contentW - indent - maxValW - 2);
    pdf.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    pdf.setFontSize(fs);
    const labelLines = pdf.splitTextToSize(cleanLabel, labelW) as string[];

    const rowH = Math.max(labelLines.length, valLines.length, 1) * lineH + 0.6;
    ensureSpace(rowH);

    if (!dryRun) {
      pdf.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
      pdf.setFontSize(fs);
      pdf.setTextColor(opts?.bold ? 15 : 51, opts?.bold ? 23 : 65, opts?.bold ? 42 : 85);
      labelLines.forEach((ln, i) => pdf.text(ln, marginX + indent, y + i * lineH));

      pdf.setFont(opts?.monoVal ? 'courier' : 'helvetica', 'bold');
      pdf.setFontSize(fs);
      if (opts?.tone === 'positive') pdf.setTextColor(4, 120, 87);
      else if (opts?.tone === 'negative') pdf.setTextColor(185, 28, 28);
      else if (opts?.tone === 'warning') pdf.setTextColor(180, 83, 9);
      else if (opts?.tone === 'accent') pdf.setTextColor(109, 40, 217);
      else pdf.setTextColor(15, 23, 42);
      valLines.forEach((ln, i) => pdf.text(ln, pageW - marginX, y + i * lineH, { align: 'right' }));
    }
    y += rowH;
  };

  // Header
  const b = doc.business;
  if (b.showBusinessName !== false && b.businessName) {
    drawCentered(b.businessName, 10.5, 'bold', [0, 0, 0], 4.2);
  }
  const metaParts: string[] = [];
  if (b.branchName) metaParts.push(`Sucursal: ${b.branchName}`);
  if (b.showTaxId !== false && b.taxId) metaParts.push(`RUC: ${b.taxId}`);
  if (b.showPhone !== false && b.phone) metaParts.push(`Tel.: ${b.phone}`);
  if (metaParts.length > 0) {
    drawCentered(metaParts.join(' - '), 7.4, 'normal', [51, 65, 85], 3.2);
  }
  if (b.showAddress !== false && b.address) {
    drawCentered(b.address, 7.4, 'normal', [51, 65, 85], 3.2);
  }

  y += 1.2;
  drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
  y += 4.5;

  drawCentered(doc.title, 9.6, 'bold', [0, 0, 0], 4);
  y += 0.8;
  drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;

  if (doc.period.label) drawKvLine('Período:', doc.period.label);
  drawKvLine('Rango:', `${doc.period.fromFormatted} a ${doc.period.toFormatted}`);
  drawKvLine('Filtros:', doc.filtersText || '-');
  drawKvLine('Impreso:', `${doc.printedBy} - ${doc.printedAt}`);

  // Sections
  for (const section of doc.sections) {
    y += 1.2;
    ensureSpace(10);
    drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, true, dryRun);
    y += 4.5;

    if (section.title) {
      drawLeft(section.title.toUpperCase(), 8.2, 'bold', [0, 0, 0], 3.6);
    }
    if (section.subtitle) {
      drawLeft(section.subtitle, 7.4, 'normal', [71, 85, 105], 3.2);
    }

    if (section.type === 'keyValue') {
      if (section.notice) {
        drawLeft(section.notice, 7.4, 'bold', [146, 64, 14], 3.2);
        y += 0.8;
      }
      if (!section.rows || section.rows.length === 0) {
        drawCentered(section.emptyMessage || 'Sin datos en el período', 7.6, 'normal', [100, 116, 139], 3.4);
      } else {
        for (const row of section.rows) {
          if (row.isTotal || row.doubleHeight) {
            y += 0.6;
            drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
            y += 3.2;
          }
          drawKvLine(row.label, row.value, {
            bold: Boolean(row.isTotal || row.doubleHeight),
            monoVal: true,
            indent: row.indent ? 3 : 0,
            fontSize: row.isTotal || row.doubleHeight ? 8.3 : 7.8,
            tone: row.tone,
          });
          if (row.sublabel) drawLeft(row.sublabel, 7.2, 'normal', [71, 85, 105], 3.1, row.indent ? 3 : 0);
          if (row.comparisonText) {
            drawLeft(row.comparisonText, 7.2, 'normal', [71, 85, 105], 3.1, row.indent ? 3 : 0);
          }
        }
      }
    } else if (section.type === 'table') {
      const cols = section.columns || [];
      const primaryCol = cols[0];
      const secondaryCols = cols.slice(1);
      if (!section.rows || section.rows.length === 0) {
        drawCentered(section.emptyMessage || 'Sin datos en el período', 7.6, 'normal', [100, 116, 139], 3.4);
      } else {
        section.rows.forEach((row, rIdx) => {
          const primaryVal = primaryCol ? row.cells[primaryCol.key] ?? '' : '';
          if (primaryVal) {
            drawLeft(primaryVal, 8.2, 'bold', [15, 23, 42], 3.5);
          }
          for (const col of secondaryCols) {
            const val = row.cells[col.key] ?? '';
            if (!val) continue;
            drawKvLine(`${col.label}:`, val, {
              monoVal: Boolean(col.mono),
              fontSize: 7.5,
            });
          }
          if (row.subRows && row.subRows.length > 0) {
            for (const sr of row.subRows) {
              drawKvLine(sr.left, sr.right || '', {
                monoVal: true,
                indent: 2,
                fontSize: 7.2,
                tone: sr.tone,
              });
            }
          }
          if (rIdx < section.rows.length - 1) {
            y += 0.6;
            drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
            y += 3.2;
          }
        });
      }
      if (section.totalsRows && section.totalsRows.length > 0) {
        y += 0.8;
        drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
        y += 3.2;
        for (const r of section.totalsRows) {
          drawKvLine(r.label, r.value, { bold: true, monoVal: true, fontSize: 8.2, tone: r.tone });
        }
      }
    } else {
      // chartTable
      const hasCount = Boolean(section.headers.countLabel);
      const hasExtra = Boolean(section.headers.extraLabel);
      if (!section.rows || section.rows.length === 0) {
        drawCentered(section.emptyMessage || 'Sin datos en el período', 7.6, 'normal', [100, 116, 139], 3.4);
      } else {
        section.rows.forEach((r, rIdx) => {
          drawLeft(r.label, 8.2, 'bold', [15, 23, 42], 3.5);
          if (hasCount) {
            drawKvLine(`${section.headers.countLabel}:`, r.count || '0', {
              monoVal: true,
              fontSize: 7.5,
            });
          }
          drawKvLine(`${section.headers.valueLabel}:`, r.value, {
            monoVal: true,
            fontSize: 7.5,
          });
          if (hasExtra && r.extra) {
            drawKvLine(`${section.headers.extraLabel}:`, r.extra, { fontSize: 7.5 });
          }
          if (rIdx < section.rows.length - 1) {
            y += 0.6;
            drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
            y += 3.2;
          }
        });
      }
      if (section.totalsRow) {
        y += 0.8;
        drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
        y += 3.2;
        drawKvLine(section.totalsRow.label, section.totalsRow.value, {
          bold: true,
          monoVal: true,
          fontSize: 8.2,
        });
      }
    }
  }

  y += 1.5;
  ensureSpace(10);
  drawThermalReportDashedLine(pdf, marginX, y, pageW - marginX, false, dryRun);
  y += 3.8;
  drawCentered(doc.footerText || DEFAULT_REPORT_FOOTER_TEXT, 7.2, 'normal', [71, 85, 105], 3.2);

  return y + 4;
}

function generateThermalReportPdfBlob80(doc: ReportDocument): Blob {
  const probe = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 200] });
  const measuredHeight = Math.max(85, Math.ceil(renderThermalReport80Pass(probe, doc, true, null)));
  const needsPagination = measuredHeight > 4500;
  const pageHeightMm = needsPagination ? 4500 : measuredHeight;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, pageHeightMm],
  });
  renderThermalReport80Pass(pdf, doc, false, needsPagination ? pageHeightMm : null);
  return pdf.output('blob');
}

/**
 * Genera el Blob PDF en hoja carta o rollo térmico 80 mm.
 */
export async function generateReportPdfBlob(doc: ReportDocument): Promise<Blob> {
  if (doc.variant === 'loadingList' && doc.loadingListData) {
    return generateLoadingListPdfBlob(doc.loadingListData, doc.paperFormat);
  }
  if (doc.variant === 'pickSheets' && doc.pickSheetsData) {
    return generatePickSheetsPdfBlob(doc.pickSheetsData, doc.paperFormat);
  }
  if (doc.paperFormat === 'thermal80') {
    return generateThermalReportPdfBlob80(doc);
  }
  if (typeof window !== 'undefined' && !(window as any).html2canvas) {
    (window as any).html2canvas = html2canvas;
  }

  const html = buildReportPdfHtml(doc);
  const targetPx = 794; // 794px ≈ 210mm a 96 DPI; escala limpia para hoja carta
  const { wrapper, container } = buildIsolatedReportDom(html, targetPx);

  try {
    await waitForReportImages(container);

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'letter',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginTop = 14;
    const marginRight = 14;
    const marginBottom = 18;
    const marginLeft = 14;
    const contentWidth = pageWidth - marginLeft - marginRight;
    const footerText = stripNonWinAnsiEmojis(doc.footerText || DEFAULT_REPORT_FOOTER_TEXT);

    const blob = await new Promise<Blob>((resolve, reject) => {
      pdf.html(container, {
        margin: [marginTop, marginRight, marginBottom, marginLeft],
        width: contentWidth,
        windowWidth: targetPx,
        autoPaging: 'text',
        html2canvas: {
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#FFFFFF',
          logging: false,
          onclone: (clonedDoc: Document) => {
            clonedDoc.documentElement.classList.remove('dark');
            clonedDoc.documentElement.style.colorScheme = 'light';
          },
        },
        callback: (generatedPdf) => {
          try {
            const totalPages = generatedPdf.getNumberOfPages();
            for (let i = 1; i <= totalPages; i++) {
              generatedPdf.setPage(i);
              generatedPdf.setFontSize(8);
              generatedPdf.setTextColor(107, 114, 128); // #6B7280

              // Pie de página institucional y numeración Página X de Y
              const footerY = pageHeight - 9;
              generatedPdf.text(footerText, marginLeft, footerY);
              generatedPdf.text(
                `Página ${i} de ${totalPages}`,
                pageWidth - marginRight,
                footerY,
                { align: 'right' }
              );
            }
            resolve(generatedPdf.output('blob'));
          } catch (e) {
            reject(e);
          }
        },
      });
    });

    return blob;
  } finally {
    if (wrapper.parentNode) {
      wrapper.parentNode.removeChild(wrapper);
    }
  }
}

/**
 * Genera y descarga el archivo PDF en hoja carta usando jsPDF.
 * Pagina el documento y estampa "Página X de Y" y la leyenda institucional en cada hoja.
 */
export async function downloadReportPdfDocument(
  doc: ReportDocument,
  _previewElement?: HTMLElement | null
): Promise<void> {
  const filename = buildSuggestedReportPdfName(doc);
  const blob = await generateReportPdfBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

