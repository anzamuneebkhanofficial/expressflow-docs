function sendSuccess(req, res, data, statusCode = 200, meta) {
  const body = { success: true, data, requestId: req.id };
  if (meta) body.meta = meta;
  return res.status(statusCode).json(body);
}

module.exports = { sendSuccess };
