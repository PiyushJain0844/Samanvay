import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export function sanitizeFilename(name) {
  return String(name || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 60);
}

export function formatCellValue(value, type = 'text') {
  if (value === null || value === undefined || value === '') return '';
  if (type === 'date') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
  if (type === 'datetime') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().replace('T', ' ').slice(0, 19);
  }
  if (type === 'number' || type === 'currency') {
    const n = Number(value);
    return Number.isFinite(n) ? (type === 'currency' ? Number(n.toFixed(2)) : n) : '';
  }
  return String(value);
}

function escapeCsvCell(raw) {
  let str = String(raw ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvBuffer({ columns, rows }) {
  const headerLine = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) =>
    columns
      .map((c) => escapeCsvCell(formatCellValue(row[c.key], c.type)))
      .join(',')
  );
  const content = [headerLine, ...dataLines].join('\r\n');
  return Buffer.from(content, 'utf8');
}

export async function generateExcelBuffer({ title, columns, rows, summary = {} }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Samanvay';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31));

  // Title banner
  sheet.addRow([`Samanvay – ${title}`]);
  sheet.getRow(1).font = { bold: true, size: 13 };
  sheet.addRow([`Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`]);
  const summaryEntries = Object.entries(summary);
  if (summaryEntries.length > 0) {
    sheet.addRow([
      summaryEntries.map(([k, v]) => `${k}: ${v}`).join('  |  '),
    ]);
  }
  sheet.addRow([]);

  // Header row
  const headerRow = sheet.addRow(columns.map((c) => c.label));
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  };

  // Data rows
  if (rows.length === 0) {
    sheet.addRow(['No matching records found.']);
  } else {
    for (const row of rows) {
      sheet.addRow(columns.map((c) => formatCellValue(row[c.key], c.type)));
    }
  }

  // Reasonable column widths
  columns.forEach((c, idx) => {
    const col = sheet.getColumn(idx + 1);
    col.width = Math.max(14, Math.min(36, (c.label || '').length + 8));
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function generatePdfBuffer({ title, columns, rows, summary = {} }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 36,
      size: 'A4',
      layout: 'landscape',
      info: { Title: `Samanvay - ${title}`, Author: 'Samanvay' },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(15).fillColor('#0F172A').text(`Samanvay – ${title}`, { align: 'left' });
    doc
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(`Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`);

    const summaryText = Object.entries(summary)
      .map(([k, v]) => `${k}: ${v}`)
      .join('  |  ');
    if (summaryText) {
      doc.moveDown(0.3).fontSize(8.5).fillColor('#1E293B').text(summaryText);
    }

    doc.moveDown(0.8);

    const usableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colWidth = usableWidth / Math.max(1, columns.length);
    const startX = doc.page.margins.left;
    let y = doc.y;

    const drawHeader = () => {
      doc.rect(startX, y, usableWidth, 20).fill('#0F172A');
      doc.fillColor('#FFFFFF').fontSize(7.5).font('Helvetica-Bold');
      columns.forEach((c, idx) => {
        doc.text(c.label, startX + idx * colWidth + 4, y + 6, {
          width: colWidth - 8,
          lineBreak: false,
          ellipsis: true,
        });
      });
      y += 22;
      doc.font('Helvetica').fillColor('#1E293B').fontSize(7);
    };

    drawHeader();

    if (rows.length === 0) {
      doc.fillColor('#64748B').text('No matching records found.', startX + 4, y + 4);
    } else {
      for (let rIdx = 0; rIdx < rows.length; rIdx += 1) {
        if (y > doc.page.height - doc.page.margins.bottom - 24) {
          doc.addPage();
          y = doc.page.margins.top;
          drawHeader();
        }
        if (rIdx % 2 === 1) {
          doc.rect(startX, y - 2, usableWidth, 16).fill('#F8FAFC');
          doc.fillColor('#1E293B');
        }
        const row = rows[rIdx];
        columns.forEach((c, idx) => {
          const val = String(formatCellValue(row[c.key], c.type));
          doc.text(val, startX + idx * colWidth + 4, y + 2, {
            width: colWidth - 8,
            lineBreak: false,
            ellipsis: true,
          });
        });
        y += 16;
      }
    }

    doc.end();
  });
}
