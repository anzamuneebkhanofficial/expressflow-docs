const express = require("express");
const projectsRouter = require("./projects.cjs");
const router = express.Router();

router.use("/projects", projectsRouter);

module.exports = router;
