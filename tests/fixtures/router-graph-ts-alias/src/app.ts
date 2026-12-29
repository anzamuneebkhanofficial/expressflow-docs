import express from "express";
import projectsRouter from "@/routes/projects";

const app = express();
app.use("/api/v1", projectsRouter);

export default app;
