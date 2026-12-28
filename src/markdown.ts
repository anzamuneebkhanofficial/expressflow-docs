export function renderApiMarkdown(spec: unknown): string {
  type JsonRecord = Record<string, unknown>;

  const asRecord = (value: unknown): JsonRecord =>
    value && typeof value === "object" && !Array.isArray(value)
      ? value as JsonRecord
      : {};
  const text = (value: unknown): string =>
    typeof value === "string" ? value.trim() : "";
  const cell = (value: unknown): string =>
    text(value).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  const record = asRecord(spec);
  const info = asRecord(record.info);
  const paths = asRecord(record.paths);
  const lines = [`# ${text(info.title) || "API reference"}`, ""];

  if (text(info.version)) lines.push(`**Version:** ${text(info.version)}`, "");
  if (text(info.description)) lines.push(text(info.description), "");

  const servers = Array.isArray(record.servers)
    ? record.servers.map((server) => text(asRecord(server).url)).filter(Boolean)
    : [];
  if (servers.length) {
    lines.push("## API server", "");
    for (const server of servers) lines.push(`- ${server}`);
    lines.push("");
  }

  lines.push("## Endpoints", "");
  const methods = ["get", "post", "put", "patch", "delete", "options", "head"];
  let endpointCount = 0;

  for (const routePath of Object.keys(paths).sort()) {
    const pathItem = asRecord(paths[routePath]);
    for (const method of methods) {
      if (!(method in pathItem)) continue;
      const operation = asRecord(pathItem[method]);
      endpointCount += 1;
      lines.push(`### ${method.toUpperCase()} ${routePath}`, "");

      const summary = text(operation.summary);
      const description = text(operation.description);
      if (summary) lines.push(`**Summary:** ${summary}`, "");
      if (description) lines.push(description, "");

      const parameters = Array.isArray(operation.parameters)
        ? operation.parameters.map(asRecord)
        : [];
      if (parameters.length) {
        lines.push("**Parameters**", "", "| In | Name | Required | Type | Description |", "| --- | --- | --- | --- | --- |");
        for (const parameter of parameters) {
          const schema = asRecord(parameter.schema);
          lines.push(
            `| ${cell(parameter.in)} | ${cell(parameter.name)} | ${parameter.required === true ? "Yes" : "No"} | ${cell(schema.type) || "Not specified"} | ${cell(parameter.description) || "—"} |`,
          );
        }
        lines.push("");
      }

      const requestBody = asRecord(operation.requestBody);
      const requestContent = asRecord(requestBody.content);
      if (Object.keys(requestContent).length) {
        lines.push(`**Request body:** ${requestBody.required === true ? "required" : "optional"}`, "");
        for (const [mediaType, mediaValue] of Object.entries(requestContent)) {
          const media = asRecord(mediaValue);
          lines.push(`Content type: \`${mediaType}\``, "");
          const schema = asRecord(media.schema);
          if (Object.keys(schema).length) {
            lines.push("Schema:", "", "```json", JSON.stringify(schema, null, 2), "```", "");
          }
          const examples = asRecord(media.examples);
          for (const [name, exampleValue] of Object.entries(examples)) {
            const example = asRecord(exampleValue);
            lines.push(`Example${text(example.summary) ? ` — ${text(example.summary)}` : ` (${name})`}:`, "", "```json", JSON.stringify(example.value ?? {}, null, 2), "```", "");
          }
        }
      }

      const responses = asRecord(operation.responses);
      lines.push("**Responses**", "");
      if (!Object.keys(responses).length) {
        lines.push("No response details documented.", "");
      }
      for (const [status, responseValue] of Object.entries(responses)) {
        const response = asRecord(responseValue);
        lines.push(`#### ${status} — ${text(response.description) || "Response"}`, "");
        const content = asRecord(response.content);
        for (const [mediaType, mediaValue] of Object.entries(content)) {
          const media = asRecord(mediaValue);
          lines.push(`Content type: \`${mediaType}\``, "");
          const schema = asRecord(media.schema);
          if (Object.keys(schema).length) {
            lines.push("Schema:", "", "```json", JSON.stringify(schema, null, 2), "```", "");
          }
          const examples = asRecord(media.examples);
          for (const [name, exampleValue] of Object.entries(examples)) {
            const example = asRecord(exampleValue);
            lines.push(`Example${text(example.summary) ? ` — ${text(example.summary)}` : ` (${name})`}:`, "", "```json", JSON.stringify(example.value ?? {}, null, 2), "```", "");
          }
        }
      }
    }
  }

  if (!endpointCount) lines.push("No endpoints are documented.", "");
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
