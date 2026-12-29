import { Router } from "express";

const router = Router();
router.get("/:projectId", getProject);

export default router;
