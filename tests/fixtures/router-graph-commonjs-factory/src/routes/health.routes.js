const express = require("express");

const router = express.Router();
router.get("/live", (_req, res) => res.send("live"));
router.get("/ready", (_req, res) => res.send("ready"));

module.exports = router;
