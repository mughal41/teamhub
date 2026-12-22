import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";

const ROOT = path.resolve(import.meta.dirname, "..");
const SPEC_PATH = path.join(ROOT, "backend/openapi/v1.yaml");
const OUT_PATH = path.join(ROOT, "src/api/generated.ts");

function refName(ref) {
  const prefix = "#/components/schemas/";
  if (!ref.startsWith(prefix)) {
    throw new Error(`Unsupported $ref: ${ref}`);
  }
  return ref.slice(prefix.length);
}

function schemaToTs(schema, indent = "  ") {
  if (!schema) return "unknown";
  if (schema.$ref) {
    return `components["schemas"]["${refName(schema.$ref)}"]`;
  }
  if (Array.isArray(schema.oneOf)) {
    return schema.oneOf.map((s) => schemaToTs(s, indent)).join(" | ");
  }
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
  }
  if (Array.isArray(schema.type)) {
    return schema.type
      .map((t) => (t === "null" ? "null" : schemaToTs({ ...schema, type: t }, indent)))
      .join(" | ");
  }
  switch (schema.type) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      const itemTs = schemaToTs(schema.items, indent);
      return `(${itemTs})[]`;
    }
    case "object": {
      const props = schema.properties ?? {};
      const required = new Set(schema.required ?? []);
      const entries = Object.entries(props);
      if (entries.length === 0) {
        if (schema.additionalProperties === true) {
          return "Record<string, unknown>";
        }
        if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
          return `Record<string, ${schemaToTs(schema.additionalProperties, indent)}>`;
        }
        return "Record<string, never>";
      }
      const nextIndent = `${indent}  `;
      const lines = entries.map(([key, propSchema]) => {
        const opt = required.has(key) ? "" : "?";
        return `${nextIndent}${JSON.stringify(key)}${opt}: ${schemaToTs(propSchema, nextIndent)};`;
      });
      return `{\n${lines.join("\n")}\n${indent}}`;
    }
    default:
      return "unknown";
  }
}

function generate(spec) {
  const schemas = spec.components?.schemas ?? {};
  const schemaLines = Object.entries(schemas)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, schema]) => `    ${name}: ${schemaToTs(schema, "    ")};`);

  const pathLines = Object.entries(spec.paths ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([routePath, methods]) => {
      const methodLines = Object.entries(methods).map(([method, op]) => {
        const reqSchema = op.requestBody?.content?.["application/json"]?.schema;
        const reqTs = reqSchema ? schemaToTs(reqSchema, "        ") : "never";

        const params = op.parameters ?? [];
        const pathParams = params.filter((p) => p.in === "path");
        const queryParams = params.filter((p) => p.in === "query");

        const pathParamTs =
          pathParams.length > 0
            ? `{ ${pathParams.map((p) => `${p.name}: string`).join("; ")} }`
            : "never";
        const queryParamTs =
          queryParams.length > 0
            ? `{ ${queryParams
                .map((p) => `${p.name}${p.required ? "" : "?"}: ${schemaToTs(p.schema)}`)
                .join("; ")} }`
            : "never";

        const respEntries = Object.entries(op.responses ?? {}).map(([status, resp]) => {
          const respSchema = resp.content?.["application/json"]?.schema;
          const respTs = respSchema ? schemaToTs(respSchema, "          ") : "void";
          return `          ${JSON.stringify(status)}: ${respTs};`;
        });

        return [
          `      ${method}: {`,
          `        pathParams: ${pathParamTs};`,
          `        queryParams: ${queryParamTs};`,
          `        requestBody: ${reqTs};`,
          `        responses: {\n${respEntries.join("\n")}\n        };`,
          `      };`,
        ].join("\n");
      });

      return `    ${JSON.stringify(routePath)}: {\n${methodLines.join("\n")}\n    };`;
    });

  return [
    "/**",
    " * Generated from backend/openapi/v1.yaml by scripts/openapi-gen.mjs.",
    " * Do not edit manually; run `npm run api:gen` after contract updates.",
    " */",
    "",
    "export interface components {",
    "  schemas: {",
    ...schemaLines,
    "  };",
    "}",
    "",
    "export interface paths {",
    ...pathLines,
    "}",
    "",
  ].join("\n");
}

const rawYaml = fs.readFileSync(SPEC_PATH, "utf8");
const parsed = parse(rawYaml);
const generated = generate(parsed);
const isCheck = process.argv.includes("--check");

if (isCheck) {
  if (!fs.existsSync(OUT_PATH)) {
    console.error(`Missing generated types file: ${OUT_PATH}. Run 'npm run api:gen'.`);
    process.exit(1);
  }
  const existing = fs.readFileSync(OUT_PATH, "utf8");
  if (existing !== generated) {
    console.error(
      "OpenAPI TypeScript drift detected between backend/openapi/v1.yaml and src/api/generated.ts. Run 'npm run api:gen'."
    );
    process.exit(1);
  }
  console.log("OpenAPI types are in sync with backend/openapi/v1.yaml.");
} else {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, generated, "utf8");
  console.log(`Generated ${path.relative(ROOT, OUT_PATH)}.`);
}
