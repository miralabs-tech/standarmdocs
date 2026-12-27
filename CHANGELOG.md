# Changelog

All notable changes to `@standarx/mdocs` are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.7.0]

- `icon` in `mdocs.config.ts` names the browser-tab icon; it is copied into the output and linked from every page, the redirect at the top of a site with several languages included.

## [0.6.0]

- Every built site has a search, `--chrome=static` included: a native dialog opened by a button in the sidebar and the top bar or by Ctrl+K. The index and the engine are fetched on the first open. `Labels` gains `search`, `searchField`, `searchResults`, `searchLoading`, `searchError`, `searchNone`, `searchOne` and `searchMany`, and `minisearch` is now a dependency.
- The build no longer calls `wireSearch` of an interactive package nor links its `search.css`. The package keeps its navigation drawer and its questions.
- `ChromeProps` gains `searchIndex`, the URL of a page's index. A page rendered through the API without it has no search.

## [0.5.2]

- On a screen narrower than 64rem the sidebar folds behind a menu button in a sticky top bar. It is a native popover and needs no script; `Labels` gains `menu`. An interactive package that mounts its own trigger in the bar still replaces the button.
- Under 40rem each row of a props table stacks: name, then type, then notes. The column headings are not shown there.
- A long inline code span in prose wraps instead of overflowing the page.
- On a narrow screen an anchor no longer lands under the top bar.
- On a site with several locales the sidebar scrolls to the current page and unfolds its category again: it took the current language of the switcher for the current page.

## [0.5.1]

- Published from GitHub Actions through npm's trusted publisher, without a token. The package itself is unchanged from 0.5.0.

## [0.5.0]

- Breaking: the axes are written as `data-sui-theme`, `data-sui-density` and `data-sui-glass`, the names standarui and its themes read, instead of `data-mira-theme`, `data-mira-density` and `data-mira-glass`. The page's theme switch now reaches the demos of a standarui site. A stylesheet that selects the old names has to be updated; `data-motion` is unchanged.
- `mdocs.library`, in the manifest of the UI or theme package that dresses a site, takes a list of sheets in cascade order as well as a single one. A declared sheet that does not resolve now fails the build and is named, where the whole package used to be taken for missing.
- A sheet skipped because another one of the same name is already linked is reported when the two differ.

## [0.4.2]

- A relative `.md` link written in a root that is a junction or a symlink reaches the pages of the roots beside the declared path. It is resolved from the real file first, as before, then from the path the root was given as. The pages, their `index.md` copies and `llms-full.txt` all follow.

## [0.4.1]

- The language switcher is drawn like the axis switch: the current language no longer takes the accent fill of the current page.

## [0.4.0]

- Categories follow the locale: `labels` and `blurbs` on a `categories` entry map a locale to its label and blurb, and `label` and `blurb` stay the fallback. The sidebar, the home, the placement and `llms.txt` of each locale use them.
- The generated Markdown follows the page's locale: the `## See also` heading and the props table headings (`Name`, `Type`, `Notes`) come from the locale's dictionary. `PageMarkdownContext` gains `labels` and `apiTableMarkdown` takes the labels as a second argument; both default to English.
- The static-chrome banner of `--chrome=live` is in the locale's language (new `Labels` entries `propsName` and `staticChrome`), and `chromeState` takes the labels as a third argument.
- Locales: `locales: ["en", "fr"]` in the config builds one site per language from `contentDir/<locale>/`, served under `/<locale>/`. The root redirects to the first locale, `<html lang>` follows the page, a language switcher links the same page in the other locales (the locale's home when it has no such page) and each translated page carries `hreflang` alternates. `llms.txt`, `llms-full.txt` and, when the interactive package resolves, `search-index.<locale>.json` are written per locale; the top-level files are the first locale's. `mdocs dev` reads `locales` too and refuses `--root` together with it.
- `labels` in the config overrides the chrome's strings per locale; the package ships the English and French dictionaries (`LABELS`, `labelsFor`).
- New exports: `searchIndexFile`, `redirectPage`, `labelsFor`, `LABELS`, `assertLocales`, `localeRoute`, `localeName`, `LabelsContext`; `ShellOptions` gains `lang` and `alternates`, `ChromeProps` gains `languages`, `PageProps` and `RenderPageOptions` gain `labels`.

## [0.3.0]

- Pages are ordered inside a category by front matter `sidebar.order`.
- Breaking: the default matrix is one render per demo (`[{}]`). A site that relied on the four MiraLabs variants declares `matrix: MIRALABS_MATRIX` (exported from `@standarx/mdocs`).
- The axis switcher shows Theme, and Density only when the site's matrix sets it.

## [0.2.0]

- `@standarx/mdocs/build`: the programmatic API behind `mdocs build`, for scripts and tests that build a site in-process: `loadConfig(cwd)`, `build(config, options)` (the same options as the CLI, plus `asks: "island"`, which only `mdocs dev` sets from the command line) and `prepareGeneratedRoot(dir)` for a site with no config of its own.

## [0.1.0]

- One package, `@standarx/mdocs`, replaces `@standardoc/kit` and `@standardoc/cli`: the engine, the `mdocs` binary and the `mdocs.config.ts` helper (`@standarx/mdocs/config`) ship together from `dist`, with types.
- A base path for builds served under a subfolder: `base` in the config or `--base=<path>` on `mdocs build`, and every emitted URL starts with it.
- Chrome is automatic by default: `--chrome=auto` wires the interactive behaviours when `@standardoc/ui` resolves and stays static, without a banner, when it does not.
- React and React DOM are optional peer dependencies: the site provides them.

Earlier history was published as the `@standardoc/kit` and `@standardoc/cli` alphas.
