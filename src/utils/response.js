export function sendSuccess(res, data = {}, statusCode = 200, message = undefined) {
  const payload = { success: true, data };
  if (message) {
    payload.message = message;
  }
  return res.status(statusCode).json(payload);
}

export function sendPaginated(res, items, pagination) {
  return res.status(200).json({
    success: true,
    data: items,
    pagination,
  });
}
