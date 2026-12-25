import type MiniSearch from "minisearch";
import { BASE_ATTRIBUTE, normalizeBase, stripBase, withBase } from "../core/base";
import {
  SEARCH_DIALOG,
  SEARCH_INDEX_VERSION,
  SEARCH_MOUNT,
  SEARCH_READY,
  type SearchDocument,
  type SearchIndex,
  searchHref,
} from "../core/search";

export interface WireSearchOptions {
  /** What following a hit on another page does. Absent, `location.assign`. */
  readonly navigate?: ((href: string) => void) | undefined;
}

const MAX_HITS = 10;
const EXCERPT_LENGTH = 72;
const EXCERPT_LEAD = 24;

/** What the index is cut into and what a hit marks. Symbols cut too, so `<DialogRoot>` is found by its name. */
const WORD = /[^\n\r\p{Z}\p{P}\p{S}]+/gu;

function fold(term: string): string {
  return term.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

function words(text: string): string[] {
  return text.match(WORD) ?? [];
}

interface Engine {
  readonly search: MiniSearch<SearchDocument>;
  readonly documents: ReadonlyMap<string, SearchDocument>;
}

interface Hit {
  readonly found: SearchDocument;
  readonly terms: ReadonlySet<string>;
}

async function fetchIndex(url: string): Promise<SearchIndex> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const index = (await response.json()) as SearchIndex;
  if (index.version !== SEARCH_INDEX_VERSION) {
    throw new Error(`${url}: version ${String(index.version)} is not ${SEARCH_INDEX_VERSION}`);
  }
  return index;
}

/** The index and the engine, both fetched on the first open: a reader who never searches pays for neither. */
async function loadEngine(url: string): Promise<Engine> {
  const [index, { default: Search }] = await Promise.all([fetchIndex(url), import("minisearch")]);
  const search = new Search<SearchDocument>({
    idField: "id",
    fields: ["title", "section", "text"],
    storeFields: [],
    tokenize: words,
    processTerm: fold,
    searchOptions: {
      boost: { title: 3, section: 2 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: "AND",
    },
  });
  search.addAll(index.documents);
  return { search, documents: new Map(index.documents.map((entry) => [entry.id, entry])) };
}

/** 2 for the page called what was typed, 1 for one whose title answers every word of it, 0 for the rest. */
function named({ anchor, title }: SearchDocument, typed: readonly string[]): number {
  if (anchor !== undefined) return 0;
  const own = words(title).map(fold);
  if (own.join(" ") === typed.join(" ")) return 2;
  return typed.every((word) => own.some((candidate) => candidate.startsWith(word))) ? 1 : 0;
}

/**
 * The engine's order, with the pages named by the query in front.
 *
 * Every section carries its page's title, so by score alone a page's props table
 * outranks the page itself for the page's own name.
 */
function find({ search, documents }: Engine, needle: string): readonly Hit[] {
  const typed = words(needle).map(fold);
  return search
    .search(needle)
    .flatMap((result) => {
      const found = documents.get(String(result.id));
      return found === undefined
        ? []
        : [{ found, terms: new Set(result.terms), rank: named(found, typed) }];
    })
    .toSorted((a, b) => b.rank - a.rank)
    .slice(0, MAX_HITS);
}

function excerpt(text: string, terms: ReadonlySet<string>): string {
  let from = 0;
  for (const word of text.matchAll(WORD)) {
    if (!terms.has(fold(word[0]))) continue;
    from = Math.max(0, word.index - EXCERPT_LEAD);
    break;
  }
  const end = Math.min(text.length, from + EXCERPT_LENGTH);
  return `${from > 0 ? "…" : ""}${text.slice(from, end).trim()}${end < text.length ? "…" : ""}`;
}

/** Text and `<mark>` nodes, never markup: the index holds decoded text, `<` included. */
function marked(document: Document, snippet: string, terms: ReadonlySet<string>): readonly (Node | string)[] {
  const nodes: (Node | string)[] = [];
  let last = 0;
  for (const word of snippet.matchAll(WORD)) {
    if (!terms.has(fold(word[0]))) continue;
    nodes.push(snippet.slice(last, word.index));
    const mark = document.createElement("mark");
    mark.textContent = word[0];
    nodes.push(mark);
    last = word.index + word[0].length;
  }
  nodes.push(snippet.slice(last));
  return nodes;
}

function optionFor(document: Document, { found, terms }: Hit, id: string): HTMLElement {
  const span = (name: string, ...content: readonly (Node | string)[]): HTMLElement => {
    const element = document.createElement("span");
    element.className = `mira-search__result-${name}`;
    element.append(...content);
    return element;
  };
  const option = document.createElement("li");
  option.id = id;
  option.className = "mira-search__result";
  option.setAttribute("role", "option");
  option.append(span("title", found.title));
  if (found.section !== undefined) option.append(span("section", ` › ${found.section}`));
  option.append(span("snippet", ...marked(document, excerpt(found.text, terms), terms)));
  return option;
}

/**
 * Lands on a section of the page already open.
 *
 * A hash scrolls nowhere when its target is hidden or when the location already
 * carries it, so a hidden tab panel has its tab pressed first and the scroll is
 * asked for as well.
 */
function reveal(document: Document, view: Window, anchor: string | undefined): void {
  if (anchor === undefined) {
    view.scrollTo({ top: 0 });
    return;
  }
  const target = document.getElementById(anchor);
  if (target?.hasAttribute("hidden")) {
    document.getElementById(target.getAttribute("aria-labelledby") ?? "")?.click();
  }
  view.location.hash = anchor;
  target?.scrollIntoView();
}

/**
 * Arms the search the page was rendered with: its triggers, Ctrl+K and its dialog.
 *
 * The markup is the chrome's and stays hidden until the flag raised here, so a
 * trigger is never visible before it can be pressed. Returns what undoes it, or
 * `null` on a page rendered without a search.
 */
export function wireSearch(
  document: Document,
  { navigate }: WireSearchOptions = {},
): (() => void) | null {
  const view = document.defaultView;
  const dialog = document.querySelector<HTMLDialogElement>(`dialog[${SEARCH_DIALOG}]`);
  const input = dialog?.querySelector("input");
  const status = dialog?.querySelector<HTMLElement>('[role="status"]');
  const list = dialog?.querySelector<HTMLElement>('[role="listbox"]');
  if (view === null || !dialog || !input || !status || !list) return null;

  const root = document.documentElement;
  const base = normalizeBase(root.getAttribute(BASE_ATTRIBUTE) ?? undefined);
  const url = dialog.getAttribute(SEARCH_DIALOG) ?? "";
  const listeners = new AbortController();
  const { signal } = listeners;

  let engine: Engine | null = null;
  let loading = false;
  let failed = false;
  let hits: readonly Hit[] = [];
  let active = 0;

  const message = (needle: string): string => {
    const texts = status.dataset;
    if (failed) return texts.error ?? "";
    if (engine === null) return texts.loading ?? "";
    if (needle === "") return "";
    if (hits.length === 0) return texts.none ?? "";
    if (hits.length === 1) return texts.one ?? "";
    return (texts.many ?? "").replace("{count}", String(hits.length));
  };

  const activate = (index: number): void => {
    active = index;
    for (const [position, option] of [...list.children].entries()) {
      option.setAttribute("aria-selected", String(position === active));
    }
    const current = list.children[active];
    if (current === undefined) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", current.id);
    current.scrollIntoView({ block: "nearest" });
  };

  const render = (): void => {
    const needle = input.value.trim();
    hits = engine === null || needle === "" ? [] : find(engine, needle);
    list.replaceChildren(...hits.map((hit, index) => optionFor(document, hit, `${list.id}-${index}`)));
    list.hidden = hits.length === 0;
    input.setAttribute("aria-expanded", String(hits.length > 0));
    status.textContent = message(needle);
    activate(0);
  };

  const load = async (): Promise<void> => {
    if (engine !== null || loading) return;
    loading = true;
    failed = false;
    render();
    try {
      engine = await loadEngine(url);
    } catch (error) {
      failed = true;
      console.error(error);
    }
    loading = false;
    render();
  };

  const open = (): void => {
    if (dialog.open) return;
    dialog.showModal();
    input.focus();
    input.select();
    void load();
  };

  const follow = (hit: Hit | undefined): void => {
    if (hit === undefined) return;
    const { found } = hit;
    const here = stripBase(base, view.location.pathname).replace(/\/+$/, "") || "/";
    dialog.close();
    if (found.route === here) reveal(document, view, found.anchor);
    else (navigate ?? ((href) => view.location.assign(href)))(withBase(base, searchHref(found)));
  };

  document.addEventListener(
    "keydown",
    (event) => {
      // A demo on the page may have a Ctrl+K of its own, and it has answered first.
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      open();
    },
    { signal },
  );

  const mac = /Mac|iPhone|iPad|iPod/.test(view.navigator.platform);
  for (const trigger of document.querySelectorAll<HTMLElement>(`[${SEARCH_MOUNT}] button`)) {
    const shortcut = trigger.querySelector("kbd");
    if (mac && shortcut !== null) shortcut.textContent = "⌘K";
    trigger.addEventListener("click", open, { signal });
  }

  input.addEventListener("input", render, { signal });
  input.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (hits.length === 0) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        activate((active + step + hits.length) % hits.length);
      } else if (event.key === "Enter") {
        event.preventDefault();
        follow(hits[active]);
      }
    },
    { signal },
  );

  const indexOf = (event: Event): number => {
    const option = event.target instanceof view.Element ? event.target.closest('[role="option"]') : null;
    return option === null ? -1 : [...list.children].indexOf(option);
  };
  list.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
  list.addEventListener(
    "mousemove",
    (event) => {
      const index = indexOf(event);
      if (index !== -1 && index !== active) activate(index);
    },
    { signal },
  );
  list.addEventListener("click", (event) => follow(hits[indexOf(event)]), { signal });

  // Both ends of the press are asked for: a selection dragged out of the field ends on the backdrop too.
  let outside = false;
  dialog.addEventListener(
    "pointerdown",
    (event) => {
      outside = event.target === dialog;
    },
    { signal },
  );
  dialog.addEventListener(
    "click",
    (event) => {
      if (outside && event.target === dialog) dialog.close();
    },
    { signal },
  );

  root.setAttribute(SEARCH_READY, "");
  return () => {
    listeners.abort();
    dialog.close();
    root.removeAttribute(SEARCH_READY);
  };
}
