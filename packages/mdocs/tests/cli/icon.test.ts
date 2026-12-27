/**
 * What a build does with an icon it cannot find, and with none at all.
 *
 * Spawned under Bun from a scratch folder, like `stylesheets.test.ts`.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const buildModule = pathToFileURL(fileURLToPath(new URL("../../src/cli/build.ts", import.meta.url))).href;
const devConfigModule = pathToFileURL(
  fileURLToPath(new URL("../../src/cli/dev-config.ts", import.meta.url)),
).href;

const SCRIPT = `
import { join } from "node:path";
const [scratch, out, icon] = process.argv.slice(2);
const { build } = await import(${JSON.stringify(buildModule)});
const { prepareGeneratedRoot } = await import(${JSON.stringify(devConfigModule)});
const work = join(scratch, "work");
prepareGeneratedRoot(work);
await build(
  {
    root: work,
    contentDir: join(scratch, "notes"),
    demosDir: join(work, "demos"),
    apiDir: join(work, "api"),
    outDir: out,
    siteName: "notes",
    categories: [],
    ...(icon === undefined ? {} : { icon }),
  },
  { chrome: "static", mode: "production" },
);
`;

let scratch = "";

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "mdocs-icon-"));
  mkdirSync(join(scratch, "notes"));
  writeFileSync(join(scratch, "notes", "index.md"), "# Home\n\nText.\n");
  writeFileSync(join(scratch, "build.ts"), SCRIPT);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function run(name: string, ...icon: string[]) {
  const out = join(scratch, name);
  const result = spawnSync("bun", [join(scratch, "build.ts"), scratch, out, ...icon], {
    cwd: scratch,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`the build failed:\n${result.stderr}`);
  return { html: readFileSync(join(out, "index.html"), "utf8"), stderr: result.stderr };
}

describe("a build whose icon cannot be linked", () => {
  it("names an icon that does not exist and links none", () => {
    const built = run("missing", "./missing.svg");
    expect(built.stderr).toContain("icon not resolved, skipped: ./missing.svg");
    expect(built.html).not.toContain('rel="icon"');
  }, 120_000);

  it("says nothing and links none when the config has no icon", () => {
    const built = run("none");
    expect(built.stderr).not.toContain("icon");
    expect(built.html).not.toContain('rel="icon"');
  }, 120_000);
});
