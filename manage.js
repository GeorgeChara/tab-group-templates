import {
  GROUP_COLORS,
  COLOR_HEX,
  getTemplates,
  setTemplates,
} from "./lib.js";

const app = document.getElementById("app");
const send = (msg) => chrome.runtime.sendMessage(msg);

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function dot(color) {
  const d = el("span", "dot");
  d.style.background = COLOR_HEX[color] || "#888";
  return d;
}

function btn(label, onClick, className = "") {
  const b = el("button", className, label);
  b.addEventListener("click", onClick);
  return b;
}

function tabCount(n) {
  return `${n} tab${n === 1 ? "" : "s"}`;
}

async function render() {
  app.textContent = "";
  const templates = await getTemplates();
  const openGroups = await chrome.tabGroups.query({});
  const openByName = new Map(openGroups.map((g) => [g.title || "", g]));
  const savedNames = new Set(Object.values(templates).map((t) => t.name));

  const unsaved = openGroups.filter((g) => !savedNames.has(g.title || ""));
  if (unsaved.length) {
    app.appendChild(el("h2", "section", "Save an open group"));
    for (const g of unsaved) app.appendChild(await unsavedCard(g));
  }

  app.appendChild(el("h2", "section", "Templates (top to bottom sets the group order)"));
  const ids = Object.keys(templates);
  if (!ids.length) {
    app.appendChild(el("p", "empty", "No templates yet. Create a tab group in Chrome, then save it above."));
    return;
  }
  ids.forEach((id, i) => {
    app.appendChild(templateCard(templates[id], templates, ids, i, openByName));
  });
}

async function unsavedCard(g) {
  const tabs = await chrome.tabs.query({ groupId: g.id });
  const card = el("div", "card");
  const head = el("div", "card-head");
  head.append(dot(g.color), el("span", "name", g.title || "(unnamed)"), el("span", "count", tabCount(tabs.length)));
  card.append(head);
  const actions = el("div", "actions");
  actions.append(btn("Save as template", async () => {
    await send({ type: "saveTemplate", groupId: g.id });
    render();
  }, "primary"));
  card.append(actions);
  return card;
}

function templateCard(tpl, templates, ids, index, openByName) {
  const openGroup = openByName.get(tpl.name);
  const isOpen = !!openGroup;
  const card = el("div", "card");

  const head = el("div", "card-head");

  // Up/down reorder controls define the group order used on reset.
  const order = el("div", "order");
  const up = btn("▲", () => reorder(templates, ids, index, -1), "");
  const down = btn("▼", () => reorder(templates, ids, index, 1), "");
  up.disabled = index === 0;
  down.disabled = index === ids.length - 1;
  order.append(up, down);

  head.append(
    order,
    dot(tpl.color),
    el("span", "name", tpl.name),
    el("span", "count", tabCount(tpl.tabs.length)),
    el("span", isOpen ? "pill open" : "pill", isOpen ? "Open" : "Saved"),
  );
  card.append(head);

  const actions = el("div", "actions");
  if (isOpen) {
    actions.append(btn("Reset now", () => send({ type: "resetTemplate", id: tpl.id }).then(render), "primary"));
    actions.append(btn("Update from tabs", async () => {
      await send({ type: "saveTemplate", groupId: openGroup.id });
      render();
    }));
  }
  actions.append(btn("Edit", () => toggleEdit(card, tpl, templates)));
  actions.append(btn("Delete", async () => {
    if (!confirm(`Delete the "${tpl.name}" template?`)) return;
    delete templates[tpl.id];
    await setTemplates(templates);
    render();
  }, "danger"));
  card.append(actions);

  return card;
}

async function reorder(templates, ids, index, dir) {
  const j = index + dir;
  if (j < 0 || j >= ids.length) return;
  const next = ids.slice();
  [next[index], next[j]] = [next[j], next[index]];
  const reordered = {};
  for (const id of next) reordered[id] = templates[id];
  await setTemplates(reordered);
  render();
}

function toggleEdit(card, tpl, templates) {
  const existing = card.querySelector(".edit");
  if (existing) { existing.remove(); return; }

  const form = el("div", "edit");

  const nameInput = field(form, "Name", "input");
  nameInput.value = tpl.name;

  const colorSelect = field(form, "Colour", "select");
  for (const c of GROUP_COLORS) {
    const opt = el("option", null, c);
    opt.value = c;
    if (c === tpl.color) opt.selected = true;
    colorSelect.appendChild(opt);
  }

  const urls = field(form, "Tab URLs (one per line, in order)", "textarea");
  urls.value = tpl.tabs.join("\n");

  const actions = el("div", "actions");
  actions.append(btn("Save changes", async () => {
    const newName = nameInput.value.trim();
    if (!newName) return;
    const clash = Object.values(templates).find((t) => t.id !== tpl.id && t.name === newName);
    if (clash) { alert("Another template already uses that name."); return; }

    templates[tpl.id] = {
      id: tpl.id,
      name: newName,
      color: colorSelect.value,
      tabs: urls.value.split("\n").map((u) => u.trim()).filter(Boolean),
    };
    await setTemplates(templates);
    render();
  }, "primary"));
  form.append(actions);

  card.append(form);
}

function field(parent, labelText, tag) {
  const label = el("label", null, labelText);
  const input = document.createElement(tag);
  label.appendChild(input);
  parent.appendChild(label);
  return input;
}

render();
