// src/shared/settings.js
// Per-device preferences (not synced: "open in a tab" and alerts are habits of one browser).

export const SETTINGS_KEY = "settings";

export const DEFAULT_SETTINGS = {
  openInTab: false,
  showRedirectAlerts: false,
};

export async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored[SETTINGS_KEY] || {}) };
}

let writeQueue = Promise.resolve();

/** Updates one setting; writes are queued so two quick changes never overwrite each other. */
export function setSetting(key, value) {
  const run = async () => {
    const settings = await getSettings();
    settings[key] = value;
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    return settings;
  };
  writeQueue = writeQueue.then(run, run);
  return writeQueue;
}
