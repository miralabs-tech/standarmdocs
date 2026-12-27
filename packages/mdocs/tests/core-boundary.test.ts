import { describe, expect, it } from "vitest";
import { forbiddenImports } from "../scripts/check-core-boundary";

describe("core boundary", () => {
  it("flags React and @miralabs-ui imports", () => {
    const source = [
      'import { useState } from "react";',
      'import { hydrateRoot } from "react-dom/client";',
      'import { Drawer } from "@miralabs-ui/react";',
      "export { tokens } from '@miralabs-ui/styles/tokens';",
    ].join("\n");
    expect(forbiddenImports(source)).toEqual([
      "react",
      "react-dom",
      "@miralabs-ui/react",
      "@miralabs-ui/styles",
    ]);
  });

  it("lets other packages through", () => {
    const source = [
      'import MarkdownIt from "markdown-it";',
      'import { nav } from "@standarx/nav";',
      'import { reactive } from "./reactive";',
    ].join("\n");
    expect(forbiddenImports(source)).toEqual([]);
  });

  it("flags relative imports from core into react, cli and client", () => {
    const source = [
      'import { placeEntries } from "../react/chrome";',
      'import type { SiteConfig } from "../../cli/config";',
      "export { wireTabs } from '../client/tabs';",
      'export * from "../react";',
      'import { wireToc } from "../../client/toc";',
    ].join("\n");
    expect(forbiddenImports(source)).toEqual(["../react", "../../cli", "../client", "../react", "../../client"]);
  });

  it("flags the root entry and the package's own name in core", () => {
    const source = [
      'import { placeEntries } from "../index";',
      'import { parsePage } from "../../index.js";',
      'import { shell } from "../index.ts";',
      'import { labelsFor } from "../index.mts";',
      'import { scanContent } from "..";',
      'import { searchIndex } from "../..";',
      'import { hydrateIslands } from "@standarx/mdocs/react/hydrate";',
      "export * from '@standarx/mdocs';",
    ].join("\n");
    expect(forbiddenImports(source)).toEqual([
      "../index",
      "../../index.js",
      "../index.ts",
      "../index.mts",
      "..",
      "../..",
      "@standarx/mdocs",
      "@standarx/mdocs",
    ]);
  });

  it("lets core import its own files, and names that only look the same", () => {
    const source = [
      'import { withBase } from "../base";',
      'import { parseAsk } from "./ask-block";',
      'import { reactive } from "../reactive";',
      'import { hints } from "../client-hints/index";',
      'import { fold } from "./react/fold";',
      'import { a } from "ab/react/a";',
      'import { indexer } from "../indexer";',
      'import { indexJs } from "../index-js";',
      'import data from "../index.json";',
      'import { theme } from "@standarx/mdocs-theme";',
    ].join("\n");
    expect(forbiddenImports(source)).toEqual([]);
  });

  it("lets src/react use React and rejects @miralabs-ui", () => {
    const source = [
      'import { useState } from "react";',
      'import { flushSync } from "react-dom";',
      'import { DialogRoot } from "@miralabs-ui/react/dialog";',
      "export { tokens } from '@miralabs-ui/styles/tokens';",
    ].join("\n");
    expect(forbiddenImports(source, "react")).toEqual(["@miralabs-ui/react", "@miralabs-ui/styles"]);
    expect(forbiddenImports('import { useState } from "react";', "react")).toEqual([]);
  });
});
