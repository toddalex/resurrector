// src/shared/storage.js
// Storage and DNR rule management for Resurrector

export const RULES_KEY = "rules";
export const GROUPS_KEY = "groups";
const NEXT_ID_KEY = "nextRuleId";
const ENABLED_KEY = "extensionEnabled";

// ---- Rule storage (chrome.storage.sync for cross-device sync) ----
export async function getRules() {
  const { [RULES_KEY]: rules = [] } = await chrome.storage.sync.get(RULES_KEY);
  return rules;
}

export async function setRules(rules) {
  try {
    await chrome.storage.sync.set({ [RULES_KEY]: Array.isArray(rules) ? rules : [] });
  } catch (e) {
    if (e.message?.includes("QUOTA")) {
      throw new Error(
        "Sync storage quota exceeded — too many rules to sync across devices. " +
        "Chrome allows ~8 KB of synced rule data (~40 average rules). " +
        "Remove unused rules or export a backup first."
      );
    }
    throw e;
  }
}

// ---- Tab (group) storage: [{ id, name, enabled }], rules reference a tab by groupId ----
export async function getGroups() {
  const { [GROUPS_KEY]: groups = [] } = await chrome.storage.sync.get(GROUPS_KEY);
  return Array.isArray(groups) ? groups : [];
}

export async function setGroups(groups) {
  try {
    await chrome.storage.sync.set({ [GROUPS_KEY]: groups });
  } catch (e) {
    if (e.message?.includes("QUOTA")) {
      throw new Error("Sync storage quota exceeded — remove unused tabs or rules.");
    }
    throw e;
  }
}

export function newGroupId() {
  return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** A rule redirects only when it and its tab (if it has one) are both enabled. */
export function isRuleActive(rule, groups) {
  if (rule.enabled === false) return false;
  if (!rule.groupId) return true;
  const group = groups.find((g) => g.id === rule.groupId);
  return !group || group.enabled !== false;
}

export async function getNextRuleId() {
  const { [NEXT_ID_KEY]: nextRuleId = 1 } = await chrome.storage.sync.get(NEXT_ID_KEY);
  await chrome.storage.sync.set({ [NEXT_ID_KEY]: nextRuleId + 1 });
  return nextRuleId;
}

// ---- Extension enabled state (local — per-device preference) ----
export async function getEnabled() {
  const { [ENABLED_KEY]: enabled = true } = await chrome.storage.local.get(ENABLED_KEY);
  return enabled;
}

export async function setEnabled(enabled) {
  await chrome.storage.local.set({ [ENABLED_KEY]: !!enabled });
}

// ---- One-time migration from local to sync (v1.1.x → v1.2.0) ----
export async function migrateLocalToSync() {
  const { [RULES_KEY]: syncRules } = await chrome.storage.sync.get(RULES_KEY);
  if (syncRules !== undefined) {
    return false;
  }

  const localData = await chrome.storage.local.get([RULES_KEY, NEXT_ID_KEY]);
  const localRules = localData[RULES_KEY];
  const localNextId = localData[NEXT_ID_KEY];

  if (!localRules || localRules.length === 0) {
    return false;
  }

  const syncPayload = { [RULES_KEY]: localRules };
  if (localNextId !== undefined) {
    syncPayload[NEXT_ID_KEY] = localNextId;
  }

  await chrome.storage.sync.set(syncPayload);
  return true;
}

// ---- Map internal rule to DNR rule (MV3) ----
/**
 * Turn named groups (?P<name>...) and (?<name>...) into plain (...) groups. Chrome accepts named
 * groups but then never redirects with them. Numbering is unchanged, so \1 still means the same group.
 */
export function unnameGroups(pattern) {
  return pattern.replace(/(\\*)\(\?P?<([A-Za-z_]\w*)>/g, (m, slashes) =>
    slashes.length % 2 ? m : slashes + "(");
}

export function toDnrRule(internalRule) {
  const resourceTypes = internalRule.resourceTypes?.length
    ? internalRule.resourceTypes
    : [
        "main_frame",
        "sub_frame",
        "xmlhttprequest",
        "script",
        "image",
        "stylesheet",
        "font",
        "object",
        "ping",
        "other",
      ];

  const condition = { resourceTypes };

  if (internalRule.type === "regex") {
    condition.regexFilter = unnameGroups(internalRule.from);
  } else {
    // Convert wildcard pattern to urlFilter
    condition.urlFilter = internalRule.from;
  }

  const action = { type: "redirect" };
  if (internalRule.type === "regex" && internalRule.regexSubstitution) {
    action.redirect = { regexSubstitution: internalRule.regexSubstitution };
  } else {
    action.redirect = { url: internalRule.to };
  }

  return {
    id: internalRule.id,
    priority: internalRule.priority || 1,
    condition,
    action,
  };
}

// ---- RE2 unsupported syntax detection ----
const RE2_UNSUPPORTED = [
  { pattern: /\(\?=/, label: "positive lookahead (?=...)" },
  { pattern: /\(\?!/, label: "negative lookahead (?!...)" },
  { pattern: /\(\?<=/, label: "positive lookbehind (?<=...)" },
  { pattern: /\(\?<!/, label: "negative lookbehind (?<!...)" },
];

export function checkRe2Compatibility(pattern) {
  const issues = [];
  for (const { pattern: re, label } of RE2_UNSUPPORTED) {
    if (re.test(pattern)) {
      issues.push(label);
    }
  }
  return issues;
}

/**
 * Ask Chrome whether it accepts this regex (RE2, case-insensitive like our rules).
 * Returns null when it does, else a short reason. Lookarounds get a named hint.
 */
export async function checkRegexWithChrome(pattern) {
  const isRegexSupported = globalThis.chrome?.declarativeNetRequest?.isRegexSupported;
  if (!isRegexSupported) return null; // nothing to ask; Chrome still has the final say on save
  let result;
  try {
    result = await chrome.declarativeNetRequest.isRegexSupported({ regex: pattern, isCaseSensitive: false });
  } catch {
    return null;
  }
  if (result?.isSupported) return null;
  const re2Issues = checkRe2Compatibility(pattern);
  if (re2Issues.length > 0) {
    return "Unsupported RE2 syntax: " + re2Issues.join(", ") +
      ". Chrome uses RE2, which does not support lookaheads or lookbehinds";
  }
  if (result?.reason === "memoryLimitExceeded") {
    return "Regex is too complex for Chrome (memory limit exceeded). Try a simpler pattern";
  }
  return "Invalid regex pattern in From URL";
}

/** validateRule plus Chrome's own regex check. Use this when saving a rule. */
export async function validateRuleWithChrome(rule) {
  const errors = validateRule(rule);
  if (rule.type === "regex" && rule.from?.trim()) {
    const regexError = await checkRegexWithChrome(rule.from);
    if (regexError) errors.push(regexError);
  }
  return errors;
}

// ---- Validate a DNR rule before registering ----
export function validateRule(rule) {
  const errors = [];

  if (!rule.from || !rule.from.trim()) {
    errors.push("From URL is required");
  }

  if (rule.type === "regex") {
    if (!rule.regexSubstitution || !rule.regexSubstitution.trim()) {
      errors.push("To URL (regex substitution) is required");
    }
  } else {
    if (!rule.to || !rule.to.trim()) {
      errors.push("To URL is required");
    }
    try {
      new URL(rule.to);
    } catch {
      errors.push("To URL must be a valid absolute URL (e.g. https://example.com)");
    }
  }

  return errors;
}

// ---- Rebuild DNR rules from storage ----
export async function rebuildDnrFromStorage() {
  const [rules, groups, enabled] = await Promise.all([getRules(), getGroups(), getEnabled()]);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  let addRules = [];
  const failedRules = [];

  if (enabled) {
    const activeRules = rules.filter((r) => isRuleActive(r, groups));
    for (const r of activeRules) {
      const errors = validateRule(r);
      if (errors.length === 0) {
        addRules.push(toDnrRule(r));
      } else {
        failedRules.push({ id: r.id, name: r.name, errors });
      }
    }
  }

  // Try adding all valid rules at once
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules,
    });
  } catch (e) {
    // If batch fails, fall back to adding rules one by one
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules: [],
    });

    for (const dnrRule of addRules) {
      try {
        await chrome.declarativeNetRequest.updateDynamicRules({
          removeRuleIds: [],
          addRules: [dnrRule],
        });
      } catch {
        const srcRule = rules.find((r) => r.id === dnrRule.id);
        failedRules.push({
          id: dnrRule.id,
          name: srcRule?.name,
          errors: ["Chrome rejected this rule — check the URL pattern"],
        });
      }
    }
  }

  return { active: addRules.length - failedRules.length, failed: failedRules };
}

// ---- Messaging helpers for UI ----
export async function msgListRules() {
  return chrome.runtime.sendMessage({ type: "LIST_RULES" });
}

export async function msgAddRule(rule) {
  return chrome.runtime.sendMessage({ type: "ADD_RULE", rule });
}

export async function msgUpdateRule(rule) {
  return chrome.runtime.sendMessage({ type: "UPDATE_RULE", rule });
}

export async function msgDeleteRule(id) {
  return chrome.runtime.sendMessage({ type: "DELETE_RULE", id });
}

export async function msgToggleRule(id, enabled) {
  return chrome.runtime.sendMessage({ type: "TOGGLE_RULE", id, enabled });
}

export async function msgExportRules() {
  return chrome.runtime.sendMessage({ type: "EXPORT_RULES" });
}

export async function msgImportRules(rules) {
  return chrome.runtime.sendMessage({ type: "IMPORT_RULES", rules });
}

export async function msgReorderRules(orderedIds) {
  return chrome.runtime.sendMessage({ type: "REORDER_RULES", orderedIds });
}

export async function msgCreateGroup(name) {
  return chrome.runtime.sendMessage({ type: "CREATE_GROUP", name });
}

export async function msgUpdateGroup(group) {
  return chrome.runtime.sendMessage({ type: "UPDATE_GROUP", group });
}

export async function msgDeleteGroup(id) {
  return chrome.runtime.sendMessage({ type: "DELETE_GROUP", id });
}

export async function msgSetLabel(id, label) {
  return chrome.runtime.sendMessage({ type: "SET_LABEL", id, label });
}

export async function msgMoveRule(ruleId, groupId) {
  return chrome.runtime.sendMessage({ type: "MOVE_RULE", ruleId, groupId });
}

export async function msgGetEnabled() {
  return chrome.runtime.sendMessage({ type: "GET_ENABLED" });
}

export async function msgSetEnabled(enabled) {
  return chrome.runtime.sendMessage({ type: "SET_ENABLED", enabled });
}

export async function msgSyncIcon() {
  return chrome.runtime.sendMessage({ type: "SYNC_ICON" });
}
