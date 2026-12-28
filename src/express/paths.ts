export interface PathConversion {
  openApiPaths: string[];
  unresolved: boolean;
  notes: string[];
}

export function convertExpressPath(expressPath: string, expressMajor: 4 | 5 | "unknown"): PathConversion {
  if (!expressPath.startsWith("/")) {
    return { openApiPaths: [], unresolved: true, notes: ["The route path is not absolute."] };
  }

  if (expressPath.includes("*") && expressMajor === 5) {
    const converted = expressPath.replace(/:?[*](\w*)/, (_match, name: string) => `{${name || "wildcard"}}`);
    return {
      openApiPaths: [converted.replace(/\/\{([^}]*)\}/g, "/{$1}")],
      unresolved: false,
      notes: ["Express wildcard paths may contain slashes."],
    };
  }

  if (/\(\?:/.test(expressPath) || /\(\.\*\)/.test(expressPath)) {
    return { openApiPaths: [], unresolved: true, notes: ["Regular expression paths require an override or a literal path."] };
  }

  const optionalSuffix = /\/:([A-Za-z0-9_]+)\?$/.exec(expressPath);
  if (optionalSuffix) {
    const name = optionalSuffix[1]!;
    const base = expressPath.replace(/\/:[A-Za-z0-9_]+\?$/, "");
    return {
      openApiPaths: [base, expressPath.replace(`:${name}?`, `{${name}}`)],
      unresolved: false,
      notes: [],
    };
  }

  if (expressPath.includes("{/") && expressMajor === 5) {
    const base = expressPath.replace(/\{\/:[^}]+\}/g, "").replace(/\/$/, "");
    const parameter = expressPath.match(/:([A-Za-z0-9_]+)\}/)?.[1];
    return {
      openApiPaths: parameter
        ? [base || "/", `${base}/{${parameter}}`]
        : [],
      unresolved: !parameter,
      notes: [],
    };
  }

  let converted = expressPath;
  let unresolved = false;
  const notes: string[] = [];

  converted = converted.replace(/:([A-Za-z0-9_]+)(\(\{[^}]*\}\)|\([^)]*\))?\+?/g, (_match, name: string, rule?: string) => {
    if (rule) {
      if (rule.includes("\\d")) notes.push("Simple number pattern added to parameter schema.");
    }
    return `{${name}}`;
  });

  converted = converted.replace(/\/\*$/, "/{wildcard}");

  if (expressPath.includes("*") && !converted.includes("{wildcard}") && expressMajor === 4) {
    unresolved = true;
    notes.push("This wildcard path could not be converted exactly.");
  }

  if (converted === expressPath && expressPath.includes("*")) unresolved = true;
  return { openApiPaths: converted ? [converted] : [], unresolved, notes };
}

export function joinPaths(prefix: string, routePath: string): string {
  const left = prefix === "/" ? "" : prefix.replace(/\/+$/, "");
  const right = routePath === "/" ? "" : routePath.replace(/^\/+/, "");
  return `/${left}/${right}`.replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}
