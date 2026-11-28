// Rule: the workspace deps in package.json (dependencies, devDependencies, peerDependencies)
// must equal the `references` in tsconfig.build.json, both ways. Packages without one are skipped,
// and a dependency on a package without tsconfig.build.json is not required to be referenced.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { REPO_ROOT } from "./lint-text.ts";
import {
  parseWorkspaceGlobs,
  readWorkspacePackages,
  stripJsonComments,
} from "./workspace-files.ts";
import {
  checkWorkspaceReferences,
  findSkipped,
  type WorkspacePackage,
} from "./workspace-references.ts";

const pkg = (
  name: string,
  workspaceDeps: string[],
  buildReferences: string[] | undefined,
): WorkspacePackage => ({
  dir: `packages/${name}`,
  name: `@gw/${name}`,
  workspaceDeps,
  buildReferences,
});

const db = pkg("db", [], []);
const auth = (deps: string[], refs: string[] | undefined) => pkg("auth", deps, refs);

describe("checkWorkspaceReferences", () => {
  test("accepts matching dependencies and references", () => {
    expect(checkWorkspaceReferences([db, auth(["@gw/db"], ["../db/tsconfig.build.json"])])).toEqual(
      [],
    );
  });

  test("reports a dependency without a reference", () => {
    const [msg, ...rest] = checkWorkspaceReferences([db, auth(["@gw/db"], [])]);
    expect(rest).toEqual([]);
    expect(msg).toContain("@gw/auth: depends on @gw/db");
    expect(msg).toContain("packages/auth/tsconfig.build.json");
  });

  test("reports a reference without a dependency", () => {
    const [msg, ...rest] = checkWorkspaceReferences([db, auth([], ["../db/tsconfig.build.json"])]);
    expect(rest).toEqual([]);
    expect(msg).toContain("references @gw/db");
    expect(msg).toContain("packages/auth/package.json");
  });

  test("reports a reference that is not a workspace package", () => {
    const [msg] = checkWorkspaceReferences([auth([], ["../nope/tsconfig.build.json"])]);
    expect(msg).toContain("is not a workspace package");
  });

  test("does not require a reference to a package without tsconfig.build.json", () => {
    const tool = pkg("tool", [], undefined);
    expect(checkWorkspaceReferences([tool, auth(["@gw/tool"], [])])).toEqual([]);
  });

  test("still reports a dependency on an unknown package", () => {
    expect(checkWorkspaceReferences([auth(["@gw/ghost"], [])])).toHaveLength(1);
  });

  test("reports a reference that climbs above the repo root", () => {
    const [msg] = checkWorkspaceReferences([auth([], ["../../../x/tsconfig.build.json"])]);
    expect(msg).toContain("is not a workspace package");
  });

  test("reports a reference to another json file", () => {
    const [msg, ...rest] = checkWorkspaceReferences([
      db,
      auth(["@gw/db"], ["../db/tsconfig.json"]),
    ]);
    expect(msg).toContain('reference "../db/tsconfig.json" must point at tsconfig.build.json');
    expect(rest).toHaveLength(1); // the dependency is still unreferenced
  });

  test("skips a package without tsconfig.build.json", () => {
    const tool = pkg("tool", ["@gw/db"], undefined);
    expect(checkWorkspaceReferences([db, tool])).toEqual([]);
    expect(findSkipped([db, tool])).toEqual(["@gw/tool"]);
  });
});

describe("workspace file parsing", () => {
  test("reads the packages globs", () => {
    const yaml = 'packages:\n  - "apps/*"\n  - packages/*\n\nallowBuilds:\n  - "x/*"\n';
    expect(parseWorkspaceGlobs(yaml)).toEqual(["apps/*", "packages/*"]);
  });

  test("strips comments and trailing commas but not string contents", () => {
    const text = '{\n // c\n "a": "http://x", /* b */\n "l": [1,],\n}';
    expect(JSON.parse(stripJsonComments(text))).toEqual({ a: "http://x", l: [1] });
  });
});

describe("parseWorkspaceGlobs formats", () => {
  test("accepts a list at column 0, comments, quotes and skips negations", () => {
    const yaml = [
      "packages: # globs",
      "- apps/*  # apps",
      "- 'packages/*'",
      '- "!packages/skip"',
      "- tools/*",
      "other:",
      "- x/*",
    ].join("\n");
    expect(parseWorkspaceGlobs(yaml)).toEqual(["apps/*", "packages/*", "tools/*"]);
  });
});

describe("temp-directory workspace", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  function makeRepo(files: Record<string, unknown>): string {
    const root = mkdtempSync(join(tmpdir(), "gw-refs-"));
    dirs.push(root);
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      const text = typeof content === "string" ? content : JSON.stringify(content);
      writeFileSync(join(root, rel), text);
    }
    return root;
  }

  const lib = {
    "packages/lib/package.json": { name: "@gw/lib" },
    "packages/lib/tsconfig.build.json": {},
  };
  const yaml = { "pnpm-workspace.yaml": "packages:\n  - packages/*\n" };

  test("a missing glob base matches nothing", () => {
    const root = makeRepo({
      "pnpm-workspace.yaml": "packages:\n  - packages/*\n  - gone/*\n",
      ...lib,
    });
    expect(readWorkspacePackages(root).map((p) => p.name)).toEqual(["@gw/lib"]);
  });

  test("devDependencies and peerDependencies workspace specs need a reference", () => {
    const root = makeRepo({
      ...yaml,
      ...lib,
      "packages/other/package.json": { name: "@gw/other" },
      "packages/other/tsconfig.build.json": {},
      "packages/app/package.json": {
        name: "@gw/app",
        devDependencies: { "@gw/lib": "workspace:*" },
        peerDependencies: { "@gw/other": "workspace:^" },
      },
      "packages/app/tsconfig.build.json": { references: [] },
    });
    const packages = readWorkspacePackages(root);
    const app = packages.find((p) => p.name === "@gw/app");
    expect(app?.workspaceDeps.sort()).toEqual(["@gw/lib", "@gw/other"]);
    expect(checkWorkspaceReferences(packages)).toHaveLength(2);
  });

  test("a registry range in one field does not hide a workspace spec in another", () => {
    const root = makeRepo({
      ...yaml,
      ...lib,
      "packages/app/package.json": {
        name: "@gw/app",
        dependencies: { "@gw/lib": "^1.0.0" },
        peerDependencies: { "@gw/lib": "workspace:*" },
      },
      "packages/app/tsconfig.build.json": { references: [{ path: "../lib" }] },
    });
    const packages = readWorkspacePackages(root);
    expect(packages.find((p) => p.name === "@gw/app")?.workspaceDeps).toEqual(["@gw/lib"]);
    expect(checkWorkspaceReferences(packages)).toEqual([]);
  });
});

describe("repo workspace", () => {
  const packages = readWorkspacePackages(REPO_ROOT);

  test("finds the workspace packages", () => {
    expect(packages.length).toBeGreaterThan(0);
  });

  test("dependencies match references", () => {
    const skipped = findSkipped(packages);
    console.info(`skipped (no tsconfig.build.json): ${skipped.join(", ")}`);
    expect(
      checkWorkspaceReferences(packages),
      `skipped (no tsconfig.build.json): ${skipped.join(", ")}`,
    ).toEqual([]);
  });
});
