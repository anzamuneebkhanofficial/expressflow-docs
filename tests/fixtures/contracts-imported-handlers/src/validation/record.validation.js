function validateRecord(body) {
  if (!body || typeof body.name !== "string") {
    throw new Error("name must be a string");
  }
  if (typeof body.enabled !== "boolean") {
    throw new Error("enabled must be a boolean");
  }
  return { name: body.name, enabled: body.enabled };
}

module.exports = { validateRecord };
