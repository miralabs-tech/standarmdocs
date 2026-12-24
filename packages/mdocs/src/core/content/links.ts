import { posix } from "node:path";

export type LinkResolution =
  | { readonly kind: "route"; readonly route: string; readonly fragment: string }
  | { readonly kind: "unknown"; readonly resolved: string };

const MARKDOWN_LINK = /^([^#?]*\.md)(#.*)?$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Where a relative link to a `.md` file lands, or null when the link is not one.
 *
 * `routes` maps each scanned file, relative to the content root, to its route, so
 * the file-to-route mapping stays the scan's own. Absolute URLs, root-relative paths,
 * pure fragments and anything not ending in `.md` are not this function's business.
 * With several paths for the same file, they are tried in order and an unknown
 * target is reported from the first.
 */
export function resolveLink(
  from: string | readonly string[],
  href: string,
  routes: ReadonlyMap<string, string>,
): LinkResolution | null {
  if (href.startsWith("#") || href.startsWith("/") || SCHEME.test(href)) return null;
  const match = MARKDOWN_LINK.exec(href);
  if (match === null) return null;
  const target = match[1] ?? "";
  const fragment = match[2] ?? "";
  let decoded = target;
  try {
    decoded = decodeURI(target);
  } catch {
    decoded = target;
  }
  const candidates = (typeof from === "string" ? [from] : from).map((file) =>
    posix.normalize(posix.join(posix.dirname(file), decoded)),
  );
  const resolved = candidates.find((candidate) => routes.has(candidate)) ?? candidates[0] ?? decoded;
  const route = routes.get(resolved);
  return route === undefined
    ? { kind: "unknown", resolved }
    : { kind: "route", route, fragment };
}
