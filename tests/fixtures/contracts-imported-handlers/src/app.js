const express = require("express");
const routes = require("./routes/api.routes");

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", routes);
  return app;
}

module.exports = createApp;
