const express = require("express");
const apiRoutes = require("./routes/api.routes");

function createApp() {
  const app = express();
  app.use("/api/v1", apiRoutes);
  return app;
}

module.exports = createApp;
