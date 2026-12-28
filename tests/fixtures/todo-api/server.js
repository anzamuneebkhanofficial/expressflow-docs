const express = require("express");
const app = express();

app.use(express.json());

const todos = [
  { id: 1, title: "ExpressFlow test karna", completed: false }
];
let nextId = 2;

app.get("/todos", (req, res) => {
  res.status(200).json(todos);
});

app.get("/todos/:id", (req, res) => {
  const todo = todos.find((item) => item.id === Number(req.params.id));
  if (!todo) return res.status(404).json({ error: "Todo nahi mila" });
  res.status(200).json(todo);
});

app.post("/todos", (req, res) => {
  const todo = {
    id: nextId++,
    title: req.body.title,
    completed: false
  };
  todos.push(todo);
  res.status(201).json(todo);
});

app.patch("/todos/:id", (req, res) => {
  const todo = todos.find((item) => item.id === Number(req.params.id));
  if (!todo) return res.status(404).json({ error: "Todo nahi mila" });
  if (req.body.title !== undefined) todo.title = req.body.title;
  if (req.body.completed !== undefined) todo.completed = req.body.completed;
  res.status(200).json(todo);
});

app.delete("/todos/:id", (req, res) => {
  const index = todos.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: "Todo nahi mila" });
  todos.splice(index, 1);
  res.sendStatus(204);
});

app.listen(3000, () => {
  console.log("Todo API is running at http://localhost:3000");
});
