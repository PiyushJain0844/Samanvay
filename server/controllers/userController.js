import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
} from '../services/userService.js';

export const list = asyncHandler(async (req, res) => {
  const { users, pagination } = await listUsers(req.query);
  sendSuccess(res, {
    message: 'Users retrieved successfully',
    data: { users },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const user = await getUserById(req.params.id);
  sendSuccess(res, {
    message: 'User retrieved successfully',
    data: { user },
  });
});

export const create = asyncHandler(async (req, res) => {
  const user = await createUser(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'User account created successfully',
    data: { user },
  });
});

export const update = asyncHandler(async (req, res) => {
  const user = await updateUser(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'User account updated successfully',
    data: { user },
  });
});

export const changeStatus = asyncHandler(async (req, res) => {
  const user = await updateUserStatus(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: user.isActive
      ? 'User account activated successfully'
      : 'User account deactivated successfully',
    data: { user },
  });
});
