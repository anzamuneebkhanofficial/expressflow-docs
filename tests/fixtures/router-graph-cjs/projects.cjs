const express = require("express");
const tasksRouter = require("./tasks.cjs");
const router = express.Router({ mergeParams: true });

router.get("/", listProjects);
router.route("/:projectId")
  .get(getProject)
  .patch([authorize, updateProject]);
router.use("/:projectId/tasks", tasksRouter);
router.get(buildProjectPath(), getDynamicProject);

module.exports = router;
