const express = require("express");
const router = express.Router();

router.get("/projects/:projectId", getProject);
router.get("/projects/:id", getProjectById);

module.exports = router;
