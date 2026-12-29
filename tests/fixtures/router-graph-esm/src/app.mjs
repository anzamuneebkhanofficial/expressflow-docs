import express from "express";
import apiRouter from "./routes/index.mjs";

const app = express();
app.use("/api", apiRouter);

export default app;
