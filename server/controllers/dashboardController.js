import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  getDashboardForRole,
  getAdminDashboard,
  getPurchaseManagerDashboard,
  getGateStaffDashboard,
  getWarehouseStaffDashboard,
  getProductionManagerDashboard,
  getPlantManagerDashboard,
} from '../services/dashboardService.js';

export const getMyDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getDashboardForRole(req.user.role, req.query);
  sendSuccess(res, { message: 'Dashboard loaded successfully', data: { dashboard } });
});

export const adminDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getAdminDashboard(req.query);
  sendSuccess(res, { message: 'Admin dashboard loaded successfully', data: { dashboard } });
});

export const purchaseManagerDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getPurchaseManagerDashboard(req.query);
  sendSuccess(res, { message: 'Purchase Manager dashboard loaded successfully', data: { dashboard } });
});

export const gateStaffDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getGateStaffDashboard(req.query);
  sendSuccess(res, { message: 'Gate Staff dashboard loaded successfully', data: { dashboard } });
});

export const warehouseStaffDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getWarehouseStaffDashboard(req.query);
  sendSuccess(res, { message: 'Warehouse Staff dashboard loaded successfully', data: { dashboard } });
});

export const productionManagerDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getProductionManagerDashboard(req.query);
  sendSuccess(res, { message: 'Production Manager dashboard loaded successfully', data: { dashboard } });
});

export const plantManagerDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getPlantManagerDashboard(req.query);
  sendSuccess(res, { message: 'Plant Manager dashboard loaded successfully', data: { dashboard } });
});
