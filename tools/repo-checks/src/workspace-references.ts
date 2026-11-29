// Pure check: workspace deps in package.json must equal `references` in tsconfig.build.json.
// Why: `tsc -b` builds in `references` order (see PITFALLS.md: Workspace dependency needs a tsconfig reference).

export interface WorkspacePackage {
  /** Folder relative to the repo root, forward slashes (e.g. `packages/auth`). */
  dir: string;
  name: string;
  /** Names of dependencies / devDependencies / peerDependencies with a `workspace:` spec. */
  workspaceDeps: string[];
  /** `path` values from `tsconfig.build.json` `references`; undefined if the file is absent. */
  buildReferences: string[] | undefined;
}

const BUILD_CONFIG = "tsconfig.build.json";

/** Packages with no `tsconfig.build.json`: they are not checked. */
export function findSkipped(packages: WorkspacePackage[]): string[] {
  return packages.filter((p) => p.buildReferences === undefined).map((p) => p.name);
}

/** Resolve a `references` path to a package folder; undefined if it climbs above the repo root. */
function referenceDir(pkg: WorkspacePackage, refPath: string): string | undefined {
  const parts = pkg.dir.split("/");
  for (const part of refPath.split("/")) {
    if (part === "." || part === "") continue;
    if (part === "..") {
      if (parts.pop() === undefined) return undefined;
    } else parts.push(part);
  }
  const resolved = parts.join("/");
  return resolved.endsWith(`/${BUILD_CONFIG}`)
    ? resolved.slice(0, -BUILD_CONFIG.length - 1)
    : resolved;
}

/** Another `.json` file (e.g. `../db/tsconfig.json`); a bare folder path is fine. */
function pointsAtOtherJson(refPath: string): boolean {
  const last = refPath.split("/").pop() ?? "";
  return last.endsWith(".json") && last !== BUILD_CONFIG;
}

function checkPackage(
  pkg: WorkspacePackage,
  byDir: Map<string, WorkspacePackage>,
  byName: Map<string, WorkspacePackage>,
): string[] {
  if (pkg.buildReferences === undefined) return [];
  const file = `${pkg.dir}/${BUILD_CONFIG}`;
  const referenced = new Map<string, string>(); // package name -> path as written
  const problems: string[] = [];
  for (const path of pkg.buildReferences) {
    if (pointsAtOtherJson(path)) {
      problems.push(
        `${pkg.name}: reference "${path}" must point at ${BUILD_CONFIG}, not another file. Fix ${file}.`,
      );
      continue;
    }
    const dir = referenceDir(pkg, path);
    const target = dir === undefined ? undefined : byDir.get(dir);
    if (target === undefined)
      problems.push(`${pkg.name}: reference "${path}" is not a workspace package. Fix ${file}.`);
    else referenced.set(target.name, path);
  }
  for (const dep of pkg.workspaceDeps) {
    // A target without tsconfig.build.json cannot be referenced.
    if (byName.get(dep)?.buildReferences === undefined && byName.has(dep)) continue;
    if (!referenced.has(dep)) {
      problems.push(
        `${pkg.name}: depends on ${dep} but ${file} has no reference to it. Add it to "references", or remove the dependency from ${pkg.dir}/package.json.`,
      );
    }
  }
  for (const [name, path] of referenced) {
    if (!pkg.workspaceDeps.includes(name)) {
      problems.push(
        `${pkg.name}: ${file} references ${name} ("${path}") but package.json does not depend on it. Remove the reference, or add "${name}": "workspace:*" to ${pkg.dir}/package.json.`,
      );
    }
  }
  return problems;
}

/** One message per mismatch; empty when every checked package is consistent. */
export function checkWorkspaceReferences(packages: WorkspacePackage[]): string[] {
  const byDir = new Map(packages.map((p) => [p.dir, p]));
  const byName = new Map(packages.map((p) => [p.name, p]));
  return packages.flatMap((p) => checkPackage(p, byDir, byName));
}
