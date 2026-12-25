import "../src/styles/docs.css";

import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { ApiRow, ApiTables, PageModel, Segment } from "../src/core/model";
import { SIDEBAR_BOOT_BODY, SIDEBAR_CLOSED_KEY, SIDEBAR_SCROLL_KEY } from "../src/core/sidebar";
import type { ChromeProps } from "../src/react/chrome";
import { Page } from "../src/react/page";

const CATEGORIES = Array.from({ length: 8 }, (_, index) => ({
  slug: `c${index}`,
  label: `Category ${index}`,
}));

const CHROME: ChromeProps = {
  categories: CATEGORIES,
  entries: CATEGORIES.flatMap((category) =>
    Array.from({ length: 8 }, (_, index) => ({
      route: `/${category.slug}/p${index}`,
      title: `Page ${index}`,
      group: category.slug,
      description: undefined,
    })),
  ),
  current: "/c7/p7",
  degraded: null,
  siteName: "Docs",
};

const LONG_NAME = "onSelectedValueChangeRequestedByTheUser1";
const LONG_TYPE = "'alpha'|'bravo'|'charlie'|'delta'|'echo'|'foxtrot'|'golf'|'hotel'|'india'|'juliett'";

function row(name: string, group: string | null): ApiRow {
  return { name, type: LONG_TYPE, notes: "A note about it.", source: "thing.types.ts:1", group };
}

const API: ApiTables = {
  thing: [
    { name: "ThingProps", extends: undefined, definition: undefined, rows: [row(LONG_NAME, "openness")] },
    { name: "ThingValue", extends: undefined, definition: LONG_TYPE, rows: [] },
  ],
};

const hosts: HTMLElement[] = [];
const roots: Root[] = [];

async function mount(
  width: number,
  height: number,
  segments: readonly Segment[] = [{ kind: "html", html: "<p>Text.</p>" }],
): Promise<HTMLElement> {
  await page.viewport(width, height);
  const model: PageModel = {
    route: "/c7/p7",
    title: "Thing",
    description: undefined,
    group: undefined,
    segments,
    toc: [],
    related: [],
  };
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    createElement(Page, { model, chrome: CHROME, demos: {}, api: API }),
  );
  document.body.append(host);
  hosts.push(host);
  return host;
}

function find(host: HTMLElement, selector: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`nothing matches ${selector}`);
  return found;
}

const display = (element: Element): string => getComputedStyle(element).display;

afterEach(async () => {
  for (const root of roots.splice(0)) root.unmount();
  for (const host of hosts.splice(0)) host.remove();
  sessionStorage.removeItem(SIDEBAR_SCROLL_KEY);
  localStorage.removeItem(SIDEBAR_CLOSED_KEY);
  window.scrollTo(0, 0);
  await page.viewport(414, 896);
});

describe("the chrome on a phone", () => {
  it("shows the bar and puts the article first", async () => {
    const host = await mount(360, 780);
    expect(display(find(host, ".mira-docs__bar"))).toBe("flex");
    expect(find(host, ".mira-docs__sidebar").getClientRects()).toHaveLength(0);
    expect(find(host, "h1").getBoundingClientRect().top).toBeLessThan(200);
  });

  it("opens and closes the menu from its button, and closes it on Escape", async () => {
    const host = await mount(360, 780);
    const sidebar = find(host, ".mira-docs__sidebar");
    const button = find(host, ".mira-docs__menu");

    await userEvent.click(button);
    expect(sidebar.matches(":popover-open")).toBe(true);
    expect(display(sidebar)).toBe("block");
    expect(sidebar.getBoundingClientRect().top).toBeCloseTo(
      find(host, ".mira-docs__bar").getBoundingClientRect().bottom,
      0,
    );

    await userEvent.click(button);
    expect(sidebar.matches(":popover-open")).toBe(false);

    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(sidebar.matches(":popover-open")).toBe(false);
  });

  it("leaves the column as it was at a wide width", async () => {
    const host = await mount(1280, 800);
    const sidebar = find(host, ".mira-docs__sidebar");
    const box = sidebar.getBoundingClientRect();
    expect(display(find(host, ".mira-docs__bar"))).toBe("none");
    expect(display(sidebar)).toBe("block");
    expect(box.width).toBe(280);
    expect(box.left).toBe(0);
    expect(getComputedStyle(sidebar).borderTopWidth).toBe("0px");
    expect(find(host, ".mira-docs__main").getBoundingClientRect().left).toBeGreaterThanOrEqual(box.right);
  });

  it("places the menu when it opens, and closes it on a restored page or a wider screen", async () => {
    const host = await mount(360, 780);
    const sidebar = find(host, ".mira-docs__sidebar");
    const button = find(host, ".mira-docs__menu");
    new Function("s", SIDEBAR_BOOT_BODY)(sidebar);

    await userEvent.click(button);
    const current = find(sidebar, '[aria-current="page"]');
    await expect
      .poll(() => {
        const box = sidebar.getBoundingClientRect();
        const rect = current.getBoundingClientRect();
        return rect.top >= box.top && rect.bottom <= box.bottom;
      })
      .toBe(true);
    expect(sidebar.scrollTop).toBeGreaterThan(0);

    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(sidebar.matches(":popover-open")).toBe(false);

    await userEvent.click(button);
    expect(sidebar.matches(":popover-open")).toBe(true);
    await page.viewport(1280, 800);
    await expect.poll(() => sidebar.matches(":popover-open")).toBe(false);
  });

  it("gives way to a trigger a package mounts in the bar", async () => {
    const host = await mount(360, 780);
    const root = createRoot(find(host, "[data-mira-bar-menu]"));
    roots.push(root);
    flushSync(() => root.render(createElement("button", { type: "button" }, "Drawer")));
    const buttons = find(host, ".mira-docs__bar").querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe("Drawer");
  });

  it("stacks a props table's rows without widening the page", async () => {
    const host = await mount(360, 780, [{ kind: "props", name: "thing" }]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);

    const name = find(host, 'th[scope="row"]');
    const [type, notes] = [...(name.parentElement as HTMLElement).querySelectorAll("td")];
    if (type === undefined || notes === undefined) throw new Error("no cells");
    const boxes = [name, type, notes].map((cell) => cell.getBoundingClientRect());
    expect(boxes[1]?.top).toBeGreaterThan(boxes[0]?.top as number);
    expect(boxes[2]?.top).toBeGreaterThan(boxes[1]?.top as number);
    expect(boxes[1]?.left).toBe(boxes[0]?.left);
    expect(boxes[2]?.left).toBe(boxes[0]?.left);
    expect(display(find(host, "thead"))).toBe("none");

    const band = find(host, 'th[scope="rowgroup"]');
    const under = [band, band.parentElement as HTMLElement].reduce(
      (sum, node) => sum + parseFloat(getComputedStyle(node).borderBottomWidth),
      0,
    );
    expect(under).toBe(1);

    await page.viewport(700, 780);
    expect(display(name.parentElement as HTMLElement)).toBe("table-row");
    expect(display(find(host, "thead"))).not.toBe("none");
  });

  it("wraps a long inline code instead of widening the page", async () => {
    const url = `https://example.com/${"a".repeat(100)}`;
    await mount(360, 780, [{ kind: "html", html: `<p>See <code>${url}</code>.</p>` }]);
    expect(url).toHaveLength(120);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});
