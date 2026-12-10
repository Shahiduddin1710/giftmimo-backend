import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as giftsService from './gifts.service.js';

export async function list(req, res) {
  const { items, pagination } = await giftsService.listGifts(req.user.id, req.validated.query);
  return sendPaginated(res, items, pagination);
}

export async function getById(req, res) {
  const gift = await giftsService.getGiftById(req.user.id, req.validated.params.id);
  return sendSuccess(res, { gift });
}

export async function create(req, res) {
  const gift = await giftsService.createGift(req.user.id, req.body, req.file?.buffer);
  return sendSuccess(res, { gift }, 201, 'Gift saved');
}

export async function update(req, res) {
  const gift = await giftsService.updateGift(
    req.user.id,
    req.validated.params.id,
    req.body,
    req.file?.buffer || null
  );
  return sendSuccess(res, { gift }, 200, 'Gift updated');
}

export async function remove(req, res) {
  await giftsService.deleteGift(req.user.id, req.validated.params.id);
  return sendSuccess(res, { deleted: true }, 200, 'Gift deleted');
}
