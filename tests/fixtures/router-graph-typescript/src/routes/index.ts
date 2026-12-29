import { Router } from "express";
import accountsRouter from "./accounts";

const router = Router();
router.use("/v1/accounts", accountsRouter);

export default router;
