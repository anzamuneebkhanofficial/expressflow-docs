import { Router as createRouter } from "express";

const router = createRouter({ mergeParams: true });
router.get("/:accountId", getAccount);

export default router;
