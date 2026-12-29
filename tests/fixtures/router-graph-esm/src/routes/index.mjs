import { Router } from "express";
import { router as usersRouter } from "./users.mjs";

const router = Router();
router.use("/v2/users", usersRouter);

export default router;
