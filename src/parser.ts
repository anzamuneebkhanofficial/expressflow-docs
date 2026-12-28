import { parse } from "@babel/parser";
import type { ParseResult } from "@babel/parser";
import type { File } from "@babel/types";
import { readFile } from "node:fs/promises";

export interface ParsedSource {
  file: string;
  ast: ParseResult<File> | null;
  error: { line: number; column: number; message: string } | null;
}

export async function parseSource(file: string, relativePath: string): Promise<ParsedSource> {
  const source = await readFile(file, "utf8");
  const isTypeScript = /\.(?:ts|mts|cts)$/.test(file);
  try {
    return {
      file: relativePath,
      ast: parse(source, {
        sourceType: "unambiguous",
        plugins: isTypeScript ? ["typescript", "decorators-legacy"] : ["decorators-legacy"],
      }),
      error: null,
    };
  } catch (error) {
    const position = error as { loc?: { line: number; column: number }; message?: string };
    return {
      file: relativePath,
      ast: null,
      error: {
        line: position.loc?.line ?? 1,
        column: (position.loc?.column ?? 0) + 1,
        message: position.message ?? "Unable to parse source",
      },
    };
  }
}
