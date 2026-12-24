import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { axisAttributes, axisBootScript } from "../src/core/axes";

const here = dirname(fileURLToPath(import.meta.url));
const docsCss = join(here, "../src/styles/docs.css");

describe("the attributes the axes are written as", () => {
  it("names each axis as the component libraries read it", () => {
    expect(
      axisAttributes({ theme: "dark", density: "touch", motion: "reduced", glass: "off" }),
    ).toEqual({
      "data-sui-theme": "dark",
      "data-sui-density": "touch",
      "data-motion": "reduced",
      "data-sui-glass": "off",
    });
    expect(axisAttributes({})).toEqual({});
  });

  it("boots the reader's choice under the same names", () => {
    const script = axisBootScript();
    expect(script).toContain('"data-sui-theme"');
    expect(script).toContain('"data-sui-density"');
  });

  it("selects the same names in docs.css", () => {
    const sheet = readFileSync(docsCss, "utf8");
    expect(sheet).not.toMatch(/data-mira-(theme|density|glass)/);
    expect(sheet).toContain(':where([data-sui-theme="dark"])');
  });
});
