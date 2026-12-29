import express from "express";

const router = express.Router();
router.get("/projects", (_req, res) => res.json([]));
router.post("/projects", (_req, res) => res.status(201).json({ id: 1 }));

export default router;
