import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import SwaggerParser from "@apidevtools/swagger-parser";
import { openapi } from "../lib/openapi.ts";

test("OpenAPI 3.1 ima ispravne šeme i reference", async () => {
  await SwaggerParser.validate(JSON.parse(JSON.stringify(openapi)));
});

test("svaka implementirana poslovna API operacija ima dokumentaciju", () => {
  const implemented = new Set<string>();
  function visit(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) {
        // The UI and its static assets are documentation transport, not business APIs.
        if (file !== "app/api/docs") visit(file);
      } else if (entry.name === "route.ts") {
        const path = `/${relative("app/api", directory).replace(/\[(\w+)\]/g, "{$1}")}`;
        for (const match of readFileSync(file, "utf8").matchAll(/export (?:const|async function|function) (GET|POST|PATCH|DELETE|PUT)\b/g)) {
          const paths = path === "/auth/{action}"
            ? ["/auth/login", "/auth/register", "/auth/logout"]
            : [path];
          for (const name of paths) implemented.add(`${match[1].toLowerCase()} ${name}`);
        }
      }
    }
  }
  visit("app/api");
  const documented = new Set<string>();
  const ids = new Set<string>();
  for (const [path, methods] of Object.entries(openapi.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      documented.add(`${method} ${path}`);
      assert(!ids.has(operation.operationId), `Ponovljen operationId: ${operation.operationId}`);
      ids.add(operation.operationId);
      for (const match of path.matchAll(/\{(\w+)\}/g)) {
        const parameters = "parameters" in operation ? operation.parameters : [];
        assert(parameters?.some((p) => p.in === "path" && p.name === match[1] && p.required));
      }
      if (["post", "patch", "delete"].includes(method)) {
        assert("requestBody" in operation, `Nedostaje JSON telo: ${method} ${path}`);
      }
    }
  }
  assert.deepEqual([...documented].sort(), [...implemented].sort());
});
