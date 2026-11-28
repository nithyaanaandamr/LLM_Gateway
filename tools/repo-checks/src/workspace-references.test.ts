// Rule: the workspace deps in package.json (dependencies, devDependencies, peerDependencies)
// must equal the `references` in tsconfig.build.json, both ways. Packages without one are skipped.
import { describe, expect, test } from "vitest";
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

  test("a devDependency needs a reference like any other", () => {
    // The caller merges dev/peer/prod into workspaceDeps; same rule for all three.
    expect(checkWorkspaceReferences([db, auth(["@gw/db"], [])])).toHaveLength(1);
  });

  test("reports a reference that is not a workspace package", () => {
    const [msg] = checkWorkspaceReferences([auth([], ["../nope/tsconfig.build.json"])]);
    expect(msg).toContain("is not a workspace package");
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

describe("repo workspace", () => {
  const packages = readWorkspacePackages(REPO_ROOT);

  test("finds the workspace packages", () => {
    expect(packages.length).toBeGreaterThan(0);
  });

  // The title lists packages with no tsconfig.build.json, so a new one shows up in the output.
  test(`dependencies match references (skipped, no tsconfig.build.json: ${findSkipped(packages).join(", ")})`, () => {
    expect(checkWorkspaceReferences(packages)).toEqual([]);
  });
});
