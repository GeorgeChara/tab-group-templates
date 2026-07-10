// Shared helpers.

export const GROUP_COLORS = [
  "grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange",
];

// Approximate hex for each Chrome tab-group colour, for UI swatches.
export const COLOR_HEX = {
  grey: "#5f6368",
  blue: "#1a73e8",
  red: "#d93025",
  yellow: "#f9ab00",
  green: "#188038",
  pink: "#d01884",
  purple: "#a142f4",
  cyan: "#007b83",
  orange: "#fa903e",
};

// Match on origin + pathname; ignore query params and fragments so that
// e.g. Jira boards that append filter params still count as "the same" tab.
export function normalizeUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    return u.origin + path;
  } catch {
    return (url || "").trim();
  }
}

export function isSavableUrl(url) {
  if (!url) return false;
  if (url === "about:blank") return false;
  if (url.startsWith("chrome://newtab")) return false;
  return true;
}

export async function getTemplates() {
  const { templates } = await chrome.storage.sync.get("templates");
  return templates || {};
}

export async function setTemplates(templates) {
  await chrome.storage.sync.set({ templates });
}
