const express = require("express");
const healthRoutes = require("./health.routes");

const router = express.Router();
router.get("/", (_req, res) => res.send("API"));
router.use("/health", healthRoutes);

module.exports = router;
