import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { WorkspacePackage } from "./workspace-references.ts";

/** Globs under `packages:` in pnpm-workspace.yaml (only simple `- "dir/*"` lines). */
export function parseWorkspaceGlobs(yaml: string): string[] {
  const globs: string[] = [];
  let inPackages = false;
  for (const line of yaml.split("\n")) {
    if (/^packages:\s*$/.test(line)) inPackages = true;
    else if (inPackages && /^\S/.test(line)) break;
    else if (inPackages) {
      const item = /^\s+-\s+["']?([^"'#\s]+)["']?/.exec(line);
      if (item?.[1] !== undefined) globs.push(item[1]);
    }
  }
  return globs;
}

/** Remove `//` and `/* *\/` comments and trailing commas, leaving strings alone. */
export function stripJsonComments(text: string): string {
  const token = /"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
  const noComments = text.replace(token, (m) => (m.startsWith('"') ? m : ""));
  return noComments.replace(/"(?:[^"\\]|\\.)*"|,(\s*[\]}])/g, (m, close?: string) =>
    close === undefined ? m : close,
  );
}

function expandGlob(root: string, glob: string): string[] {
  if (!glob.endsWith("/*") || glob.slice(0, -2).includes("*")) {
    throw new Error(`pnpm-workspace.yaml: unsupported glob "${glob}" (only "dir/*")`);
  }
  const base = glob.slice(0, -2);
  return readdirSync(join(root, base), { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(root, base, e.name, "package.json")))
    .map((e) => `${base}/${e.name}`)
    .sort();
}

interface PackageJson {
  name: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function readPackage(root: string, dir: string): WorkspacePackage {
  const json = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as PackageJson;
  const specs = { ...json.peerDependencies, ...json.devDependencies, ...json.dependencies };
  const buildFile = join(root, dir, "tsconfig.build.json");
  let buildReferences: string[] | undefined;
  if (existsSync(buildFile)) {
    const cfg = JSON.parse(stripJsonComments(readFileSync(buildFile, "utf8"))) as {
      references?: { path: string }[];
    };
    buildReferences = (cfg.references ?? []).map((r) => r.path);
  }
  return {
    dir,
    name: json.name,
    workspaceDeps: Object.keys(specs).filter((d) => specs[d]?.startsWith("workspace:")),
    buildReferences,
  };
}

/** Every package matched by pnpm-workspace.yaml. */
export function readWorkspacePackages(root: string): WorkspacePackage[] {
  const yaml = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8");
  return parseWorkspaceGlobs(yaml)
    .flatMap((glob) => expandGlob(root, glob))
    .map((dir) => readPackage(root, dir));
}
