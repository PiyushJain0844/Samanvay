import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createGoodsReceipt,
  listGoodsReceipts,
  getGoodsReceiptById,
  updateGoodsReceipt,
  postGoodsReceipt,
  getGoodsReceiptHistory,
} from '../services/goodsReceiptService.js';

export const createReceipt = asyncHandler(async (req, res) => {
  const goodsReceipt = await createGoodsReceipt(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Goods receipt created successfully',
    data: { goodsReceipt },
  });
});

export const listReceipts = asyncHandler(async (req, res) => {
  const { goodsReceipts, pagination } = await listGoodsReceipts(req.query);
  sendSuccess(res, {
    message: 'Goods receipts retrieved successfully',
    data: { goodsReceipts },
    meta: { pagination },
  });
});

export const getReceipt = asyncHandler(async (req, res) => {
  const goodsReceipt = await getGoodsReceiptById(req.params.id);
  sendSuccess(res, {
    message: 'Goods receipt retrieved successfully',
    data: { goodsReceipt },
  });
});

export const updateReceipt = asyncHandler(async (req, res) => {
  const goodsReceipt = await updateGoodsReceipt(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Goods receipt updated successfully',
    data: { goodsReceipt },
  });
});

export const postReceipt = asyncHandler(async (req, res) => {
  const goodsReceipt = await postGoodsReceipt(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Goods receipt posted successfully',
    data: { goodsReceipt },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getGoodsReceiptHistory(req.params.id);
  sendSuccess(res, {
    message: 'Goods receipt history retrieved successfully',
    data,
  });
});
