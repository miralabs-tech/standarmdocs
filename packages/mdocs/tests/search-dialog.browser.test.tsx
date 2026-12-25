import "../src/styles/docs.css";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { wireSearch, type WireSearchOptions } from "../src/client/search";
import { wireTabs } from "../src/client/tabs";
import { BASE_ATTRIBUTE } from "../src/core/base";
import { parsePage } from "../src/core/content/markdown";
import { TABS_BOOT_BODY, TABS_STORAGE_KEY } from "../src/core/content/tabs";
import { LABELS, type Labels } from "../src/core/labels";
import { SEARCH_READY, type SearchIndex } from "../src/core/search";
import type { ChromeProps } from "../src/react/chrome";
import { Page } from "../src/react/page";

const CHROME: ChromeProps = {
  categories: [{ slug: "overlays", label: "Overlays" }],
  entries: [
    { route: "/components/overlays/dialog", title: "Dialog", group: "overlays", description: undefined },
  ],
  current: "/components/overlays/dialog",
  degraded: null,
  siteName: "Docs",
  searchIndex: "/search-index.json",
};

const INDEX: SearchIndex = {
  version: 1,
  documents: [
    {
      id: "/components/overlays/dialog",
      route: "/components/overlays/dialog",
      title: "Dialog",
      text: "A portalled surface, modal by default, that traps focus.",
    },
    {
      id: "/components/overlays/dialog#keyboard",
      route: "/components/overlays/dialog",
      anchor: "keyboard",
      title: "Dialog",
      section: "Keyboard",
      text: "Escape dismisses the top-most surface, only when closeOnEscape allows it.",
    },
    {
      id: "/components/overlays/popover",
      route: "/components/overlays/popover",
      title: "Popover",
      text: "An anchored panel for café-style content.",
    },
  ],
};

const NARROW = { width: 500, height: 800 };
const WIDE = { width: 1200, height: 800 };

const hosts: HTMLElement[] = [];
const disposers: (() => void)[] = [];

interface Setup {
  readonly chrome?: ChromeProps;
  readonly labels?: Labels;
  readonly markdown?: string;
  readonly tabs?: readonly string[];
}

function render({ chrome = CHROME, labels, markdown = "# Dialog\n", tabs }: Setup = {}): HTMLElement {
  const model = parsePage(markdown, {
    route: "/components/overlays/dialog",
    ...(tabs === undefined ? {} : { tabs }),
  });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    createElement(Page, { model, chrome, demos: {}, api: {}, ...(labels === undefined ? {} : { labels }) }),
  );
  document.body.append(host);
  hosts.push(host);
  return host;
}

function stubIndex(index: SearchIndex = INDEX): ReturnType<typeof vi.fn<(url: string) => Promise<Response>>> {
  const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => Response.json(index));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function wire(options: WireSearchOptions = {}): void {
  const dispose = wireSearch(document, options);
  if (dispose === null) throw new Error("the search did not wire");
  disposers.push(dispose);
}

async function mount(
  options: WireSearchOptions = {},
  setup: Setup = {},
  viewport = WIDE,
): Promise<HTMLElement> {
  await page.viewport(viewport.width, viewport.height);
  const host = render(setup);
  wire(options);
  return host;
}

function find<T extends Element>(selector: string, within: ParentNode = document): T {
  const found = within.querySelector<T>(selector);
  if (found === null) throw new Error(`nothing matches ${selector}`);
  return found;
}

const trigger = (): HTMLButtonElement => find(".mira-docs__sidebar .mira-docs__search-trigger");
const dialog = (): HTMLDialogElement => find("dialog.mira-search");
const input = (): HTMLInputElement => find('input[role="combobox"]');
const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const status = (): string => dialog().querySelector('[role="status"]')?.textContent ?? "";

async function opened(): Promise<void> {
  await vi.waitFor(() => expect(dialog().open).toBe(true));
  await vi.waitFor(() => expect(document.activeElement).toBe(input()));
}

async function open(): Promise<void> {
  await userEvent.click(trigger());
  await opened();
  await vi.waitFor(() => expect(status()).toBe(""));
}

beforeAll(() => {
  wireTabs(document);
});

afterEach(async () => {
  for (const dispose of disposers.splice(0)) dispose();
  for (const host of hosts.splice(0)) host.remove();
  document.documentElement.removeAttribute(BASE_ATTRIBUTE);
  localStorage.removeItem(TABS_STORAGE_KEY);
  location.hash = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await page.viewport(NARROW.width, NARROW.height);
});

describe("the trigger", () => {
  it("raises the flag and shows in the sidebar as a named button with its shortcut", async () => {
    await mount();

    expect(document.documentElement.hasAttribute(SEARCH_READY)).toBe(true);
    const button = trigger();
    expect(button.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(getComputedStyle(button).visibility).toBe("visible");
    expect(button.textContent).toMatch(/^Search/);
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-keyshortcuts")).toBe("Control+K Meta+K");
    expect(button.querySelector("kbd")?.textContent).toMatch(/K$/);
  });

  it("stays unseen until the script wires it", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    render();

    const style = getComputedStyle(trigger());
    expect(style.visibility === "hidden" || style.display === "none").toBe(true);
  });

  it("is absent, with the dialog, from a page without an index", async () => {
    await page.viewport(WIDE.width, WIDE.height);
    const { searchIndex: _, ...chrome } = CHROME;
    const host = render({ chrome });

    expect(host.querySelector("dialog")).toBeNull();
    expect(host.querySelector(".mira-docs__search-trigger")).toBeNull();
    expect(wireSearch(document)).toBeNull();
    expect(document.documentElement.hasAttribute(SEARCH_READY)).toBe(false);
  });

  it("is in the bar below 64rem and opens a dialog that fits the viewport", async () => {
    stubIndex();
    const host = await mount({}, {}, NARROW);

    const barTrigger = find<HTMLElement>(".mira-docs__bar-search .mira-docs__search-trigger", host);
    expect(barTrigger.getBoundingClientRect().width).toBeGreaterThan(0);
    await userEvent.click(barTrigger);
    await opened();

    const box = dialog().getBoundingClientRect();
    expect(box.width).toBeGreaterThan(0);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(NARROW.width);
  });
});

describe("the dialog", () => {
  it("opens when the trigger is pressed", async () => {
    stubIndex();
    await mount();
    expect(dialog().open).toBe(false);

    await open();

    expect(dialog().getAttribute("aria-label")).toBe("Search");
  });

  it("opens on Ctrl+K with the input focused, and fetches the index once, on the first open", async () => {
    const fetchMock = stubIndex();
    await mount();
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.keyboard("{Control>}k{/Control}");
    await opened();
    await vi.waitFor(() => expect(status()).toBe(""));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/search-index.json");

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(dialog().open).toBe(false));
    await userEvent.keyboard("{Control>}k{/Control}");
    await opened();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves Ctrl+K alone when an earlier listener has answered it", async () => {
    const fetchMock = stubIndex();
    const taken = vi.fn((event: KeyboardEvent) => event.preventDefault());
    document.addEventListener("keydown", taken);
    try {
      await mount();
      await userEvent.keyboard("{Control>}k{/Control}");
      expect(taken).toHaveBeenCalled();
      expect(dialog().open).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", taken);
    }
  });

  it("is a combobox over a listbox, and says how many results there are", async () => {
    stubIndex();
    await mount();
    await open();

    await userEvent.keyboard("surface");
    await vi.waitFor(() => expect(options()).toHaveLength(2));
    const field = input();
    const list = find<HTMLElement>('[role="listbox"]');
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(field.getAttribute("aria-autocomplete")).toBe("list");
    expect(field.getAttribute("aria-controls")).toBe(list.id);
    expect(field.getAttribute("aria-activedescendant")).toBe(options()[0]?.id);
    expect(options().map((option) => option.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(status()).toBe("2 results.");
  });

  it("shows each hit's title, its section and the matched word marked in a snippet", async () => {
    stubIndex();
    await mount();
    await open();

    await userEvent.keyboard("dismiss");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    const option = options()[0] as HTMLElement;
    expect(option.querySelector(".mira-search__result-title")?.textContent).toBe("Dialog");
    expect(option.querySelector(".mira-search__result-section")?.textContent).toContain("Keyboard");
    expect(option.querySelector(".mira-search__result-snippet")?.textContent).toContain("Escape dismisses");
    expect(option.querySelector("mark")?.textContent).toBe("dismisses");
  });

  it("ignores accents and case, in the query and in the text", async () => {
    stubIndex();
    await mount();
    await open();

    await userEvent.keyboard("CAFE");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    expect(options()[0]?.textContent).toContain("Popover");
  });

  it("finds a word held by markup, and shows the markup as text", async () => {
    stubIndex({
      version: 1,
      documents: [{ id: "/a", route: "/a", title: "A", text: "Wrap it in <DialogRoot> or <b>bold</b> tags." }],
    });
    await mount();
    await open();

    await userEvent.keyboard("dialogroot");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    const snippet = find<HTMLElement>(".mira-search__result-snippet");
    expect(snippet.querySelector("mark")?.textContent).toBe("DialogRoot");
    expect(snippet.textContent).toContain("<DialogRoot> or <b>bold</b>");
    expect(snippet.querySelector("b")).toBeNull();
  });

  it("puts the page the query names before the rest, and leaves any other query alone", async () => {
    stubIndex({
      version: 1,
      documents: [
        { id: "/b", route: "/b", title: "Alert Dialog", text: "Dialog dialog dialog." },
        { id: "/a#props", route: "/a", anchor: "props", title: "Dialog", section: "Props", text: "Dialog dialog, focus." },
        { id: "/a", route: "/a", title: "Dialog", text: "A long opening about props, surfaces, layers and where the focus goes next." },
        { id: "/a#focus", route: "/a", anchor: "focus", title: "Dialog", section: "Focus", text: "It is trapped." },
      ],
    });
    await mount();
    await open();
    const first = (): string => options()[0]?.textContent ?? "";

    await userEvent.keyboard("dialog");
    await vi.waitFor(() => expect(options()).toHaveLength(4));
    expect(first()).toContain("A long opening");
    expect(options()[1]?.textContent).toContain("Alert Dialog");

    await userEvent.fill(input(), "dialog props");
    await vi.waitFor(() => expect(first()).toContain("› Props"));

    await userEvent.fill(input(), "focus");
    await vi.waitFor(() => expect(first()).toContain("› Focus"));
  });

  it("says so when nothing matches", async () => {
    stubIndex();
    await mount();
    await open();

    await userEvent.keyboard("zzzzzz");
    await vi.waitFor(() => expect(status()).toBe("No results."));
    expect(options()).toHaveLength(0);
    expect(input().getAttribute("aria-expanded")).toBe("false");
  });

  it("follows the active hit on Enter with its route and anchor, then closes", async () => {
    stubIndex();
    const navigate = vi.fn();
    await mount({ navigate });
    await open();

    await userEvent.keyboard("dismiss");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    await userEvent.keyboard("{Enter}");

    expect(navigate).toHaveBeenCalledExactlyOnceWith("/components/overlays/dialog#keyboard");
    expect(dialog().open).toBe(false);
  });

  it("moves the active hit with the arrow keys, wrapping at both ends", async () => {
    stubIndex();
    const navigate = vi.fn();
    await mount({ navigate });
    await open();

    await userEvent.keyboard("surface");
    await vi.waitFor(() => expect(options()).toHaveLength(2));
    const selected = (): number =>
      options().findIndex((option) => option.getAttribute("aria-selected") === "true");

    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toBe(1);
    expect(input().getAttribute("aria-activedescendant")).toBe(options()[1]?.id);
    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toBe(0);
    await userEvent.keyboard("{ArrowUp}");
    expect(selected()).toBe(1);

    const expected = options()[1]?.textContent?.includes("Keyboard")
      ? "/components/overlays/dialog#keyboard"
      : "/components/overlays/dialog";
    await userEvent.keyboard("{Enter}");
    expect(navigate).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it("follows a hit that is clicked", async () => {
    stubIndex();
    const navigate = vi.fn();
    await mount({ navigate });
    await open();

    await userEvent.keyboard("anchored");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    await userEvent.click(options()[0] as HTMLElement);

    expect(navigate).toHaveBeenCalledExactlyOnceWith("/components/overlays/popover");
  });

  it("closes on Escape and gives the focus back to the trigger", async () => {
    stubIndex();
    await mount();
    const button = trigger();
    await open();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(dialog().open).toBe(false));
    expect(document.activeElement).toBe(button);
  });

  it("closes on a press on the backdrop, not on one dragged out of the field", async () => {
    stubIndex();
    await mount();
    await open();
    expect(document.elementFromPoint(5, 5)).toBe(dialog());

    input().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    dialog().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dialog().open).toBe(true);

    dialog().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    dialog().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dialog().open).toBe(false);
  });

  it("says it could not load the index, and tries again on the next open", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn<(url: string) => Promise<Response>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async () => Response.json(INDEX));
    vi.stubGlobal("fetch", fetchMock);
    await mount();

    await userEvent.click(trigger());
    await opened();
    await vi.waitFor(() => expect(status()).toBe("Could not load the search index."));

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(dialog().open).toBe(false));
    await userEvent.click(trigger());
    await opened();
    await userEvent.keyboard("surface");
    await vi.waitFor(() => expect(options()).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("speaks the page's language", async () => {
    stubIndex();
    await mount({}, { labels: LABELS.fr });
    await open();

    await userEvent.keyboard("surface");
    await vi.waitFor(() => expect(status()).toBe("2 résultats."));
  });
});

describe("where a hit goes", () => {
  it("is under the site's base", async () => {
    stubIndex();
    const navigate = vi.fn();
    document.documentElement.setAttribute(BASE_ATTRIBUTE, "/x/");
    await mount({ navigate });
    await open();

    await userEvent.keyboard("anchored");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    await userEvent.keyboard("{Enter}");

    expect(navigate).toHaveBeenCalledExactlyOnceWith("/x/components/overlays/popover");
  });

  it("is reached in place on the current page, showing the tab panel it names", async () => {
    const here = location.pathname.replace(/\/+$/, "") || "/";
    stubIndex({
      version: 1,
      documents: [
        { id: `${here}#parts`, route: here, anchor: "parts", title: "Dialog", section: "Parts", text: "The tree." },
      ],
    });
    const navigate = vi.fn();
    const host = await mount(
      { navigate },
      {
        markdown: "# Dialog\n\n## Keyboard\n\nKeys.\n\n## Parts\n\nThe tree.\n",
        tabs: ["Keyboard", "Parts"],
      },
    );
    const group = find<HTMLElement>("[data-mira-tabs]", host);
    new Function("g", TABS_BOOT_BODY)(group);
    const panel = find<HTMLElement>("#parts", group);
    expect(panel.hasAttribute("hidden")).toBe(true);
    await open();

    await userEvent.keyboard("tree");
    await vi.waitFor(() => expect(options()).toHaveLength(1));
    await userEvent.keyboard("{Enter}");

    expect(navigate).not.toHaveBeenCalled();
    expect(location.hash).toBe("#parts");
    expect(panel.hasAttribute("hidden")).toBe(false);
  });
});
