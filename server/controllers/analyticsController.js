import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  getProcurementAnalytics,
  getSupplierPerformanceAnalytics,
  getGateArrivalAnalytics,
  getWarehouseAnalytics,
  getInventoryAnalytics,
  getProductionAnalytics,
  getShortageAnalytics,
} from '../services/analyticsService.js';

export const procurement = asyncHandler(async (req, res) => {
  const analytics = await getProcurementAnalytics(req.query);
  sendSuccess(res, { message: 'Procurement analytics loaded', data: { analytics } });
});

export const suppliers = asyncHandler(async (req, res) => {
  const analytics = await getSupplierPerformanceAnalytics(req.query);
  sendSuccess(res, { message: 'Supplier performance analytics loaded', data: { analytics } });
});

export const gate = asyncHandler(async (req, res) => {
  const analytics = await getGateArrivalAnalytics(req.query);
  sendSuccess(res, { message: 'Gate arrival analytics loaded', data: { analytics } });
});

export const warehouse = asyncHandler(async (req, res) => {
  const analytics = await getWarehouseAnalytics(req.query);
  sendSuccess(res, { message: 'Warehouse analytics loaded', data: { analytics } });
});

export const inventory = asyncHandler(async (req, res) => {
  const analytics = await getInventoryAnalytics(req.query);
  sendSuccess(res, { message: 'Inventory analytics loaded', data: { analytics } });
});

export const production = asyncHandler(async (req, res) => {
  const analytics = await getProductionAnalytics(req.query);
  sendSuccess(res, { message: 'Production analytics loaded', data: { analytics } });
});

export const shortages = asyncHandler(async (req, res) => {
  const analytics = await getShortageAnalytics(req.query);
  sendSuccess(res, { message: 'Shortage analytics loaded', data: { analytics } });
});
