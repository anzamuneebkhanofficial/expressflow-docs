const express = require("express");
const controller = require("../controllers/records.controller");
const asyncHandler = require("../utils/async-handler");

const router = express.Router();
router.post("/records", asyncHandler(controller.create));
router.get("/records/:recordId", asyncHandler(controller.getById));
router.delete("/records/:recordId", asyncHandler(controller.remove));

module.exports = router;
