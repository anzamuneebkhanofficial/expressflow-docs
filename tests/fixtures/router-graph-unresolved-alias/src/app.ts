import express from "express";
import projectsRouter from "@/routes/projects";

const app = express();
app.use("/api", projectsRouter);

export default app;
