import { Router as createRouter } from "express";

const router = createRouter({ mergeParams: true });
router.get("/:userId", getUser);

export { router };
