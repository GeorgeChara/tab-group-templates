import {
  normalizeUrl,
  isSavableUrl,
  getTemplates,
  setTemplates,
} from "./lib.js";

// Service worker. Clicking the toolbar icon resets every open tab group to its
// saved template and orders the groups. It never creates groups.

// Run operations one at a time so overlapping triggers cannot race.
let queue = Promise.resolve();
function serialize(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// Toolbar click: reset all open groups.
chrome.action.onClicked.addListener(() => serialize(resetAll));

async function resetAll() {
  const templates = Object.values(await getTemplates());

  let resetCount = 0;
  for (const tpl of templates) {
    const groups = await findGroupsByName(tpl.name);
    if (groups.length) {
      await applyTemplate(tpl.id);
      resetCount++;
    }
  }

  // Move each open group to the far left, in template order.
  for (const tpl of [...templates].reverse()) {
    const groups = await findGroupsByName(tpl.name);
    if (groups[0]) await chrome.tabGroups.move(groups[0].id, { index: 0 });
  }

  if (resetCount) await flashBadge();
}

async function flashBadge() {
  await chrome.action.setBadgeBackgroundColor({ color: "#188038" });
  await chrome.action.setBadgeText({ text: "✓" });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 1500);
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  serialize(() => handle(msg))
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
  return true;
});

async function handle(msg) {
  switch (msg.type) {
    case "saveTemplate":
      return saveTemplate(msg.groupId);
    case "resetTemplate":
      return applyTemplate(msg.id);
    default:
      throw new Error("Unknown message: " + msg.type);
  }
}

async function saveTemplate(groupId) {
  const group = await chrome.tabGroups.get(groupId);
  const tabs = (await chrome.tabs.query({ groupId })).sort((a, b) => a.index - b.index);
  const urls = tabs.map((t) => t.url).filter(isSavableUrl);

  const name = group.title || "Untitled";
  const templates = await getTemplates();
  const existing = Object.values(templates).find((t) => t.name === name);
  const id = existing ? existing.id : crypto.randomUUID();

  templates[id] = { id, name, color: group.color, tabs: urls };
  await setTemplates(templates);
  return { id };
}

// Reset one open group to its template.
async function applyTemplate(id) {
  const templates = await getTemplates();
  const tpl = templates[id];
  if (!tpl) throw new Error("Template not found");

  const groups = await findGroupsByName(tpl.name);
  // Do nothing if the group is not open.
  if (groups.length === 0) return { noGroup: true };

  const groupId = groups[0].id;
  const windowId = groups[0].windowId;

  // Merge any duplicate same-named groups into the first.
  for (const extra of groups.slice(1)) {
    const extraTabs = await chrome.tabs.query({ groupId: extra.id });
    const ids = extraTabs.map((t) => t.id);
    if (ids.length) await chrome.tabs.group({ groupId, tabIds: ids });
  }

  // Match kept tabs by id, since a new tab reports an empty url while loading.
  const tabs = (await chrome.tabs.query({ groupId })).sort((a, b) => a.index - b.index);
  const wanted = tpl.tabs.map(normalizeUrl);
  const keptIds = new Set();
  const orderedIds = [];

  for (let i = 0; i < tpl.tabs.length; i++) {
    const match = tabs.find(
      (t) => !keptIds.has(t.id) && normalizeUrl(t.url) === wanted[i],
    );
    if (match) {
      keptIds.add(match.id);
      orderedIds.push(match.id);
    } else {
      const t = await chrome.tabs.create({ url: tpl.tabs[i], windowId, active: false });
      await chrome.tabs.group({ groupId, tabIds: t.id });
      keptIds.add(t.id);
      orderedIds.push(t.id);
    }
  }

  const closeIds = tabs.map((t) => t.id).filter((tid) => !keptIds.has(tid));
  if (closeIds.length) await chrome.tabs.remove(closeIds);

  const current = await chrome.tabs.query({ groupId });
  const base = Math.min(...current.map((t) => t.index));
  for (let i = 0; i < orderedIds.length; i++) {
    await chrome.tabs.move(orderedIds[i], { index: base + i });
  }

  await chrome.tabGroups.update(groupId, { title: tpl.name, color: tpl.color });
  return {};
}

// Match groups by title in JS; the {title} query missed some.
async function findGroupsByName(name) {
  const groups = await chrome.tabGroups.query({});
  return groups.filter((g) => (g.title || "") === name);
}

// Right-click the icon: manage, save, or reset one group.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "manage", title: "Manage templates…", contexts: ["action"] });
  chrome.contextMenus.create({ id: "save-current", title: "Save this tab's group as template", contexts: ["action"] });
  chrome.contextMenus.create({ id: "reset-current", title: "Reset this tab's group to template", contexts: ["action", "page"] });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  serialize(async () => {
    if (info.menuItemId === "manage") {
      await chrome.runtime.openOptionsPage();
      return;
    }
    if (!tab || tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) return;

    if (info.menuItemId === "save-current") {
      await saveTemplate(tab.groupId);
    } else if (info.menuItemId === "reset-current") {
      const group = await chrome.tabGroups.get(tab.groupId);
      const templates = await getTemplates();
      const tpl = Object.values(templates).find((t) => t.name === group.title);
      if (tpl) await applyTemplate(tpl.id);
    }
  });
});
