// src/background/alerts.js
// "Show redirect alerts": when one of our rules redirects a request, show a small notice in the
// top-right corner of the page (rule name + a green check). Several redirects stack in one list.

import { getRules, getGroups, getEnabled, isRuleActive } from "../shared/storage.js";
import { SETTINGS_KEY, getSettings } from "../shared/settings.js";

// ---- Which of our rules caused a redirect? ----

/** Chrome's urlFilter syntax (*, ^, |, ||) as a RegExp. Case-insensitive, like DNR's default. */
function urlFilterToRegExp(filter) {
  let s = filter;
  let prefix = "";
  let suffix = "";
  if (s.startsWith("||")) {
    prefix = "^[a-z][a-z0-9+.-]*:\\/\\/([^/?#]*\\.)?";
    s = s.slice(2);
  } else if (s.startsWith("|")) {
    prefix = "^";
    s = s.slice(1);
  }
  if (s.endsWith("|")) {
    suffix = "$";
    s = s.slice(0, -1);
  }
  const body = s
    .replace(/[.+?${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\^/g, "(?:[^\\w\\-.%]|$)");
  return new RegExp(prefix + body + suffix, "i");
}

const sameUrl = (a, b) => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return a === b;
  }
};

/**
 * A rule's RE2 pattern as a JS RegExp (case-insensitive, like DNR). Covers the RE2-only syntax
 * people actually use: (?P<name>...) groups and leading flags like (?i) or (?s). Throws on the rest.
 */
function re2ToJsRegExp(pattern) {
  let source = pattern.replace(/\(\?P</g, "(?<");
  let flags = "i";
  const lead = /^\(\?([imsU]+)\)/.exec(source);
  if (lead) {
    source = source.slice(lead[0].length);
    if (lead[1].includes("s")) flags += "s";
    if (lead[1].includes("m")) flags += "m";
  }
  return new RegExp(source, flags);
}

/** What Chrome would turn `url` into under this rule, or null when the rule does not match it. */
function expectedTarget(rule, url) {
  try {
    if (rule.type === "regex") {
      const m = re2ToJsRegExp(rule.from).exec(url);
      if (!m) return null;
      const replaced = (rule.regexSubstitution || rule.to || "").replace(/\\(\d)/g, (_, n) => m[Number(n)] ?? "");
      // Only the matched part is replaced, the rest of the URL stays
      return url.slice(0, m.index) + replaced + url.slice(m.index + m[0].length);
    }
    return urlFilterToRegExp(rule.from).test(url) ? rule.to : null;
  } catch {
    return null;
  }
}

/** Find the rule behind a redirect: exact outcome first, then any rule that matches the source URL. */
export function findRuleForRedirect(rules, fromUrl, toUrl) {
  let looseMatch = null;
  for (const rule of rules) {
    const target = expectedTarget(rule, fromUrl);
    if (target === null) continue;
    if (sameUrl(target, toUrl)) return rule;
    looseMatch ||= rule;
  }
  return looseMatch;
}

// ---- Collect redirects per tab, then show them once the page is there ----

const pending = new Map(); // tabId -> [{ name, from, to }]
const flushTimers = new Map();

async function activeRules() {
  const [rules, groups, enabled] = await Promise.all([getRules(), getGroups(), getEnabled()]);
  return enabled ? rules.filter((r) => r.enabled !== false && isRuleActive(r, groups)) : [];
}

async function onRedirect(details) {
  if (details.tabId < 0) return;
  const { showRedirectAlerts } = await getSettings();
  if (!showRedirectAlerts) return;

  const rule = findRuleForRedirect(await activeRules(), details.url, details.redirectUrl);
  if (!rule) return; // an ordinary server redirect, not ours

  const isPage = details.type === "main_frame";
  let list = pending.get(details.tabId) || [];
  // A new page load replaces page redirects still queued for this tab (e.g. a search Chrome prefetched
  // while you typed), except earlier hops of this same redirect chain.
  if (isPage) list = list.filter((item) => !item.page || item.to === details.url);
  // Chrome can preload a page and then load it again: one redirect, one notice
  if (!list.some((item) => item.from === details.url && item.to === details.redirectUrl)) {
    list.push({ name: rule.name || "Redirect rule", from: details.url, to: details.redirectUrl, page: isPage });
  }
  pending.set(details.tabId, list);

  // A redirected page load is shown once the new page has loaded (see tabs.onUpdated below);
  // redirects of images, scripts and so on inside a loaded page are shown right away.
  if (!isPage) scheduleFlush(details.tabId);
}

function scheduleFlush(tabId) {
  clearTimeout(flushTimers.get(tabId));
  flushTimers.set(
    tabId,
    setTimeout(async () => {
      flushTimers.delete(tabId);
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab.status === "complete") flush(tabId);
      } catch {
        pending.delete(tabId);
      }
    }, 250)
  );
}

async function flush(tabId) {
  const items = pending.get(tabId);
  if (!items?.length) return;
  pending.delete(tabId);
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: renderRedirectToasts, args: [items] });
  } catch {
    // Pages we cannot script (chrome://, the Web Store, error pages) just don't get a notice
  }
}

export function initRedirectAlerts() {
  chrome.webRequest.onBeforeRedirect.addListener(onRedirect, { urls: ["<all_urls>"] });
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status === "complete") flush(tabId);
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    pending.delete(tabId);
    clearTimeout(flushTimers.get(tabId));
    flushTimers.delete(tabId);
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    // Switching alerts off drops anything still waiting to be shown
    if (areaName === "local" && changes[SETTINGS_KEY] && changes[SETTINGS_KEY].newValue?.showRedirectAlerts === false) {
      pending.clear();
    }
  });
}

// ---- The notice itself (runs inside the page; must stay self-contained) ----

export function renderRedirectToasts(items) {
  const HOST_ID = "resurrector-redirect-alerts";
  const SHOW_MS = 5000;
  const FADE_MS = 300;

  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = "all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;pointer-events:none;";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        .stack { display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
                 font: 13px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .toast { display: flex; align-items: center; gap: 10px; box-sizing: border-box; width: 300px; max-height: 90px;
                 padding: 10px 14px; overflow: hidden; background: #fff; color: #1f2937;
                 border: 1px solid #e2e8f0; border-radius: 10px;
                 box-shadow: 0 6px 20px rgba(15, 23, 42, .18), 0 1px 3px rgba(15, 23, 42, .12);
                 opacity: 0; transform: translateX(18px);
                 transition: opacity ${FADE_MS}ms ease, transform ${FADE_MS}ms ease, max-height ${FADE_MS}ms ease,
                             padding ${FADE_MS}ms ease, margin ${FADE_MS}ms ease, border-width ${FADE_MS}ms ease; }
        .toast.in { opacity: 1; transform: none; }
        .toast.out { opacity: 0; }
        .toast.gone { max-height: 0; padding-top: 0; padding-bottom: 0; border-width: 0; margin-bottom: -8px; }
        .check { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%;
                 background: #10b981; color: #fff; }
        .text { min-width: 0; }
        .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .detail { color: #6b7280; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        @media (prefers-reduced-motion: reduce) { .toast { transition: none; } }
      </style>
      <div class="stack"></div>`;
    (document.body || document.documentElement).appendChild(host);
  }
  const stack = host.shadowRoot.querySelector(".stack");

  const hostOf = (u) => {
    try {
      return new URL(u).host;
    } catch {
      return u;
    }
  };

  for (const item of items) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");

    const check = document.createElement("span");
    check.className = "check";
    check.innerHTML =
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

    const text = document.createElement("span");
    text.className = "text";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = item.name;
    const detail = document.createElement("div");
    detail.className = "detail";
    detail.textContent = `Redirected to ${hostOf(item.to)}`;
    text.append(name, detail);

    toast.append(check, text);
    stack.appendChild(toast);
    requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add("in")));

    // Each notice lives 5 seconds, fades, then collapses so the ones below move up
    setTimeout(() => {
      toast.classList.add("out");
      setTimeout(() => {
        toast.classList.add("gone");
        setTimeout(() => {
          toast.remove();
          if (!stack.children.length) host.remove();
        }, FADE_MS + 20);
      }, FADE_MS);
    }, SHOW_MS);
  }
}
