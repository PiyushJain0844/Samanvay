import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { listAuditLogs, getAuditLogById } from '../services/auditService.js';

export const list = asyncHandler(async (req, res) => {
  const { auditLogs, pagination } = await listAuditLogs(req.query);
  sendSuccess(res, {
    message: 'Audit logs retrieved successfully',
    data: { auditLogs },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const auditLog = await getAuditLogById(req.params.id);
  sendSuccess(res, {
    message: 'Audit log retrieved successfully',
    data: { auditLog },
  });
});
