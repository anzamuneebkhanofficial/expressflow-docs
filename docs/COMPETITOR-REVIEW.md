# Phase 0 Competitor Review

## Decision

ExpressFlow Docs has a real planned gap: existing tools either execute or instrument the app, require framework changes or annotations, or lack a single static route-and-mount graph with honest evidence levels.

This is a gap statement, not a measured result. It must be replaced with fixture-by-fixture evidence before the Phase 0 exit gate can pass.

## Initial choices

| Area | Choice | Reason |
|---|---|---|
| Package name | `expressflow-docs` | Scoped fallback remains available if staged npm publishing rejects the name |
| Parser | `@babel/parser` | Supports JavaScript and TypeScript syntax without executing source |
| Resolver | `oxc-resolver` with `get-tsconfig` | Covers module and TypeScript resolution in the later phases |
| Renderer | Not selected | Scalar will be tested first in Phase 3; Swagger UI is the fallback |
| OpenAPI | 3.1.2 default | 3.2.0 remains optional until tooling tests pass |

## Exit test still required

Before building route discovery beyond this spike, run the same fixture against the relevant competitors and record:

- routes found;
- nested mount recall;
- false schemas;
- app execution or runtime hooks;
- offline output support;
- licence and package size.
