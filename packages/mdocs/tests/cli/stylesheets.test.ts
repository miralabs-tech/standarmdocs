/**
 * Which sheets a build links: the config's own, in order, when no theme package
 * resolves, and the library's before them and the theme's after when one does.
 *
 * Spawned under Bun, because `Bun.build` exists only there. The build runs from a
 * made-up root in a scratch folder, with the cwd on that folder, where nothing
 * else resolves but the theme package a test puts there.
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
const [scratch, out, ...stylesheets] = process.argv.slice(2);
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
    stylesheets,
  },
  { chrome: "static", mode: "production" },
);
`;

const KIT_SHEET = "@standarx/mdocs/styles/docs.css";

let scratch = "";

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), "mdocs-stylesheets-"));
  mkdirSync(join(scratch, "notes"));
  writeFileSync(join(scratch, "notes", "index.md"), "# Home\n\nText.\n");
  writeFileSync(join(scratch, "build.ts"), SCRIPT);
});

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("a build where no theme package resolves", () => {
  it("links the config's sheets and says nothing", () => {
    const out = join(scratch, "bare");
    const result = spawnSync("bun", [join(scratch, "build.ts"), scratch, out, KIT_SHEET], {
      cwd: scratch,
      encoding: "utf8",
    });
    if (result.status !== 0) throw new Error(`the build failed:\n${result.stderr}`);
    const html = readFileSync(join(out, "index.html"), "utf8");
    const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((match) => match[1] ?? "");
    expect(sheets).toEqual(["/assets/docs.css"]);
    expect(result.stderr).not.toContain("not resolved");
  }, 120_000);
});

describe("a build where a theme package declares its library", () => {
  let themed = "";

  function run(name: string, library: unknown, ...sheets: string[]) {
    writeFileSync(
      join(themed, "node_modules", "@standardoc", "theme", "package.json"),
      JSON.stringify({
        name: "@standardoc/theme",
        exports: { "./theme.css": "./theme.css" },
        mdocs: { library },
      }),
    );
    const out = join(themed, name);
    const result = spawnSync("bun", [join(themed, "build.ts"), themed, out, KIT_SHEET, ...sheets], {
      cwd: themed,
      encoding: "utf8",
    });
    const links = (): string[] =>
      [...readFileSync(join(out, "index.html"), "utf8").matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(
        (match) => match[1] ?? "",
      );
    return { out, status: result.status, stderr: result.stderr, links };
  }

  beforeAll(() => {
    themed = mkdtempSync(join(tmpdir(), "mdocs-themed-"));
    const theme = join(themed, "node_modules", "@standardoc", "theme");
    mkdirSync(join(theme, "lib"), { recursive: true });
    mkdirSync(join(themed, "notes"));
    mkdirSync(join(themed, "own"));
    writeFileSync(join(themed, "notes", "index.md"), "# Home\n\nText.\n");
    writeFileSync(join(themed, "build.ts"), SCRIPT);
    writeFileSync(join(theme, "theme.css"), ":root { --docs-fg: red; }\n");
    writeFileSync(join(theme, "lib", "base.css"), ":root { --lib: 1; }\n");
    writeFileSync(join(theme, "lib", "button.css"), "button { color: red; }\n");
    writeFileSync(join(themed, "own", "button.css"), "button { color: blue; }\n");
  });

  afterAll(() => {
    rmSync(themed, { recursive: true, force: true });
  });

  it("links a list in its order, before the config's sheets, and the theme after them", () => {
    const built = run("list", ["./lib/base.css", "./lib/button.css"]);
    expect(built.status, built.stderr).toBe(0);
    expect(built.links()).toEqual(["/assets/base.css", "/assets/button.css", "/assets/docs.css", "/assets/theme.css"]);
    expect(readFileSync(join(built.out, "assets", "button.css"), "utf8")).toContain("color: red");
    expect(built.stderr).not.toContain("stylesheet");
  }, 120_000);

  it("still takes a single specifier", () => {
    const built = run("single", "./lib/base.css");
    expect(built.status, built.stderr).toBe(0);
    expect(built.links()).toEqual(["/assets/base.css", "/assets/docs.css", "/assets/theme.css"]);
  }, 120_000);

  it("names a sheet it skips for its name when the two differ, and is silent when they are the same", () => {
    const own = join(themed, "own", "button.css");
    const same = join(themed, "node_modules", "@standardoc", "theme", "lib", "base.css");
    const built = run("clash", ["./lib/base.css", "./lib/button.css"], own, same);
    expect(built.status, built.stderr).toBe(0);
    expect(built.links()).toEqual(["/assets/base.css", "/assets/button.css", "/assets/docs.css", "/assets/theme.css"]);
    const warnings = built.stderr.split("\n").filter((line) => line.includes("stylesheet skipped"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(own);
  }, 120_000);

  it("fails on a declared sheet that does not resolve, and names it", () => {
    const built = run("missing", ["./lib/base.css", "./lib/buton.css"]);
    expect(built.status).not.toBe(0);
    expect(built.stderr).toContain("./lib/buton.css");
  }, 120_000);
});
