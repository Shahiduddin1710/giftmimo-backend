import { sendPaginated, sendSuccess } from '../../utils/response.js';
import * as moneyService from './money.service.js';

export async function summary(req, res) {
  const result = await moneyService.getMoneySummary(req.user.id, req.validated.query);
  return sendSuccess(res, { summary: result });
}

export async function list(req, res) {
  const { items, pagination } = await moneyService.listMoneyGifts(
    req.user.id,
    req.validated.query
  );
  return sendPaginated(res, items, pagination);
}

export async function getById(req, res) {
  const record = await moneyService.getMoneyGiftById(req.user.id, req.validated.params.id);
  return sendSuccess(res, { moneyGift: record });
}

export async function create(req, res) {
  const record = await moneyService.createMoneyGift(req.user.id, req.body);
  return sendSuccess(res, { moneyGift: record }, 201, 'Money gift saved');
}

export async function update(req, res) {
  const record = await moneyService.updateMoneyGift(
    req.user.id,
    req.validated.params.id,
    req.body
  );
  return sendSuccess(res, { moneyGift: record }, 200, 'Money gift updated');
}

export async function remove(req, res) {
  await moneyService.deleteMoneyGift(req.user.id, req.validated.params.id);
  return sendSuccess(res, { deleted: true }, 200, 'Money gift deleted');
}
