import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  listInventory,
  getInventoryById,
  getInventoryByMaterial,
  listStockTransactions,
  getStockTransactionById,
  createManualAdjustment,
  createWarehouseLocation,
  listWarehouseLocations,
  updateWarehouseLocation,
  getWarehouseSummary,
  transferInventoryBetweenLocations,
} from '../services/inventoryService.js';

export const listBalances = asyncHandler(async (req, res) => {
  const { inventory, pagination } = await listInventory(req.query);
  sendSuccess(res, {
    message: 'Inventory balances retrieved successfully',
    data: { inventory },
    meta: { pagination },
  });
});

export const getBalance = asyncHandler(async (req, res) => {
  const inventory = await getInventoryById(req.params.id);
  sendSuccess(res, {
    message: 'Inventory record retrieved successfully',
    data: { inventory },
  });
});

export const getByMaterial = asyncHandler(async (req, res) => {
  const result = await getInventoryByMaterial(req.params.materialId);
  sendSuccess(res, {
    message: 'Material inventory retrieved successfully',
    data: result,
  });
});

export const listTransactions = asyncHandler(async (req, res) => {
  const { transactions, pagination } = await listStockTransactions(req.query);
  sendSuccess(res, {
    message: 'Stock transactions retrieved successfully',
    data: { transactions },
    meta: { pagination },
  });
});

export const getTransaction = asyncHandler(async (req, res) => {
  const transaction = await getStockTransactionById(req.params.id);
  sendSuccess(res, {
    message: 'Stock transaction retrieved successfully',
    data: { transaction },
  });
});

export const createAdjustment = asyncHandler(async (req, res) => {
  const result = await createManualAdjustment(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Stock adjustment recorded successfully',
    data: result,
  });
});

export const getWarehouses = asyncHandler(async (_req, res) => {
  const warehouses = await getWarehouseSummary();
  sendSuccess(res, {
    message: 'Warehouse inventory summary retrieved successfully',
    data: { warehouses },
  });
});

export const listLocations = asyncHandler(async (req, res) => {
  const { locations, pagination } = await listWarehouseLocations(req.query);
  sendSuccess(res, {
    message: 'Warehouse locations retrieved successfully',
    data: { locations },
    meta: { pagination },
  });
});

export const createLocation = asyncHandler(async (req, res) => {
  const location = await createWarehouseLocation(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Warehouse location created successfully',
    data: { location },
  });
});

export const updateLocation = asyncHandler(async (req, res) => {
  const location = await updateWarehouseLocation(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Warehouse location updated successfully',
    data: { location },
  });
});

export const createTransfer = asyncHandler(async (req, res) => {
  const result = await transferInventoryBetweenLocations(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Inventory transfer completed successfully',
    data: result,
  });
});
