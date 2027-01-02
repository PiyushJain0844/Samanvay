import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { hasPermission } from '../config/permissions.js';
import { getReportDefinition, generateReportData } from '../services/reportService.js';
import {
  sanitizeFilename,
  generateCsvBuffer,
  generateExcelBuffer,
  generatePdfBuffer,
} from '../utils/reportExporters.js';

function assertCategoryAccess(req, category) {
  const def = getReportDefinition(category);
  if (!hasPermission(req.auth?.role, def.permission)) {
    throw AppError.forbidden('You do not have permission to access this report.', 'FORBIDDEN');
  }
  return def;
}

export const getReport = asyncHandler(async (req, res) => {
  const { category } = req.params;
  assertCategoryAccess(req, category);
  const report = await generateReportData(category, req.query, { forExport: false });
  sendSuccess(res, {
    message: `${report.title} generated successfully`,
    data: {
      category: report.category,
      title: report.title,
      columns: report.columns,
      summary: report.summary,
      rows: report.rows,
    },
    meta: { pagination: report.pagination },
  });
});

export const exportReport = asyncHandler(async (req, res) => {
  const { category } = req.params;
  assertCategoryAccess(req, category);

  const format = String(req.query.format || 'csv').toLowerCase();
  if (!['csv', 'xlsx', 'pdf'].includes(format)) {
    throw AppError.badRequest(
      'Invalid export format. Allowed formats: csv, xlsx, pdf.',
      [{ field: 'format', message: 'Use csv, xlsx, or pdf.' }],
      'INVALID_EXPORT_FORMAT'
    );
  }

  const report = await generateReportData(category, req.query, { forExport: true });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const baseName = sanitizeFilename(`samanvay_${category}_${dateStamp}`);

  let buffer;
  let contentType;
  if (format === 'csv') {
    buffer = generateCsvBuffer(report);
    contentType = 'text/csv; charset=utf-8';
  } else if (format === 'xlsx') {
    buffer = await generateExcelBuffer(report);
    contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  } else {
    buffer = await generatePdfBuffer(report);
    contentType = 'application/pdf';
  }

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${format}"`);
  res.setHeader('X-Export-Truncated', report.truncated ? 'true' : 'false');
  res.status(200).send(buffer);
});
