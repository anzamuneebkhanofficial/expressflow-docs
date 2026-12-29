const { validateRecord } = require("../validation/record.validation");
const { sendSuccess } = require("../utils/response");

function create(req, res) {
  const record = { id: 1, ...validateRecord(req.body) };
  return sendSuccess(req, res, record, 201);
}

function getById(req, res) {
  return sendSuccess(req, res, {
    id: Number(req.params.recordId),
    name: "Literal record",
    enabled: true
  });
}

function remove(req, res) {
  return res.status(204).send();
}

module.exports = { create, getById, remove };
