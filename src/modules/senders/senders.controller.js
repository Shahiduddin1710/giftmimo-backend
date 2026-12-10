import { sendSuccess } from '../../utils/response.js';
import * as sendersService from './senders.service.js';

export async function list(req, res) {
  const senders = await sendersService.listSenders(req.user.id, req.validated.query);
  return sendSuccess(res, { senders });
}

export async function getById(req, res) {
  const { id } = req.validated.params;
  const { page, limit } = req.validated.query;
  const result = await sendersService.getSenderById(req.user.id, id, { page, limit });
  return sendSuccess(res, result);
}

export async function create(req, res) {
  const sender = await sendersService.createSender(req.user.id, req.body);
  return sendSuccess(res, { sender }, 201, 'Sender saved');
}

export async function update(req, res) {
  const sender = await sendersService.updateSender(
    req.user.id,
    req.validated.params.id,
    req.body
  );
  return sendSuccess(res, { sender }, 200, 'Sender updated');
}

export async function remove(req, res) {
  await sendersService.deleteSender(req.user.id, req.validated.params.id);
  return sendSuccess(res, { deleted: true }, 200, 'Sender removed');
}
