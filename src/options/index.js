// src/options/index.js
// Resurrector Options Page

import {
  RULES_KEY,
  GROUPS_KEY,
  isRuleActive,
  msgCreateGroup,
  msgUpdateGroup,
  msgDeleteGroup,
  msgMoveRule,
  msgListRules,
  msgAddRule,
  msgUpdateRule,
  msgDeleteRule,
  msgToggleRule,
  msgSetLabel,
  msgExportRules,
  msgImportRules,
  msgReorderRules,
  msgGetEnabled,
  msgSetEnabled,
  msgSyncIcon,
  checkRe2Compatibility,
} from "../shared/storage.js";
import { convertRedirectorFormat } from "../shared/redirector.js";
import { getSettings, setSetting } from "../shared/settings.js";
import { REVIEW_URL, ORIGINAL_REDIRECTOR_URL, DEVELOPER_URL, CATS_LOCK_URL, FEEDBACK_URL } from "../shared/links.js";

// DOM Elements
const masterToggle = document.getElementById("master-toggle");
const closeBtn = document.getElementById("close-btn");
const ruleForm = document.getElementById("rule-form");
const formTitle = document.getElementById("form-title");
const ruleName = document.getElementById("rule-name");
const ruleFrom = document.getElementById("rule-from");
const ruleTo = document.getElementById("rule-to");
const ruleRegex = document.getElementById("rule-regex");
const saveBtn = document.getElementById("save-btn");
const rulesListEl = document.getElementById("rules-list");
const exportBtn = document.getElementById("export-btn");
const importBtn = document.getElementById("import-btn");
const importFile = document.getElementById("import-file");
const tabsEl = document.getElementById("group-tabs");
const groupToggleWrap = document.getElementById("group-toggle-wrap");
const groupToggle = document.getElementById("group-toggle");

const ALL = "all";
const ACTIVE_GROUP_KEY = "activeGroup";
const COLLAPSED_KEY = "collapsedRules";
const ADD_MINIMIZED_KEY = "addPanelMinimized";
const REDIRECTOR_IMPORT_TAB = "Imported from Redirector";

// Label colors (styles live in options.css under .rule-item[data-label]). Keys are short: they sync.
const LABELS = [
  { key: "", name: "Default" },
  { key: "blue", name: "Dusty blue" },
  { key: "sage", name: "Sage" },
  { key: "oat", name: "Oat" },
  { key: "clay", name: "Terracotta" },
  { key: "rose", name: "Dusty rose" },
  { key: "taupe", name: "Warm taupe" },
];
// Bold chevron (currentColor) — the ▾ glyph is too faint to read as a control
const chevron = (size) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>`;
const labelFor = (key) => LABELS.find((l) => l.key === key) || LABELS[0];

let rules = [];
let groups = [];
let activeGroup = ALL;
// Rule ids shown as a single line (per-device UI preference, kept in storage.local)
let collapsedRules = new Set();

// === Initialization ===

let syncQuietUntil = 0;

async function init() {
  const stored = await chrome.storage.local.get([ACTIVE_GROUP_KEY, COLLAPSED_KEY, ADD_MINIMIZED_KEY]);
  activeGroup = stored[ACTIVE_GROUP_KEY] || ALL;
  collapsedRules = new Set(stored[COLLAPSED_KEY] || []);
  setAddPanelMinimized(Boolean(stored[ADD_MINIMIZED_KEY]));
  await loadEnabled();
  await loadRules();
  attachEventListeners();
  await initSettings();
  // Everything is in its saved state; only now allow switches and tiles to animate
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("booting")));

  // Auto-refresh rule list when rules sync from another device
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "sync" && (changes[RULES_KEY] || changes[GROUPS_KEY])) {
      // Our own inline save already updated its tile; a re-render now would cut its animation short
      if (Date.now() < syncQuietUntil) return;
      loadRules();
    }
  });
}

// === State Management ===

async function loadEnabled() {
  const res = await msgGetEnabled();
  if (res?.ok) {
    masterToggle.checked = res.enabled;
  }
  // Sync badge without triggering a full DNR rebuild
  await msgSyncIcon();
}

async function loadRules() {
  const res = await msgListRules();
  if (res?.ok) {
    rules = res.rules;
    groups = res.groups || [];
    pruneCollapsed();
    for (const id of editingRules.keys()) if (!rules.some((r) => r.id === id)) editingRules.delete(id);
    if (activeGroup !== ALL && !groups.some((g) => g.id === activeGroup)) {
      setActiveGroup(ALL);
    }
    renderTabs();
    renderRules();
    updateFormTitle();
  }
}

// === UI Updates ===

function visibleRules() {
  return activeGroup === ALL ? rules : rules.filter((r) => r.groupId === activeGroup);
}

function groupById(id) {
  return groups.find((g) => g.id === id);
}

function renderRules() {
  const shown = visibleRules();
  if (shown.length === 0) {
    const message = rules.length === 0
      ? "No redirect rules yet. Add your first rule above!"
      : "No rules in this tab. Add one above, or drag a rule onto this tab.";
    rulesListEl.innerHTML = `<div class="empty-state"><p>${message}</p></div>`;
    return;
  }

  if (openLabelRuleId !== null && !shown.some((r) => r.id === openLabelRuleId)) closeLabelPalette();
  rulesListEl.innerHTML = "";
  shown.forEach((rule) => {
    const ruleEl = createRuleElement(rule);
    rulesListEl.appendChild(ruleEl);
  });
}

/** Forget collapsed ids whose rules no longer exist. */
function pruneCollapsed() {
  const live = new Set(rules.map((r) => r.id));
  const kept = [...collapsedRules].filter((id) => live.has(id));
  if (kept.length !== collapsedRules.size) {
    collapsedRules = new Set(kept);
    chrome.storage.local.set({ [COLLAPSED_KEY]: kept });
  }
}

function setCollapseState(item, button, collapsed) {
  item.classList.toggle("collapsed", collapsed);
  item.querySelector(".label-btn")?.toggleAttribute("inert", collapsed);
  button.setAttribute("aria-expanded", String(!collapsed));
  button.title = collapsed ? "Expand" : "Collapse";
}

const COLLAPSE_MS = 340;
const COLLAPSE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Properties that change between a tile's expanded and collapsed button styles
const BUTTON_PROPS = [
  "width", "height", "fontSize", "opacity", "marginRight",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
  "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
];
const BUTTON_SELECTORS = [".label-btn", ".edit-btn", ".delete-btn"];

// Top-level pieces of a tile that change vertical position when it collapses/expands
const SLIDE_PARTS = [".drag-handle", ".collapse-btn", ".rule-toggle", ".rule-info", ".rule-actions"];

/** Tile top offsets of every SLIDE_PART, relative to the tile's own top edge. */
function partTops(item) {
  const tileTop = item.getBoundingClientRect().top;
  return SLIDE_PARTS.map((sel) => item.querySelector(sel).getBoundingClientRect().top - tileTop);
}

/** Where the tile and its action buttons are right now. */
function snapshotTile(item) {
  const cs = getComputedStyle(item);
  return {
    box: { height: `${item.offsetHeight}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom },
    padTop: parseFloat(cs.paddingTop),
    tops: partTops(item),
    buttons: BUTTON_SELECTORS.map((sel) => {
      const bcs = getComputedStyle(item.querySelector(sel));
      return Object.fromEntries(BUTTON_PROPS.map((prop) => [prop, bcs[prop]]));
    }),
  };
}

function toggleCollapsed(ruleId, item, button) {
  const collapsed = !collapsedRules.has(ruleId);
  if (collapsed) collapsedRules.add(ruleId);
  else collapsedRules.delete(ruleId);
  chrome.storage.local.set({ [COLLAPSED_KEY]: [...collapsedRules] });
  if (collapsed && openLabelRuleId === ruleId) closeLabelPalette();

  // Settle any slide still running so we measure real layout
  item.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  item.classList.remove("animating");

  // Measure with CSS transitions off (they would hide the end state from us):
  //   from = the tile as it is, to = the tile at rest after the toggle,
  //   end  = the tile after the toggle but laid out the way it is while sliding (rows pinned to the top)
  const from = snapshotTile(item);
  item.classList.add("measuring");
  setCollapseState(item, button, collapsed);
  const to = snapshotTile(item);
  item.classList.add("animating");
  const endTops = partTops(item);
  item.classList.remove("measuring");
  if (prefersReducedMotion() || from.box.height === to.box.height) {
    item.classList.remove("animating");
    return;
  }

  // While sliding, every part sits where the (pinned, padding-animated) layout puts it; a translateY
  // per part carries it from where it was to where it will rest, so nothing jumps at either end.
  const timing = { duration: COLLAPSE_MS, easing: COLLAPSE_EASING };
  const padShift = to.padTop - from.padTop; // padding is animated from the old value to the new one
  const slide = item.animate([from.box, to.box], timing);
  SLIDE_PARTS.forEach((sel, i) => {
    const startLayoutTop = endTops[i] - padShift;
    item.querySelector(sel).animate(
      [
        { transform: `translateY(${from.tops[i] - startLayoutTop}px)` },
        { transform: `translateY(${to.tops[i] - endTops[i]}px)` },
      ],
      timing
    );
  });
  // The buttons resize in step (Label folds away, Edit/Delete scale down/up)
  BUTTON_SELECTORS.forEach((sel, i) => {
    item.querySelector(sel).animate([from.buttons[i], to.buttons[i]], timing);
  });
  const done = () => item.classList.remove("animating");
  slide.onfinish = done;
  slide.oncancel = done;
}

function createRuleElement(rule) {
  const div = document.createElement("div");
  const tabOff = rule.enabled !== false && !isRuleActive(rule, groups);
  const draft = editingRules.get(rule.id);
  const collapsed = collapsedRules.has(rule.id) && !draft;
  div.className = `rule-item ${rule.enabled === false ? "disabled" : ""} ${tabOff ? "group-off" : ""} ${collapsed ? "collapsed" : ""} ${draft ? "editing" : ""}`;
  div.dataset.ruleId = rule.id;
  const label = labelFor(rule.label);
  if (label.key) div.dataset.label = label.key;
  const labelOpen = openLabelRuleId === rule.id && !collapsed;
  if (labelOpen) div.classList.add("label-open");
  const typeLabel = rule.type === "regex" ? "Regex" : "Wildcard";
  const group = activeGroup === ALL ? groupById(rule.groupId) : null;
  const groupBadge = group ? `<span class="rule-group-badge">${escapeHtml(group.name)}</span>` : "";

  if (draft) {
    div.innerHTML = editTileHtml(rule, draft);
    return div;
  }

  div.innerHTML = `
    <div class="drag-handle" title="Drag to reorder">⠿</div>
    <button type="button" class="collapse-btn" aria-label="Collapse rule" aria-expanded="${!collapsed}" title="${collapsed ? "Expand" : "Collapse"}">${chevron(16)}</button>
    <div class="rule-toggle">
      <input type="checkbox" ${rule.enabled !== false ? "checked" : ""} data-rule-id="${rule.id}" />
    </div>
    <div class="rule-info">
      <div class="rule-name">${escapeHtml(rule.name || "Unnamed Rule")}</div>
      <div class="rule-urls">
        <div class="rule-url">
          <span class="url-label">From:</span>
          <code>${escapeHtml(rule.from)}</code>
        </div>
        <div class="rule-url">
          <span class="url-label">To:</span>
          <code>${escapeHtml(rule.type === "regex" ? (rule.regexSubstitution || rule.to) : rule.to)}</code>
        </div>
      </div>
      <span class="rule-type-badge">${typeLabel}</span>${groupBadge}
    </div>
    <div class="rule-actions">
      <div class="label-swatches" role="radiogroup" aria-label="Label color"${labelOpen ? "" : " inert"}>
        ${LABELS.map((l) => `<button type="button" class="label-swatch" role="radio" aria-checked="${l.key === label.key}" aria-label="${l.name}" title="${l.name}" data-value="${l.key}"><span class="label-dot"${l.key ? ` data-label="${l.key}"` : ""}></span></button>`).join("")}
      </div>
      <button type="button" class="label-btn" data-rule-id="${rule.id}"${collapsed ? " inert" : ""} aria-expanded="${labelOpen}" title="Label: ${label.name}" aria-label="Label color"><span class="label-face label-face-closed">${TAG_ICON}</span><span class="label-face label-face-open" aria-hidden="true">${CHECK_ICON}</span></button>
      <button class="edit-btn" data-rule-id="${rule.id}" title="Edit">Edit</button>
      <button class="delete-btn" data-rule-id="${rule.id}" title="Delete">Delete</button>
    </div>
  `;

  return div;
}

// === Inline editing (rule fields become inputs inside the tile) ===

/** Drafts for tiles being edited, by rule id. Survive re-renders until saved or cancelled. */
const editingRules = new Map();

function editTileHtml(rule, draft) {
  const field = (key, label, extra = "") =>
    `<div class="rule-url"><span class="url-label">${label}</span><input type="text" class="edit-input edit-url" data-field="${key}" value="${escapeHtml(draft[key])}" spellcheck="false" autocomplete="off" aria-label="${label.replace(":", "")} URL"${extra} /></div>`;
  return `
    <div class="drag-handle" title="Finish editing to reorder" aria-hidden="true">⠿</div>
    <button type="button" class="collapse-btn" inert aria-label="Collapse rule" aria-expanded="true">${chevron(16)}</button>
    <div class="rule-toggle">
      <input type="checkbox" ${rule.enabled !== false ? "checked" : ""} data-rule-id="${rule.id}" />
    </div>
    <div class="rule-info">
      <input type="text" class="edit-input edit-name" data-field="name" value="${escapeHtml(draft.name)}" placeholder="Rule name" aria-label="Rule name" autocomplete="off" />
      <div class="rule-urls">
        ${field("from", "From:")}
        ${field("to", "To:")}
      </div>
      <label class="edit-regex"><input type="checkbox" data-field="regex" ${draft.isRegex ? "checked" : ""} /> Use regular expression</label>
      <div class="edit-error" role="alert"${draft.error ? "" : " hidden"}>${escapeHtml(draft.error)}</div>
    </div>
    <div class="rule-actions">
      <button class="save-edit-btn" data-rule-id="${rule.id}">Save changes</button>
      <button class="cancel-edit-btn" data-rule-id="${rule.id}">Cancel</button>
    </div>
  `;
}

function showEditError(item, message) {
  const box = item?.querySelector(".edit-error");
  if (!box || (box.hidden && !message) || box.textContent === message) return;
  resizeTile(item, () => {
    box.textContent = message;
    box.hidden = !message;
  });
  if (message && !prefersReducedMotion()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: "backwards" });
}

const MORPH_FADE_OUT_MS = 160;
const MORPH_FADE_IN_MS = 220;
const MORPH_FADE_IN_DELAY_MS = 90;
const GHOST_SKIP_CLASSES = new Set(["disabled", "group-off", "measuring", "animating"]);

const partOpacities = (item) => SLIDE_PARTS.map((sel) => parseFloat(getComputedStyle(item.querySelector(sel)).opacity));

/** Where a tile is right now: box, colors, and where each part sits (used to carry it to the next state). */
function snapshotMorph(item) {
  const cs = getComputedStyle(item);
  return {
    box: {
      height: `${item.offsetHeight}px`,
      paddingTop: cs.paddingTop,
      paddingBottom: cs.paddingBottom,
      backgroundColor: cs.backgroundColor,
      borderColor: cs.borderTopColor,
      boxShadow: cs.boxShadow,
    },
    padTop: parseFloat(cs.paddingTop),
    tops: partTops(item),
    opacity: partOpacities(item),
    angle: item.classList.contains("collapsed") ? -90 : 0,
  };
}

/**
 * Re-render one tile in place (entering or leaving the inline editor) and glide from the old look to the
 * new one: the tile's height, padding and colors slide, every part travels to its new spot, the caret turns,
 * and the old info/buttons fade out while the new ones fade in. Works from the collapsed state too.
 */
function morphTile(id) {
  const item = labelItem(id);
  const rule = rules.find((r) => r.id === id);
  if (!item || !rule) return null;
  const fresh = createRuleElement(rule);
  const adopt = () => {
    item.className = fresh.className;
    if (fresh.dataset.label) item.dataset.label = fresh.dataset.label;
    else delete item.dataset.label;
    item.replaceChildren(...fresh.childNodes);
  };
  if (prefersReducedMotion()) {
    adopt();
    return item;
  }

  // Settle anything still running so we measure real layout
  item.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  item.querySelectorAll(":scope > .morph-ghost").forEach((g) => g.remove());
  item.classList.remove("animating");

  // Ghosts: copies of the old info and buttons that fade out on top of the new ones
  const itemRect = item.getBoundingClientRect();
  const ghostClass = [...item.classList].filter((c) => !GHOST_SKIP_CLASSES.has(c)).join(" ");
  const ghosts = [".rule-info", ".rule-actions"].map((sel) => {
    const el = item.querySelector(sel);
    const r = el.getBoundingClientRect();
    const ghost = document.createElement("div");
    ghost.className = `${ghostClass} morph-ghost`;
    ghost.setAttribute("aria-hidden", "true");
    if (item.dataset.label) ghost.dataset.label = item.dataset.label;
    ghost.style.cssText = `left:${r.left - itemRect.left - item.clientLeft}px;top:${r.top - itemRect.top - item.clientTop}px;width:${r.width}px;height:${r.height}px`;
    ghost.append(el.cloneNode(true));
    return ghost;
  });

  // Measure with CSS transitions off: from = as it is, to = at rest after the change,
  // end = after the change but laid out the way it is while sliding (rows pinned to the top)
  const from = snapshotMorph(item);
  adopt();
  item.classList.add("measuring");
  const to = snapshotMorph(item);
  item.classList.add("animating");
  const endTops = partTops(item);
  item.classList.remove("measuring");
  item.append(...ghosts);

  const timing = { duration: COLLAPSE_MS, easing: COLLAPSE_EASING };
  const padShift = to.padTop - from.padTop;
  const clear = () => {
    item.classList.remove("animating");
    item.querySelectorAll(":scope > .morph-ghost").forEach((g) => g.remove());
  };
  const slide = item.animate([from.box, to.box], timing);
  slide.onfinish = clear;
  slide.oncancel = clear;

  SLIDE_PARTS.forEach((sel, i) => {
    const el = item.querySelector(sel);
    const startLayoutTop = endTops[i] - padShift;
    const turn = (deg) => (sel === ".collapse-btn" ? ` rotate(${deg}deg)` : "");
    const first = { transform: `translateY(${from.tops[i] - startLayoutTop}px)${turn(from.angle)}` };
    const last = { transform: `translateY(${to.tops[i] - endTops[i]}px)${turn(to.angle)}` };
    if (i < 3) {
      first.opacity = from.opacity[i];
      last.opacity = to.opacity[i];
    }
    el.animate([first, last], timing);
  });

  item.querySelector(".rule-info").animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: MORPH_FADE_IN_MS, delay: MORPH_FADE_IN_DELAY_MS, easing: "ease-out", fill: "backwards",
  });
  item.querySelector(".rule-actions").animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: MORPH_FADE_IN_MS, delay: MORPH_FADE_IN_DELAY_MS, easing: "ease-out", fill: "backwards",
  });
  ghosts.forEach((g) => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MORPH_FADE_OUT_MS, easing: "ease-in", fill: "forwards" }));

  return item;
}

/** Make a change inside a tile (like showing an error) and slide its height and buttons to the new size. */
function resizeTile(item, mutate) {
  if (!item || prefersReducedMotion()) {
    mutate();
    return;
  }
  item.getAnimations().forEach((a) => a.cancel());
  const actions = item.querySelector(".rule-actions");
  const fromHeight = item.offsetHeight;
  const fromTop = actions.getBoundingClientRect().top;
  mutate();
  const toHeight = item.offsetHeight;
  if (fromHeight === toHeight) return;
  const shift = fromTop - actions.getBoundingClientRect().top;
  item.classList.add("animating");
  const timing = { duration: 220, easing: COLLAPSE_EASING };
  const slide = item.animate([{ height: `${fromHeight}px` }, { height: `${toHeight}px` }], timing);
  const done = () => item.classList.remove("animating");
  slide.onfinish = done;
  slide.oncancel = done;
  actions.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], timing);
}

function startEdit(id) {
  const rule = rules.find((r) => r.id === id);
  if (!rule || editingRules.has(id)) return;
  if (openLabelRuleId === id) closeLabelPalette();
  if (collapsedRules.delete(id)) chrome.storage.local.set({ [COLLAPSED_KEY]: [...collapsedRules] });
  editingRules.set(id, {
    name: rule.name || "",
    from: rule.from || "",
    to: rule.type === "regex" ? (rule.regexSubstitution || rule.to || "") : (rule.to || ""),
    isRegex: rule.type === "regex",
    error: "",
  });
  const item = morphTile(id);
  item?.querySelector(".edit-name")?.focus({ preventScroll: true });
  // Bring the whole editor into view if it grew past the bottom, without jumping anywhere else
  setTimeout(() => item?.scrollIntoView({ block: "nearest", behavior: "smooth" }), COLLAPSE_MS);
}

function cancelEdit(id) {
  if (!editingRules.delete(id)) return;
  const item = morphTile(id);
  item?.querySelector(".edit-btn")?.focus({ preventScroll: true });
}

async function saveEdit(id) {
  const draft = editingRules.get(id);
  if (!draft) return;
  const item = labelItem(id);

  const built = buildRuleFromInput(draft);
  if (built.error) {
    draft.error = built.error;
    showEditError(item, built.error);
    return;
  }
  // Show the normalized URLs (e.g. an added protocol) in case the save fails
  draft.from = built.from;
  draft.to = built.to;
  const saveBtnEl = item?.querySelector(".save-edit-btn");
  if (saveBtnEl) saveBtnEl.disabled = true;

  try {
    syncQuietUntil = Date.now() + 2000;
    const res = await msgUpdateRule({ ...built.rule, id });
    if (res?.ok) {
      editingRules.delete(id);
      const i = rules.findIndex((r) => r.id === id);
      if (i !== -1 && res.rule) rules[i] = res.rule;
      morphTile(id);
      return;
    }
    draft.error = "Failed to update rule: " + (res?.error || "Unknown error");
  } catch (err) {
    draft.error = "Error saving rule: " + err.message;
  }
  const again = labelItem(id);
  again?.querySelector(".save-edit-btn")?.removeAttribute("disabled");
  showEditError(again, draft.error);
}

// === Label palette (slides open to the left of the Label button) ===

const LABEL_IDLE_MS = 10000;
let openLabelRuleId = null;
let labelIdleTimer = null;

const TAG_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2" fill="currentColor"/></svg>`;
const CHECK_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

const labelItem = (ruleId) => rulesListEl.querySelector(`.rule-item[data-rule-id="${ruleId}"]`);

function setLabelPalette(item, open) {
  item.classList.toggle("label-open", open);
  item.querySelector(".label-btn")?.setAttribute("aria-expanded", String(open));
  item.querySelector(".label-swatches")?.toggleAttribute("inert", !open);
}

function armLabelIdleTimer() {
  clearTimeout(labelIdleTimer);
  labelIdleTimer = setTimeout(closeLabelPalette, LABEL_IDLE_MS);
}

function closeLabelPalette() {
  clearTimeout(labelIdleTimer);
  const id = openLabelRuleId;
  openLabelRuleId = null;
  if (id !== null) {
    const item = labelItem(id);
    if (item) setLabelPalette(item, false);
  }
}

function toggleLabelPalette(item) {
  const id = Number(item.dataset.ruleId);
  if (openLabelRuleId === id) return closeLabelPalette();
  closeLabelPalette();
  openLabelRuleId = id;
  setLabelPalette(item, true);
  armLabelIdleTimer();
}

async function chooseLabel(item, value) {
  armLabelIdleTimer();
  const res = await msgSetLabel(Number(item.dataset.ruleId), value);
  if (!res?.ok) alert("Failed to set label: " + (res?.error || "Unknown error"));
  await loadRules(); // re-renders; the palette stays open (see createRuleElement)
}

// === Tabs ===

function setActiveGroup(id) {
  activeGroup = id;
  chrome.storage.local.set({ [ACTIVE_GROUP_KEY]: id });
}

function renderTabs() {
  closeTabMenu();
  tabsEl.innerHTML = "";

  if (groups.length === 0) {
    const h2 = document.createElement("h2");
    h2.textContent = "Redirect Rules";
    tabsEl.append(h2, createAddTabButton());
  } else {
    // Tabs scroll sideways; "+" sits outside the strip so it is never clipped
    const strip = document.createElement("div");
    strip.className = "tab-strip";
    strip.append(createTab(ALL, "All", rules.length));
    for (const g of groups) {
      const count = rules.filter((r) => r.groupId === g.id).length;
      strip.append(createTab(g.id, g.name, count, g.enabled === false));
    }
    tabsEl.append(strip, createAddTabButton());
  }

  const group = groupById(activeGroup);
  groupToggleWrap.hidden = !group;
  if (group) groupToggle.checked = group.enabled !== false;

  // Measure last: showing the tab switch above narrows the strip
  const strip = tabsEl.querySelector(".tab-strip");
  if (strip) revealActiveTab(strip);
}

/** Scroll the tab strip sideways so the active tab is visible, without scrolling the page. */
function revealActiveTab(strip) {
  const tab = strip.querySelector('[aria-selected="true"]');
  if (!tab) return;
  const s = strip.getBoundingClientRect();
  const t = tab.getBoundingClientRect();
  if (t.left < s.left) strip.scrollLeft -= s.left - t.left;
  else if (t.right > s.right) strip.scrollLeft += t.right - s.right;
}

function createTab(id, name, count, off = false) {
  const tab = document.createElement("div");
  const selected = id === activeGroup;
  tab.className = `tab${off ? " off" : ""}`;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-selected", String(selected));
  tab.tabIndex = selected ? 0 : -1;
  tab.dataset.groupId = id;
  if (off) tab.title = "This tab is turned off";
  tab.innerHTML = `<span class="tab-name">${escapeHtml(name)}</span><span class="tab-count">${count}</span>`;
  if (id !== ALL) {
    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "tab-menu-btn";
    menuBtn.title = "Tab options";
    menuBtn.setAttribute("aria-label", `Options for ${name}`);
    menuBtn.textContent = "⋯";
    tab.append(menuBtn);
  }
  return tab;
}

function createAddTabButton() {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tab-add";
  btn.title = "New tab";
  btn.setAttribute("aria-label", "New tab");
  btn.textContent = "+";
  return btn;
}

function selectTab(id) {
  if (id === activeGroup) return;
  setActiveGroup(id);
  renderTabs();
  renderRules();
  updateFormTitle();
  tabsEl.querySelector(`[data-group-id="${id}"]`)?.focus({ preventScroll: true });
}

/** Replace `anchor` with a text field; resolves with the trimmed name, or null if cancelled. */
function editTabName(anchor, initial = "") {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "tab-input";
    input.maxLength = 30;
    input.value = initial;
    input.placeholder = "Tab name";
    input.setAttribute("aria-label", "Tab name");
    anchor.replaceWith(input);
    input.focus();
    input.select();

    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(input.value.trim() || null);
      if (e.key === "Escape") finish(null);
    });
    input.addEventListener("blur", () => finish(input.value.trim() || null));
  });
}

async function handleAddTab(btn) {
  const name = await editTabName(btn);
  if (!name) return renderTabs();
  const res = await msgCreateGroup(name);
  if (!res?.ok) {
    alert("Failed to create tab: " + (res?.error || "Unknown error"));
    return renderTabs();
  }
  setActiveGroup(res.group.id);
  await loadRules();
}

async function handleRenameTab(id) {
  const group = groupById(id);
  const tab = tabsEl.querySelector(`[data-group-id="${id}"]`);
  if (!group || !tab) return;
  const name = await editTabName(tab, group.name);
  if (name && name !== group.name) {
    const res = await msgUpdateGroup({ id, name });
    if (!res?.ok) alert("Failed to rename tab: " + (res?.error || "Unknown error"));
  }
  await loadRules();
}

async function handleDeleteTab(id) {
  const group = groupById(id);
  if (!group) return;
  const count = rules.filter((r) => r.groupId === id).length;
  const detail = count ? ` Its ${count} rule${count === 1 ? "" : "s"} will move to All.` : "";
  if (!confirm(`Delete the tab "${group.name}"?${detail}`)) return;
  const res = await msgDeleteGroup(id);
  if (!res?.ok) alert("Failed to delete tab: " + (res?.error || "Unknown error"));
  if (activeGroup === id) setActiveGroup(ALL);
  await loadRules();
}

let tabMenuEl = null;

function openTabMenu(id, anchor) {
  closeTabMenu();
  tabMenuEl = document.createElement("div");
  tabMenuEl.className = "tab-menu";
  tabMenuEl.setAttribute("role", "menu");
  tabMenuEl.innerHTML = `
    <button type="button" role="menuitem" data-action="rename">Rename</button>
    <button type="button" role="menuitem" data-action="delete" class="danger">Delete</button>
  `;
  const rect = (anchor.closest(".tab") || anchor).getBoundingClientRect();
  tabMenuEl.style.top = `${rect.bottom + 4}px`;
  tabMenuEl.style.left = `${rect.left}px`;
  tabMenuEl.addEventListener("click", (e) => {
    const action = e.target.dataset.action;
    closeTabMenu();
    if (action === "rename") handleRenameTab(id);
    if (action === "delete") handleDeleteTab(id);
  });
  document.body.append(tabMenuEl);
  tabMenuEl.querySelector("button").focus();
}

function closeTabMenu() {
  tabMenuEl?.remove();
  tabMenuEl = null;
}

function initTabs() {
  tabsEl.addEventListener("click", (e) => {
    if (e.target.closest(".tab-add")) return handleAddTab(e.target.closest(".tab-add"));
    const tab = e.target.closest(".tab");
    if (!tab) return;
    if (e.target.closest(".tab-menu-btn")) {
      e.stopPropagation();
      return openTabMenu(tab.dataset.groupId, e.target);
    }
    selectTab(tab.dataset.groupId);
  });

  tabsEl.addEventListener("dblclick", (e) => {
    const tab = e.target.closest(".tab");
    if (tab && tab.dataset.groupId !== ALL && !e.target.closest(".tab-menu-btn")) {
      handleRenameTab(tab.dataset.groupId);
    }
  });

  tabsEl.addEventListener("keydown", (e) => {
    const tab = e.target.closest(".tab");
    if (!tab || e.target !== tab) return;
    const tabs = [...tabsEl.querySelectorAll(".tab")];
    const i = tabs.indexOf(tab);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
      selectTab(next.dataset.groupId);
    } else if (e.key === "F2" && tab.dataset.groupId !== ALL) {
      handleRenameTab(tab.dataset.groupId);
    }
  });

  document.addEventListener("click", (e) => {
    if (tabMenuEl && !tabMenuEl.contains(e.target)) closeTabMenu();
    if (openLabelRuleId !== null && !e.target.closest(".rule-item.label-open .rule-actions")) closeLabelPalette();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeTabMenu();
      if (openLabelRuleId !== null) {
        const btn = labelItem(openLabelRuleId)?.querySelector(".label-btn");
        closeLabelPalette();
        btn?.focus();
      }
    }
  });
  // The menu is fixed-position, so close it rather than let it drift when anything scrolls
  document.addEventListener("scroll", closeTabMenu, true);

  groupToggle.addEventListener("change", async () => {
    const res = await msgUpdateGroup({ id: activeGroup, enabled: groupToggle.checked });
    if (!res?.ok) alert("Failed to update tab: " + (res?.error || "Unknown error"));
    await loadRules();
  });

  // Drop a dragged rule onto a tab to move it there ("All" removes it from its tab)
  const dropTarget = (e) => {
    const tab = e.target.closest(".tab");
    if (!tab || !draggedEl) return null;
    const rule = rules.find((r) => r.id === Number(draggedEl.dataset.ruleId));
    const target = tab.dataset.groupId === ALL ? undefined : tab.dataset.groupId;
    return rule && rule.groupId !== target ? tab : null;
  };
  const clearDropTargets = () =>
    tabsEl.querySelectorAll(".tab.drop-target").forEach((el) => el.classList.remove("drop-target"));

  tabsEl.addEventListener("dragover", (e) => {
    const tab = dropTarget(e);
    clearDropTargets();
    if (!tab) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    tab.classList.add("drop-target");
  });
  tabsEl.addEventListener("dragleave", (e) => {
    if (!tabsEl.contains(e.relatedTarget)) clearDropTargets();
  });
  tabsEl.addEventListener("drop", async (e) => {
    const tab = dropTarget(e);
    clearDropTargets();
    if (!tab) return;
    e.preventDefault();
    const groupId = tab.dataset.groupId === ALL ? null : tab.dataset.groupId;
    const res = await msgMoveRule(Number(draggedEl.dataset.ruleId), groupId);
    if (!res?.ok) alert("Failed to move rule: " + (res?.error || "Unknown error"));
    await loadRules();
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

// === URL Validation & Normalization ===

/**
 * Normalize a URL by adding https://www. if missing
 * Only applies to non-regex "To" URLs
 */
function normalizeUrl(url) {
  if (!url) return url;
  
  // Skip wildcards and URLs that already have protocol
  if (url.startsWith("*") || url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  
  // Check if it looks like a domain (starts with alphanumeric and contains a dot)
  if (/^[a-zA-Z0-9]/.test(url) && url.includes(".")) {
    // Add www. if not already present (e.g., google.com -> www.google.com)
    // But don't add if it looks like a subdomain already (e.g., api.example.com)
    if (!url.startsWith("www.")) {
      // Count dots - if only one dot, it's likely a bare domain like google.com
      const dotCount = (url.match(/\./g) || []).length;
      if (dotCount === 1) {
        url = "www." + url;
      }
    }
    return "https://" + url;
  }
  
  return url;
}

/**
 * Validate that a redirect URL is valid for Chrome's declarativeNetRequest
 */
function isValidRedirectUrl(url) {
  if (!url) return false;
  
  // Must start with http:// or https://
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return false;
  }
  
  // Basic URL structure check
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

// === Form Management ===

const addPanel = document.getElementById("add-rule-panel");
const addToggle = document.getElementById("add-rule-toggle");
const addBody = document.getElementById("add-rule-body");
const addHelp = document.getElementById("add-rule-help");
const HELP_WILDCARD = "Use * as a wildcard, or switch on Regex";
const HELP_REGEX = "Regex (RE2): use \\1, \\2 in To for capture groups";

/** Minimize the Add Rule panel to a slim bar (the fields leave the tab order while it is hidden). */
function setAddPanelMinimized(minimized) {
  addPanel.classList.toggle("minimized", minimized);
  addToggle.setAttribute("aria-expanded", String(!minimized));
  addBody.toggleAttribute("inert", minimized);
}

function toggleAddPanel() {
  const minimized = !addPanel.classList.contains("minimized");
  setAddPanelMinimized(minimized);
  chrome.storage.local.set({ [ADD_MINIMIZED_KEY]: minimized });
  if (!minimized) setTimeout(() => ruleFrom.focus({ preventScroll: true }), COLLAPSE_MS);
}

function updateFormTitle() {
  const group = groupById(activeGroup);
  formTitle.textContent = "Add new rule";
  if (group) {
    const where = document.createElement("span");
    where.className = "form-title-tab";
    where.textContent = group.name;
    formTitle.append(where);
  }
}

function resetForm() {
  ruleName.value = "";
  ruleFrom.value = "";
  ruleTo.value = "";
  ruleRegex.checked = false;
  addHelp.textContent = HELP_WILDCARD;
  updateFormTitle();
  saveBtn.textContent = "Add rule";
}

/**
 * Check a rule's fields and build the rule object to save. Shared by the Add form and the inline editor.
 * Returns { error } (a message for the user) or { rule, from, to } with the URLs normalized.
 */
function buildRuleFromInput({ name, from, to, isRegex }) {
  let fromUrl = from.trim();
  let toUrl = to.trim();

  if (!fromUrl) return { error: "'From URL' is required." };
  if (!toUrl) return { error: "'To URL' is required." };

  if (!isRegex) {
    fromUrl = normalizeUrl(fromUrl);
    toUrl = normalizeUrl(toUrl);

    if (!isValidRedirectUrl(toUrl)) {
      return { error: "Invalid 'To URL'. Please enter a valid URL starting with http:// or https://\n\nExample: https://example.com/" };
    }

    // Validate "From URL" has a protocol or wildcard
    if (!fromUrl.startsWith("http://") && !fromUrl.startsWith("https://") && !fromUrl.startsWith("*")) {
      return { error: "Invalid 'From URL'. Please enter a URL starting with http://, https://, or * for wildcard.\n\nExample: https://old-site.com/*" };
    }
  } else {
    // Validate regex pattern syntax
    try {
      new RegExp(fromUrl);
    } catch {
      return { error: "Invalid regex pattern in 'From URL'. Please check your syntax.\n\nTest patterns at regex101.com (select Golang flavor for RE2 compatibility)." };
    }
    // Check for RE2-incompatible features
    const re2Issues = checkRe2Compatibility(fromUrl);
    if (re2Issues.length > 0) {
      return {
        error:
          "Your regex uses features not supported by Chrome's RE2 engine:\n\n" +
          re2Issues.map((i) => "  - " + i).join("\n") +
          "\n\nChrome does not support lookaheads, lookbehinds, or word boundaries.\n" +
          "Tip: Use the Golang flavor on regex101.com for RE2-compatible testing.",
      };
    }
  }

  const rule = { name: name.trim(), from: fromUrl, type: isRegex ? "regex" : "wildcard" };
  if (isRegex) rule.regexSubstitution = toUrl;
  else rule.to = toUrl;
  return { rule, from: fromUrl, to: toUrl };
}

async function handleFormSubmit(e) {
  e.preventDefault();

  const built = buildRuleFromInput({
    name: ruleName.value,
    from: ruleFrom.value,
    to: ruleTo.value,
    isRegex: ruleRegex.checked,
  });
  if (built.error) {
    alert(built.error);
    return;
  }
  ruleFrom.value = built.from;
  ruleTo.value = built.to;

  const rule = built.rule;
  if (groupById(activeGroup)) rule.groupId = activeGroup;

  try {
    const res = await msgAddRule(rule);
    if (res?.ok) {
      resetForm();
      showFeedback(saveBtn, "Added!", "#10b981");
      await loadRules();
    } else {
      alert("Failed to add rule: " + (res?.error || "Unknown error"));
    }
  } catch (err) {
    alert("Error saving rule: " + err.message);
  }
}

function showFeedback(btn, text, color) {
  const original = btn.textContent;
  const originalBg = btn.style.background;
  btn.textContent = text;
  btn.style.background = color;
  setTimeout(() => {
    btn.textContent = original;
    btn.style.background = originalBg;
  }, 1500);
}

// === Import/Export ===

async function handleExport() {
  const res = await msgExportRules();
  if (!res?.ok) return;

  const blob = new Blob([JSON.stringify(res.rules, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `resurrector-rules-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);

  showFeedback(exportBtn, "Exported!", "#10b981");
}

function handleImportClick() {
  importFile.click();
}

async function handleImportFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const imported = JSON.parse(text);
    
    let rulesToImport;

    // Check if this is Redirector format (has "redirects" array)
    if (imported.redirects && Array.isArray(imported.redirects)) {
      rulesToImport = convertRedirectorFormat(imported);
      if (!rulesToImport) {
        alert("Failed to convert Redirector format");
        return;
      }
      rulesToImport = rulesToImport.map((r) => ({ ...r, group: REDIRECTOR_IMPORT_TAB }));
    } else if (Array.isArray(imported)) {
      // Native Resurrector format
      rulesToImport = imported;
    } else {
      alert("Invalid format: expected an array of rules or Redirector export");
      return;
    }

    const res = await msgImportRules(rulesToImport);
    if (res?.ok) {
      showFeedback(importBtn, `Imported ${rulesToImport.length}!`, "#10b981");
      await loadRules();
    } else {
      alert("Failed to import: " + (res?.error || "Unknown error"));
    }
  } catch (err) {
    alert("Failed to import: " + err.message);
  }

  // Reset file input
  importFile.value = "";
}

// === Event Listeners ===

function attachEventListeners() {
  // Close button
  closeBtn.addEventListener("click", () => window.close());


  // Master toggle
  masterToggle.addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    await msgSetEnabled(enabled);
  });

  // Form submission
  ruleForm.addEventListener("submit", handleFormSubmit);
  addToggle.addEventListener("click", toggleAddPanel);
  ruleRegex.addEventListener("change", () => {
    addHelp.textContent = ruleRegex.checked ? HELP_REGEX : HELP_WILDCARD;
  });

  // Any activity inside the open tile keeps the label palette open
  for (const type of ["pointermove", "keydown", "focusin"]) {
    rulesListEl.addEventListener(type, (e) => {
      if (openLabelRuleId !== null && e.target.closest?.(".rule-item.label-open")) armLabelIdleTimer();
    });
  }

  // Inline editor: keep each draft in step with its fields; Enter saves, Escape cancels
  rulesListEl.addEventListener("input", (e) => {
    const field = e.target.dataset?.field;
    if (!field || field === "regex") return;
    const id = Number(e.target.closest(".rule-item")?.dataset.ruleId);
    const draft = editingRules.get(id);
    if (!draft) return;
    draft[field] = e.target.value;
    if (draft.error) {
      draft.error = "";
      showEditError(e.target.closest(".rule-item"), "");
    }
  });
  rulesListEl.addEventListener("keydown", (e) => {
    if (!e.target.matches?.(".edit-input")) return;
    const id = Number(e.target.closest(".rule-item").dataset.ruleId);
    if (e.key === "Enter") {
      e.preventDefault();
      saveEdit(id);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      cancelEdit(id);
    }
  });

  // Rules list interactions
  rulesListEl.addEventListener("change", async (e) => {
    if (e.target.dataset.field === "regex") {
      const id = Number(e.target.closest(".rule-item").dataset.ruleId);
      const draft = editingRules.get(id);
      if (draft) draft.isRegex = e.target.checked;
      return;
    }
    if (e.target.type === "checkbox" && e.target.dataset.ruleId) {
      const id = Number(e.target.dataset.ruleId);
      const enabled = e.target.checked;
      const res = await msgToggleRule(id, enabled);
      if (!res?.ok) {
        alert("Failed to toggle rule: " + (res?.error || "Unknown error"));
        // Revert the checkbox state
        e.target.checked = !enabled;
      }
      await loadRules();
    }
  });

  rulesListEl.addEventListener("click", async (e) => {
    const swatch = e.target.closest(".label-swatch");
    if (swatch) {
      chooseLabel(swatch.closest(".rule-item"), swatch.dataset.value);
      return;
    }

    const labelBtn = e.target.closest(".label-btn");
    if (labelBtn) {
      toggleLabelPalette(labelBtn.closest(".rule-item"));
      return;
    }

    const collapseBtn = e.target.closest(".collapse-btn");
    if (collapseBtn) {
      const item = collapseBtn.closest(".rule-item");
      toggleCollapsed(Number(item.dataset.ruleId), item, collapseBtn);
      return;
    }

    const ruleId = e.target.dataset.ruleId;
    if (!ruleId) return;

    if (e.target.classList.contains("edit-btn")) startEdit(Number(ruleId));
    if (e.target.classList.contains("save-edit-btn")) await saveEdit(Number(ruleId));
    if (e.target.classList.contains("cancel-edit-btn")) cancelEdit(Number(ruleId));

    if (e.target.classList.contains("delete-btn")) {
      if (confirm("Delete this rule?")) {
        await msgDeleteRule(Number(ruleId));
        await loadRules();
      }
    }
  });

  // Export/Import
  exportBtn.addEventListener("click", handleExport);
  importBtn.addEventListener("click", handleImportClick);
  importFile.addEventListener("change", handleImportFile);

  // Drag-and-drop reordering
  initDragAndDrop();
  initTabs();
}

// === Settings (gear) ===

const mainView = () => document.getElementById("view-main");
const settingsView = () => document.getElementById("view-settings");
let settingsAnimating = false;

/** Swap between the rules and Settings: the old view slides out, the new one slides in from the side. */
async function showSettings(open) {
  const from = open ? mainView() : settingsView();
  const to = open ? settingsView() : mainView();
  if (settingsAnimating || from.hidden) return; // busy, or already showing that view
  settingsAnimating = true;
  const btn = document.getElementById("settings-btn");
  btn.setAttribute("aria-pressed", String(open));
  const dir = open ? 1 : -1;
  const motion = !prefersReducedMotion();
  if (motion) {
    await from.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-24 * dir}px)` }],
      { duration: 140, easing: "ease-in" }
    ).finished;
  }
  from.hidden = true;
  to.hidden = false;
  window.scrollTo(0, 0);
  document.body.scrollTop = 0;
  if (motion) {
    to.animate(
      [{ opacity: 0, transform: `translateX(${24 * dir}px)` }, { opacity: 1, transform: "none" }],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
    );
  }
  (open ? document.getElementById("settings-back") : btn).focus({ preventScroll: true });
  settingsAnimating = false;
}

async function initSettings() {
  const openTab = document.getElementById("setting-open-tab");
  const alerts = document.getElementById("setting-alerts");

  const settings = await getSettings();
  openTab.checked = settings.openInTab;
  alerts.checked = settings.showRedirectAlerts;
  openTab.addEventListener("change", () => setSetting("openInTab", openTab.checked));
  alerts.addEventListener("change", () => setSetting("showRedirectAlerts", alerts.checked));

  document.getElementById("rate-link").href = REVIEW_URL;
  document.getElementById("original-link").href = ORIGINAL_REDIRECTOR_URL;
  document.getElementById("developer-link").href = DEVELOPER_URL;
  document.getElementById("catslock-link").href = CATS_LOCK_URL;
  document.getElementById("feedback-link").href = FEEDBACK_URL;

  // The gear toggles between the rules and Settings; Back and Escape return to the rules
  document.getElementById("settings-btn").addEventListener("click", () => showSettings(settingsView().hidden));
  document.getElementById("settings-back").addEventListener("click", () => showSettings(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !settingsView().hidden) showSettings(false);
  });
}

// === Drag & Drop ===

let draggedEl = null;
let handleGrabbed = false;

function initDragAndDrop() {
  // Track mousedown on the drag handle to gate drag initiation
  rulesListEl.addEventListener("mousedown", (e) => {
    if (e.target.closest(".drag-handle")) {
      handleGrabbed = true;
      const ruleItem = e.target.closest(".rule-item");
      if (ruleItem) ruleItem.draggable = true;
    }
  });

  document.addEventListener("mouseup", () => {
    handleGrabbed = false;
    rulesListEl.querySelectorAll(".rule-item[draggable]").forEach((el) => {
      el.draggable = false;
    });
  });

  rulesListEl.addEventListener("dragstart", (e) => {
    const ruleItem = e.target.closest(".rule-item");
    if (!ruleItem || !handleGrabbed) {
      e.preventDefault();
      return;
    }
    draggedEl = ruleItem;
    ruleItem.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ruleItem.dataset.ruleId);
  });

  rulesListEl.addEventListener("dragend", () => {
    if (draggedEl) {
      draggedEl.classList.remove("dragging");
      draggedEl.draggable = false;
      draggedEl = null;
    }
    handleGrabbed = false;
    rulesListEl.querySelectorAll(".rule-item.drag-over").forEach((el) =>
      el.classList.remove("drag-over")
    );
  });

  rulesListEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";

    const target = e.target.closest(".rule-item");
    if (!target || target === draggedEl) return;

    rulesListEl.querySelectorAll(".rule-item.drag-over").forEach((el) =>
      el.classList.remove("drag-over")
    );
    target.classList.add("drag-over");

    const rect = target.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    if (e.clientY < midY) {
      rulesListEl.insertBefore(draggedEl, target);
    } else {
      rulesListEl.insertBefore(draggedEl, target.nextSibling);
    }
  });

  rulesListEl.addEventListener("drop", async (e) => {
    e.preventDefault();
    rulesListEl.querySelectorAll(".rule-item.drag-over").forEach((el) =>
      el.classList.remove("drag-over")
    );

    // Only the current tab's rules are on screen: slot their new order into the full list
    const items = rulesListEl.querySelectorAll(".rule-item");
    const visibleIds = [...items].map((el) => Number(el.dataset.ruleId));
    const visible = new Set(visibleIds);
    let next = 0;
    const orderedIds = rules.map((r) => (visible.has(r.id) ? visibleIds[next++] : r.id));

    const res = await msgReorderRules(orderedIds);
    if (res?.ok) {
      await loadRules();
    }
  });
}

// Start
init();
