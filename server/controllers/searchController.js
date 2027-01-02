import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { performGlobalSearch } from '../services/searchService.js';

export const globalSearch = asyncHandler(async (req, res) => {
  const result = await performGlobalSearch(req.query, req.auth);
  sendSuccess(res, {
    message: 'Search results retrieved successfully',
    data: result,
  });
});
