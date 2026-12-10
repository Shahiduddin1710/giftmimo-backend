import { AppError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import * as usersService from './users.service.js';

export async function getMe(req, res) {
  const user = await usersService.getCurrentUser(req.user.id);
  return sendSuccess(res, { user });
}

export async function updateMe(req, res) {
  const user = await usersService.updateCurrentUser(req.user.id, req.body);
  return sendSuccess(res, { user }, 200, 'Profile updated');
}

export async function uploadAvatar(req, res) {
  if (!req.file?.buffer) {
    throw new AppError('Please choose an image file', 400, 'IMAGE_REQUIRED');
  }
  const user = await usersService.updateAvatar(req.user.id, req.file.buffer);
  return sendSuccess(res, { user }, 200, 'Profile photo updated');
}

export async function deleteAvatar(req, res) {
  const user = await usersService.removeAvatar(req.user.id);
  return sendSuccess(res, { user }, 200, 'Profile photo removed');
}

export async function changePassword(req, res) {
  await usersService.changePassword(req.user.id, req.body);
  return sendSuccess(res, { updated: true }, 200, 'Password updated. Please log in again.');
}

export async function deleteMe(req, res) {
  await usersService.deleteAccount(req.user.id);
  return sendSuccess(res, { deleted: true }, 200, 'Account permanently deleted');
}
