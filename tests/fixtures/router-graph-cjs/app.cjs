const express = require("express");
const apiRouter = require("./routes.cjs");
const app = express();

app.use(express.json());
app.use((req, res, next) => {
  req.get("Origin");
  next();
});

app.get(["/health", "/ready"], (req, res) => res.send("ok"));
app.use("/api/v1", apiRouter);
app.use("/internal", apiRouter);

module.exports = app;
