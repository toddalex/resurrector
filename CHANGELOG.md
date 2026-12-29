# Changelog

All notable changes to Resurrector (Redirector) will be documented in this file.

## [2.0.1] - 2026-12-26

### Changed
- **Description** — The extension and README now describe Resurrector as inspired by Einar Egilsson's original Redirector, replacing "the reincarnation of the original Redirector"

### Added
- **LICENSE file** — The MIT license is now included in the repository

### Fixed
- **Regex validation now matches Chrome** — Regex rules are checked with Chrome's own RE2 engine instead of JavaScript's. Valid RE2 like `(?i)`, `(?s)` and named groups `(?P<name>...)` is no longer rejected, and patterns Chrome can't use (such as backreferences `\1`, or patterns too large for Chrome) are caught when you save instead of failing later
- **Named groups redirect** — Chrome accepts `(?P<name>...)` and `(?<name>...)` but never redirects with them, so Resurrector now hands Chrome plain numbered groups instead. Your rule keeps the pattern you typed, and `\1` still refers to the same group
- **Redirect alerts** — Alerts now also recognize rules that use `(?P<name>...)` groups or a leading `(?i)`/`(?s)` flag
- **No more extra alerts** — A redirect shows one alert even when Chrome preloads the page first, and a search Chrome prefetched while you typed no longer shows up as an alert on the next page

## [2.0.0] - 2026-12-24

### Changed
- **New name** — Listed on the Chrome Web Store as **Resurrector: URL Redirector**; everywhere else it is simply **Resurrector**
- **New logo** — The R now has a blocky square-ring halo and is recolored in the new brand slate (`#1f2937`, the same color as the primary buttons). The toolbar icon sits on a light circular backdrop so it stays readable on dark browser themes
- **Rules are edited in place** — see below; the top form is now just for adding rules

### Added
- **Collapsible rules** — Each rule has a caret that collapses it to a single line showing the checkbox, rule name, Wildcard/Regex pill, and Edit/Delete buttons. Collapsed rules can still be toggled, edited, deleted, and dragged. Which rules are collapsed is remembered per device
- **Label colors** — Tag any rule with a brand-style color (dusty blue, sage, oat, terracotta, dusty rose, warm taupe) from an icon-only tag button that slides a palette open beside it; the whole tile takes the color and its text and outlines adjust so contents stay readable. The palette closes after 10 seconds of inactivity. Labels are saved with the rule and included in import/export
- **Smoother motion** — Collapsing and expanding rules now slides smoothly, with Edit/Delete resizing and gliding into place
- **Edit in place** — Edit now opens right inside the rule's tile instead of scrolling up to the Add Rule form. Edit turns into **Save changes** (with **Cancel**), validation errors show inside the tile, Enter saves and Escape cancels, and you can edit several rules at once. The top form is now just for adding rules. Editing a collapsed rule slides it open
- **Compact, minimizable Add Rule panel** — The Add Rule form is about half its old height: From and To each get a full-width row, and Name, Regex and Add rule share the last row. Click the header to minimize it to a slim dark bar; the state is remembered
- **Settings** — A gear between the master toggle and the close button switches to a Settings view (Back or Escape returns to your rules):
  - **Open in a tab** — open Resurrector as a full browser tab instead of the toolbar popup
  - **Show redirect alerts** — when one of your rules redirects a page or request, a small notice (rule name plus a green check) appears in the top-right corner of the page for 5 seconds, then fades. Several redirects stack in one list, and the rest move up as each one fades. Off by default
  - A link to leave a review on the Chrome Web Store, plus links to the developer and Cats Lock
- **New permissions** — `webRequest` (to notice when a rule redirects; it only observes) and `scripting` (to show the alert in the page). Neither adds a new install warning, since Resurrector already has access to all sites

### Fixed
- **Word boundaries (`\b`, `\B`) are allowed in regex rules** — They were wrongly rejected as unsupported, but Chrome's RE2 engine supports them. Lookaheads and lookbehinds still aren't supported
- **Rule tiles no longer shift when expanded** — The drag handle, caret, checkbox and name stay exactly where they are when a rule expands or collapses

## [1.3.0] - 2026-11-21

### Added
- **Tabs** — Organize rules into tabs shown above the rule list (All, plus your own). Create with **+**, rename by double-clicking or from the **⋯** menu, and delete (rules move back to All). Drag a rule onto a tab to move it; new rules go into the tab you are viewing. Tabs sync across devices and the last-viewed tab is remembered per device
- **Per-tab on/off switch** — Turn every rule in a tab on or off at once without changing each rule's own setting
- **Tabs in import/export** — Exports include each rule's tab name (older versions ignore it); importing recreates or reuses tabs by name, and Redirector imports land in an "Imported from Redirector" tab

### Fixed
- **Redirector import: capture groups** — Redirector `$1`–`$9` references are converted to Chrome's `\1`–`\9`. Wildcard rules whose redirect URL uses captures (e.g. `https://demo.url.com*` → `https://beta.demo.url.com$1`) are imported as anchored regex rules so the captured text is carried over instead of appearing as a literal `$1`
- **Redirector import: whole-URL replacement** — Imported regex rules are wrapped to match the full URL, matching Redirector's behavior of replacing the entire URL rather than only the matched portion
- **Redirector import: resource types** — Each rule's `appliesTo` list is now kept (`imageset` maps to `image`; `history` is dropped because Chrome has no equivalent)

## [1.2.1] - 2026-04-20

### Added
- **Drag-and-drop rule reordering** — Rules can now be rearranged by dragging the grip handle on each rule; new order persists across sessions and syncs across devices

## [1.2.0] - 2026-04-16

### Added
- **Cross-device sync** — Redirect rules now sync across Chrome instances via `chrome.storage.sync`, so rules follow your Google account to any device
- **Automatic migration** — Existing rules from v1.1.x are automatically migrated to sync storage on upgrade
- **Live sync refresh** — The popup auto-refreshes when rules arrive from another device
- **Quota handling** — Clear error message when sync storage limit is exceeded (~40 rules)

### Changed
- **Storage:** Rules and rule IDs now use `chrome.storage.sync`; master toggle remains in `chrome.storage.local` as a per-device preference

## [1.1.1] - 2026-02-15

### Fixed
- **Critical: One bad rule no longer breaks all rules** — `rebuildDnrFromStorage` now validates each rule individually and falls back to per-rule registration if a batch update fails
- **Rule validation on save** — Rules are validated in the background service worker before being stored, preventing invalid rules from entering storage
- **From URL validation** — The "From URL" field is now validated (protocol/wildcard required for wildcard rules, regex syntax check for regex rules)
- **RE2 compatibility checks** — Detects unsupported regex features (lookaheads, lookbehinds, word boundaries) and shows a clear error before saving, with guidance to use the Golang flavor on regex101.com for compatible testing
- **Badge sync without rebuild** — Opening the popup now syncs the badge icon via a lightweight `SYNC_ICON` message instead of triggering a full DNR rebuild

### Changed
- **Header icon** — Replaced wordmark with the Resurrector master icon in the popup header

### Removed
- Removed `console.log` / `console.error` statements from production code
- Removed unnecessary `web_accessible_resources` block (icons don't need to be exposed to websites)

## [1.1.0] - 2026-02-15

### Added
- **Auto-prefix URLs** — Entering `google.com` automatically converts to `https://www.google.com`
- **URL validation** — Invalid redirect URLs are caught before saving with clear error messages
- **Error alerts** — Failed save/toggle operations now show alert dialogs instead of failing silently
- Chrome Web Store installation link in README
- Updated extension description with tagline

### Fixed
- **Toggle/icon sync** — Master toggle state now properly syncs with badge icon on popup load

### Changed
- Updated README with Chrome Web Store as recommended installation method
- Updated wordmark image

## [1.0.0] - 2026-02-08

### Added
- Initial release
- Custom redirect rules (From URL → To URL)
- Wildcard support using `*` for pattern matching
- Regex support with capture groups (RE2 syntax)
- Import/Export rules as JSON
- Compatible with original Redirector extension exports
- Master toggle to enable/disable all redirects
- Per-rule toggle to enable/disable individual rules
- Built for Chrome Manifest V3
- Uses `declarativeNetRequest` API

---

[Chrome Web Store](https://chromewebstore.google.com/detail/bkkbepmjgikohkenjolecnjfmhdfpgba) | [GitHub](https://github.com/toddalex/resurrector)
