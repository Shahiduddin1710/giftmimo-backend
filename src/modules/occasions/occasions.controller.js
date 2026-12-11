import { sendSuccess } from '../../utils/response.js';
import * as occasionsService from './occasions.service.js';

export async function list(req, res) {
  const result = await occasionsService.listOccasions(req.user.id, req.validated.query);
  return sendSuccess(res, result);
}

export async function getById(req, res) {
  const { id } = req.validated.params;
  const { page, limit } = req.validated.query;
  const result = await occasionsService.getOccasionById(req.user.id, id, { page, limit });
  return sendSuccess(res, result);
}

export async function create(req, res) {
  const occasion = await occasionsService.createOccasion(req.user.id, req.body);
  return sendSuccess(res, { occasion }, 201, 'Occasion created');
}

export async function update(req, res) {
  const occasion = await occasionsService.updateOccasion(
    req.user.id,
    req.validated.params.id,
    req.body
  );
  return sendSuccess(res, { occasion }, 200, 'Occasion updated');
}

export async function remove(req, res) {
  await occasionsService.deleteOccasion(req.user.id, req.validated.params.id);
  return sendSuccess(res, { deleted: true }, 200, 'Occasion deleted');
}
