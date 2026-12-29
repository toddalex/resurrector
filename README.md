# Resurrector

<p align="center">
  <img src="public/icons/resurrector_master_128.png" alt="Resurrector" width="128">
</p>

<p align="center">
  A lightweight Chrome extension for URL redirection.<br>
  Create custom redirect rules with wildcard and regex support.<br>
  Inspired by Einar Egilsson's original <a href="https://github.com/einaregilsson/Redirector">Redirector</a>, and imports its rules.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/bkkbepmjgikohkenjolecnjfmhdfpgba"><strong>Install from Chrome Web Store →</strong></a>
</p>

---

## Features

**Redirecting**
- **Custom Redirect Rules** — Create your own From → To URL redirects
- **Wildcard Support** — Use `*` as a wildcard in URL patterns
- **Regex Support** — Enable regex mode for advanced pattern matching with capture groups (RE2 syntax)
- **RE2 Validation** — Detects unsupported regex features (lookaheads, lookbehinds) before saving
- **URL Auto-Prefix** — Enter `google.com` and it auto-corrects to `https://www.google.com`
- **Master Toggle** and **Per-Rule Toggle** — Turn everything off with one click, or just one rule

**Organizing**
- **Tabs** — Group rules into your own tabs, with an on/off switch for each tab; drag a rule onto a tab to move it
- **Collapsible Rules** — Collapse any rule to a single line
- **Color Labels** — Tag rules with brand-style colors (dusty blue, sage, oat, terracotta, dusty rose, warm taupe)
- **Drag-and-Drop Ordering** — Rearrange rules with the grip handle

**Editing**
- **Edit in Place** — **Edit** turns the rule's own tile into a form (**Save changes** / **Cancel**); no jumping back to the top
- **Minimizable Add Panel** — A compact form for new rules that folds down to a slim bar

**Everything else**
- **Redirect Alerts** — Optionally see a small notice in the page when one of your rules redirects it
- **Open in a Tab** — Use Resurrector as a full browser tab instead of a popup
- **Cross-Device Sync** — Rules and tabs sync across Chrome instances via your Google account
- **Import/Export** — Backup and share your rules as JSON (compatible with Redirector exports)
- **Lightweight** — Built for Chrome's MV3

---

## Installation

### Chrome Web Store (Recommended)

Install directly from the [Chrome Web Store](https://chromewebstore.google.com/detail/bkkbepmjgikohkenjolecnjfmhdfpgba).

1. Visit the [Resurrector Chrome Web Store page](https://chromewebstore.google.com/detail/bkkbepmjgikohkenjolecnjfmhdfpgba)
2. Click **Add to Chrome**
3. Confirm by clicking **Add extension**

---

## Usage

### Opening the Extension

Click the Resurrector icon in your Chrome toolbar to open the popup. If you turn on **Open in a tab** in Settings, the icon opens (or switches to) a full browser tab instead.

### Interface Overview

| Element | Description |
|---------|-------------|
| **Header Icon** | Resurrector logo |
| **Master Toggle** | Enable/disable ALL redirect rules at once |
| **Gear** | Switch between your rules and [Settings](#settings) |
| **Add new rule** | Compact form to create a rule; click its header to minimize it to a slim bar (the state is remembered) |
| **Tabs** | Organize rules into your own tabs (**+** to add, double-click to rename, **⋯** for more) |
| **Redirect Rules** | Your saved rules: collapse, color-label, reorder, and edit them in place |
| **Export/Import** | Backup or restore your rules |

---

## Creating Redirect Rules

### Basic Wildcard Rule

Use wildcards (`*`) for simple URL matching. URLs entered without `https://www.` are auto-prefixed.

**Example: Redirect old domain to new**

| Field | Value |
|-------|-------|
| Name | `Old to New Site` |
| From URL | `https://old-site.com/*` |
| To URL | `https://new-site.com/` |
| Use Regex | ☐ Unchecked |

**Result:** Any page on `old-site.com` redirects to `new-site.com`

---

### Regex Rule (Advanced)

Enable **Use Regular Expression** for pattern matching with capture groups.

**Example: Preserve path when redirecting**

| Field | Value |
|-------|-------|
| Name | `API v1 to v2` |
| From URL | `^https://api\.example\.com/v1/(.*)$` |
| To URL | `https://api.example.com/v2/\1` |
| Use Regex | ☑ Checked |

**Result:** 
- `api.example.com/v1/users` → `api.example.com/v2/users`
- `api.example.com/v1/products/123` → `api.example.com/v2/products/123`

---

## Regex Pattern Reference

Chrome uses the **RE2** regex engine, which does **not** support lookaheads or lookbehinds (word boundaries like `\b` are fine). Use the **Golang** flavor on [regex101.com](https://regex101.com/) for compatible testing.

| Pattern | Meaning | Example |
|---------|---------|---------|
| `^` | Start of URL | `^https://` |
| `$` | End of URL | `\.html$` |
| `.*` | Any characters | `https://(.*)` |
| `\.` | Literal dot | `example\.com` |
| `\d+` | One or more digits | `/page/(\d+)` |
| `\1`, `\2` | Capture group reference | `https://new.com/\1` |
| `[^/]+` | Any chars except `/` | `/user/([^/]+)/` |

### Unsupported in RE2

| Feature | Syntax | Status |
|---------|--------|--------|
| Positive lookahead | `(?=...)` | Not supported |
| Negative lookahead | `(?!...)` | Not supported |
| Positive lookbehind | `(?<=...)` | Not supported |
| Negative lookbehind | `(?<!...)` | Not supported |
| Word boundary | `\b`, `\B` | Not supported |

### Common Regex Examples

**HTTP to HTTPS:**
```
From: ^http://(.*)$
To:   https://\1
```

**Add www:**
```
From: ^https://example\.com/(.*)$
To:   https://www.example.com/\1
```

**Remove trailing slash:**
```
From: ^(https?://[^?]+)/(\?.*)?$
To:   \1\2
```

**Swap subdomains:**
```
From: ^https://blog\.example\.com/(.*)$
To:   https://news.example.com/\1
```

---

## Managing Rules

### Toggle Individual Rules

Click the checkbox next to any rule to enable/disable it without deleting.

### Edit a Rule

Click **Edit** on a rule. Its name, From and To become fields right inside the tile, with a **Use regular expression** checkbox. Then:

- **Save changes** (or press Enter) to apply
- **Cancel** (or press Escape) to discard

Problems such as an invalid regex show inside the tile, and you can edit several rules at once. Editing a collapsed rule opens it first.

### Collapse a Rule

Click the caret at the left of a rule to collapse it to one line (checkbox, name, Wildcard/Regex pill, Edit and Delete). Which rules are collapsed is remembered on each device.

### Color Labels

Click the tag button on a rule to slide a palette of colors open beside it, pick one, and the whole tile takes that color. The palette closes after 10 seconds of inactivity. Labels are saved with the rule and included in exports.

### Organize with Tabs

Use the tabs above the list to group rules (for example *Local dev* and *Staging*). Create one with **+**, rename it by double-clicking, and use the switch beside the tabs to turn a whole tab on or off. Drag a rule onto a tab to move it. New rules go into the tab you are viewing.

### Delete a Rule

Click the **Delete** button and confirm to remove a rule permanently.

---

## Settings

Click the gear in the header to open Settings (use **Rules** or press Escape to go back).

- **Open in a tab** — Open Resurrector as a browser tab instead of the Chrome extension popup. The toolbar icon opens the tab, or switches to it if it's already open.
- **Show redirect alerts** — When one of your rules redirects a page or request, a small notice with the rule name and a green check appears in the top-right corner of the page for 5 seconds, then fades. Several redirects stack in one list, and the others move up as each one fades. Off by default. Ordinary website redirects that aren't from your rules are ignored, and pages Chrome doesn't allow extensions to touch (like `chrome://` pages) don't show the notice.

---

## Import & Export

### Export Your Rules

1. Click the **Export** button
2. A JSON file downloads automatically
3. Save this file as a backup

### Import Rules

1. Click the **Import** button
2. Select a JSON file (Resurrector format or Redirector format)
3. Rules are added to your existing list. Tab names and color labels are preserved; Redirector imports land in an "Imported from Redirector" tab

**Supported formats:**
- **Resurrector format** — Native JSON array
- **Redirector format** — Exported from the original Redirector extension

---

## Extension States

### Enabled (Active)

When the master toggle is ON, the toolbar icon appears normally and redirects are active.

<p align="center">
  <img src="public/icons/resurrector_master_128.png" alt="Enabled" width="64">
</p>

### Disabled (Inactive)

When the master toggle is OFF, the icon displays an **"OFF" badge** and no redirects occur.

The toolbar icon sits on a light circular backdrop so the dark R stays readable on dark browser themes.

---

## Development

For contributors who want to build from source:

```bash
# Clone the repository
git clone https://github.com/toddalex/resurrector.git
cd resurrector

# Install dependencies
npm install

# Build once
npm run build

# Watch mode (rebuild on changes)
npm run watch
```

### Project Structure

```
resurrector/
├── manifest.json           # Extension manifest (MV3)
├── src/
│   ├── background/         # Service worker
│   │   ├── index.js        # Rule API, toolbar button, lifecycle
│   │   └── alerts.js       # Redirect alerts (detects our redirects, shows the notice)
│   ├── options/            # Popup / tab UI logic
│   │   └── index.js
│   └── shared/             # Shared utilities
│       ├── storage.js      # Rule/tab storage and DNR rule building
│       ├── settings.js     # Per-device settings
│       ├── links.js        # Outbound links shown in Settings
│       └── redirector.js   # Import from the original Redirector
├── public/
│   ├── options.html        # Popup HTML
│   ├── styles/
│   │   └── options.css     # Styles
│   └── icons/              # Extension icons (plain, plus *_dark_* with a circular backdrop for the toolbar)
└── dist/                   # Built extension
```

---

## Technical Details

- **Manifest Version:** 3 (MV3)
- **Redirecting:** `declarativeNetRequest` dynamic rules (the redirects themselves never go through a blocking `webRequest` listener)
- **Redirect alerts:** `webRequest` is used only to *observe* that a redirect happened (`onBeforeRedirect`), and `scripting` to show the notice in the page. The rule name is found by matching the redirected URL against your own rules
- **Regex Engine:** RE2 (no lookaheads/lookbehinds)
- **Storage:** `chrome.storage.sync` for rules and tabs (cross-device), `chrome.storage.local` for per-device preferences (settings, collapsed rules, last tab, Add panel state)
- **Sync size:** Chrome allows about 8 KB of synced data per item, roughly 40 average rules. You'll see a clear message if you hit it; export a backup and remove unused rules
- **Max Rules:** 5,000 dynamic rules
- **Max Regex Rules:** 1,000

### Permissions

| Permission | Why |
|------------|-----|
| `declarativeNetRequest`, `declarativeNetRequestWithHostAccess` | Apply your redirects |
| `storage` | Save your rules, tabs and settings |
| `webRequest` | Notice when one of your rules redirects something (observation only) |
| `scripting` | Show the redirect notice in the page |
| Host access (`<all_urls>`) | Redirect URLs on any site |

---

## Migrating from Redirector

If you're coming from the original Redirector extension:

1. Open Redirector and export your rules (Settings → Export)
2. Open Resurrector and click **Import**
3. Select your Redirector JSON file
4. All rules are automatically converted and imported

---

## Troubleshooting

### Rules not working?

1. Check the **master toggle** is ON (no "OFF" badge on icon)
2. Check the **individual rule toggle** is checked
3. Verify your URL pattern matches the actual URL
4. For regex rules, test your pattern at [regex101.com](https://regex101.com/) (select **Golang** flavor for RE2 compatibility)

### Regex not working?

- Chrome uses **RE2**, not JavaScript/PCRE regex
- Lookaheads (`(?=...)`, `(?!...)`) and lookbehinds are **not supported**
- The extension will alert you if you try to save an unsupported pattern

### Redirect alerts not showing?

- Turn on **Show redirect alerts** in Settings (it's off by default)
- Alerts only appear for redirects from your own rules, and not on pages Chrome won't let extensions modify (`chrome://`, the Chrome Web Store, error pages)

### Import failed?

- Ensure the file is valid JSON
- Check the file contains either an array of rules or a Redirector export object

### Extension not loading?

- Try removing and reinstalling from the [Chrome Web Store](https://chromewebstore.google.com/detail/bkkbepmjgikohkenjolecnjfmhdfpgba)
- Check for errors in `chrome://extensions/`
- Ensure Chrome is up to date

---

## License

[MIT](LICENSE)

---

<p align="center">
  <img src="public/icons/resurrector_master_48.png" alt="Resurrector" width="24">
  <br>
  Built with care and adoration for the original <a href="https://github.com/einaregilsson/Redirector">Redirector</a> by Einar Egilsson.<br>
  Found a bug or have an idea? <a href="https://github.com/toddalex/resurrector/issues">Open an issue</a>.
</p>
