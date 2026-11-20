import { parseJsonLossless, isLosslessInteger } from "../../contracts/lossless-json";
import { executionInput } from "../../contracts/generated/experiment-validators.js";

import type { ExecutionDocument } from "../../contracts/execution-authoring";
export type Document = ExecutionDocument;
export type SourceMode = "default" | "kernel_strategy" | "tilelang_source" | "execution_partition";
export interface Issue {
  path: string;
  message: string;
}
export function cloneDocument<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
export function parseExecution(text: string): Document {
  const value = parseJsonLossless(text);
  // lossless-json allows identical duplicate values. Authoring selectors must
  // reject every duplicate, including identical strategy objects.
  const stack: { object: boolean; keys: Set<string>; expectsKey: boolean }[] = [];
  const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}[\]:,]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g) || [];
  for (const token of tokens) {
    const parent = stack.at(-1);
    if (token === "{" || token === "[")
      stack.push({ object: token === "{", keys: new Set(), expectsKey: token === "{" });
    else if (token === "}" || token === "]") stack.pop();
    else if (token === "," && parent?.object) parent.expectsKey = true;
    else if (token === ":") {
      if (parent) parent.expectsKey = false;
    } else if (token.startsWith('"') && parent?.object && parent.expectsKey) {
      const key = JSON.parse(token) as string;
      if (parent.keys.has(key)) throw new SyntaxError("JSON contains a duplicate key: " + key);
      parent.keys.add(key);
      parent.expectsKey = false;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("配置根必须为对象");
  return value as Document;
}
export function patchExecution(document: Document, path: string, value: unknown): Document {
  const result = cloneDocument(document);
  const keys = path
    .split("/")
    .slice(1)
    .map((k) => k.replaceAll("~1", "/").replaceAll("~0", "~"));
  let cursor = result;
  for (const key of keys.slice(0, -1)) cursor = cursor[key];
  cursor[keys.at(-1)!] = value;
  return result;
}
export const escapePointer = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
export function validateExecution(document: Document): Issue[] {
  const issues: Issue[] = [];
  if (!executionInput(document)) {
    for (const e of (
      executionInput as unknown as {
        errors?: { instancePath: string; params?: { missingProperty?: string }; message?: string }[];
      }
    ).errors || [])
      issues.push({
        path: `/execution_input${e.instancePath}${e.params?.missingProperty ? "/" + e.params.missingProperty : ""}`,
        message: e.message || "结构不合法",
      });
    return issues.slice(0, 30);
  }
  return issues;
}
export function exactDisplay(value: unknown): string {
  if (value === undefined || value === null || value === "") return "missing";
  if (isLosslessInteger(value)) return String(value);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
