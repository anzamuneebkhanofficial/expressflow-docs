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
    const converted = expressPath.replace(/:?[*](\w*)/g, (_match, name: string) => `{${name || "wildcard"}}`);
    return {
      openApiPaths: [converted],
      unresolved: false,
      notes: ["Express wildcard paths may contain slashes."],
    };
  }

  if (/\(\?:/.test(expressPath) || /\(\.\*\)/.test(expressPath)) {
    return { openApiPaths: [], unresolved: true, notes: ["Regular expression paths require an override or a literal path."] };
  }

  const optionalMatches = [...expressPath.matchAll(/\/:([A-Za-z0-9_]+)\?/g)];
  if (optionalMatches.length === 1) {
    const fullMatch = optionalMatches[0]![0]!;
    const name = optionalMatches[0]![1]!;
    const without = expressPath.replace(fullMatch, "") || "/";
    const withParam = expressPath.replace(fullMatch, `/{${name}}`);
    return {
      openApiPaths: [without, withParam],
      unresolved: false,
      notes: [],
    };
  }

  if (expressPath.includes("{/") && expressMajor === 5) {
    const groups = [...expressPath.matchAll(/\{\/:([A-Za-z0-9_]+)\}/g)];
    if (groups.length > 0) {
      let paths = [expressPath];
      for (const group of groups) {
        const token = group[0]!;
        const name = group[1]!;
        paths = paths.flatMap((candidate) => [
          candidate.replace(token, ""),
          candidate.replace(token, `/{${name}}`),
        ]);
      }
      const unique = [...new Set(paths.map((item) => item.replace(/\/+/g, "/").replace(/\/$/, "") || "/"))];
      return {
        openApiPaths: unique,
        unresolved: false,
        notes: [],
      };
    }
    return { openApiPaths: [], unresolved: true, notes: ["Unsupported Express 5 optional segment pattern."] };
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
