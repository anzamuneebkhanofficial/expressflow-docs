const express = require("express");
const app = express();

app.get("/users/:id", getUser);
app.post("/users", createUser);

function getUser(req, res) {
  res.status(200).json({ id: req.params.id });
}

function createUser(req, res) {
  res.status(201).json({ id: "unknown" });
}
