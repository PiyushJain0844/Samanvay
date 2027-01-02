import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { getSettings, updateSettings } from '../services/settingService.js';

export const getGlobalSettings = asyncHandler(async (_req, res) => {
  const settings = await getSettings();
  sendSuccess(res, {
    message: 'Application settings retrieved successfully',
    data: { settings },
  });
});

export const patchGlobalSettings = asyncHandler(async (req, res) => {
  const settings = await updateSettings(req.body, req.user);
  sendSuccess(res, {
    message: 'Application settings updated successfully',
    data: { settings },
  });
});
