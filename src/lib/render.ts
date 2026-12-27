import fs from "node:fs";
import path from "node:path";
import { config } from "../config/index.js";

const cache = new Map<string, string>();

function readTemplateFile(name: string): string {
  const filePath = path.join(config.templatesDir, name);
  const cached = cache.get(filePath);
  if (cached && process.env.NODE_ENV === "production") return cached;
  const tpl = fs.readFileSync(filePath, "utf-8");
  cache.set(filePath, tpl);
  return tpl;
}

export function renderTemplate(name: string, vars: Record<string, string> = {}): string {
  let tpl = readTemplateFile(name);

  // Includes: {{> partial.html}}
  tpl = tpl.replace(/\{\{>\s*([\w.-]+)\s*\}\}/g, (_m, partialName: string) => {
    return readTemplateFile(partialName);
  });

  // Variables: {{key}}
  return tpl.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : "";
  });
}

