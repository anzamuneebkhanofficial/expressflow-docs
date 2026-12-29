const { Router } = require("express");
const router = Router({ mergeParams: true });

router.get("/:taskId", getTask);

module.exports = router;
