import { VERSION } from "../version.js";

// True when this page's files are newer than the running extension: the folder was updated
// but KeyBit was not reloaded, so the background still runs the old code.
export function needsReload() {
  try { return VERSION !== chrome.runtime.getManifest().version; } catch { return false; }
}
// A banner with a one-click reload. Reloading restarts KeyBit's background, so the vault locks.
export function showReloadBanner(container) {
  if (!needsReload() || container.querySelector(".update-banner")) return false;
  const reload = element("button", { type: "button", className: "primary-button", id: "update-reload" }, "Reload KeyBit");
  reload.addEventListener("click", () => chrome.runtime.reload());
  container.prepend(element("div", { className: "update-banner", id: "update-banner", role: "alert" },
    element("p", {}, element("strong", {}, "Finish updating KeyBit. "),
      `Version ${VERSION} is installed, but ${chrome.runtime.getManifest().version} is still running. Reload once to finish. Your logins are safe; you will unlock again.`),
    reload));
  return true;
}
/** Elements matching a selector, as an array (page code looks them up by known selectors). @returns {any[]} */
export function all(selector, root = document) { return [...root.querySelectorAll(selector)]; }
export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== false && value != null) node.setAttribute(name === "className" ? "class" : name, value === true ? "" : String(value));
  }
  for (const child of children.flat()) if (child != null) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
let toastTimer;
const toastQueue = [];
// The toast is a manual popover so it paints in the top layer — visible even above dialogs.
// Messages queue so a fast second notice isn't lost; successes fade after 4s, errors stay
// until dismissed. A toast may carry one action button ({ label, run }) — e.g. Undo.
function showToast() {
  const node = /** @type {HTMLElement} */ (document.querySelector("#message"));
  const item = toastQueue[0];
  if (!node || !item) return;
  node.replaceChildren(item.text);
  if (item.action) {
    const button = element("button", { type: "button", className: "toast-action" }, item.action.label);
    button.addEventListener("click", event => { event.stopPropagation(); dismissToast(); void item.action.run(); });
    node.append(button);
  }
  node.classList.toggle("error", item.error);
  node.hidden = false;
  if (node.popover != null) {
    if (node.matches(":popover-open")) node.hidePopover();
    try { node.showPopover(); } catch { /* Element hidden or detached. */ }
  }
  node.onclick = dismissToast;
  if (!item.error) toastTimer = setTimeout(dismissToast, 4000);
}
function dismissToast() {
  clearTimeout(toastTimer);
  toastQueue.shift();
  if (toastQueue.length) { showToast(); return; }
  const node = /** @type {HTMLElement} */ (document.querySelector("#message"));
  if (node) {
    node.hidden = true; node.classList.remove("error");
    if (node.popover != null && node.matches(":popover-open")) node.hidePopover();
  }
}
export function announce(text, error = false, action = null) {
  if (!document.querySelector("#message")) return;
  if (!text) { toastQueue.length = 0; dismissToast(); return; }
  toastQueue.push({ text, error, action });
  if (toastQueue.length === 1) showToast();
}
export async function openPage(path) { await chrome.tabs.create({ url: chrome.runtime.getURL(path) }); }
export function clearFields(container) {
  for (const input of container.querySelectorAll("input, textarea")) if (!["checkbox", "button"].includes(input.type)) input.value = "";
}
export async function copyText(value) {
  try { await navigator.clipboard.writeText(value); }
  catch { throw new Error("Could not copy. Keep this window focused and try again."); }
}
let clearTimer = 0;
// A copied secret wipes itself from the clipboard after 30 seconds — but only if the clipboard still
// holds what KeyBit put there, which needs the optional clipboardRead permission. The clear is armed
// in a background offscreen document, so it fires even after this page closes. Returns whether
// clearing is armed so callers can phrase their confirmation honestly.
export async function copySecret(value, ms = 30000) {
  await copyText(value);
  clearTimeout(clearTimer);
  const granted = await chrome.permissions.contains({ permissions: ["clipboardRead"] }).catch(() => false);
  if (!granted && !localStorage.getItem("keybit-clipboard-denied")) {
    try {
      // A browser context that cannot show the prompt may never resolve the request; move on anyway.
      const answer = await Promise.race([chrome.permissions.request({ permissions: ["clipboardRead"] }), new Promise(resolve => setTimeout(() => resolve(null), 4000))]);
      if (answer === false) localStorage.setItem("keybit-clipboard-denied", "1");
    } catch { /* The permission prompt is unavailable; clearing below will just fail. */ }
  }
  const armed = await chrome.permissions.contains({ permissions: ["clipboardRead"] }).catch(() => false);
  if (!armed) return false;
  const sent = await chrome.runtime.sendMessage({ type: "CLIPBOARD_ARM", value, ms }).then(response => response?.ok !== false).catch(() => false);
  if (!sent) clearTimer = setTimeout(async () => { // Fallback while this page is still open.
    try {
      if (await navigator.clipboard.readText() === value) { await navigator.clipboard.writeText(""); announce("Clipboard cleared."); }
    } catch { /* Permission lost or clipboard unavailable: leave it alone. */ }
  }, ms);
  return true;
}
// A site tile: the site's favicon from Chrome's local cache when a page address is known
// (the "favicon" permission; no network), otherwise the first letter of the project folder
// or host on a tone derived from the whole label. Chrome supplies a lettered icon of its
// own for sites with no cached favicon, so the letter remains as the load/error fallback.
export function siteTile(label, className = "", pageUrl = null) {
  const clean = String(label ?? "").replace(/^www\./, "");
  let hash = 0;
  for (const character of clean) hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  const letter = [...(clean.split("/")[1] || clean)][0]?.toLocaleUpperCase() || "•";
  const tile = element("span", { className: `tile tone-${hash % 8} ${className}`.trim(), "aria-hidden": "true", title: clean || undefined }, letter);
  if (pageUrl) {
    const favicon = element("img", { className: "favicon", alt: "", src: `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=32` });
    favicon.addEventListener("load", () => tile.classList.add("has-icon"));
    favicon.addEventListener("error", () => favicon.remove());
    tile.append(favicon);
  }
  return tile;
}
const ICONS = {
  key: '<circle cx="8" cy="16" r="4"/><path d="M10.8 13.2 20 4M16 8l3 3M14 10l2 2"/>',
  refresh: '<path d="M20 11.9a8 8 0 1 0-2.3 5.7"/><path d="M20 4.9v7h-7"/>',
  copy: '<rect x="8.5" y="9" width="11" height="11" rx="2"/><path d="M4.5 15V6a2 2 0 0 1 2-2h9"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  edit: '<path d="M5 19h14"/><path d="M15 4.5l4.5 4.5L9 19.5H4.5V15z"/>',
  fill: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  eye: '<path d="M4 12s2.9-7 8-7 8 7 8 7-2.9 7-8 7-8-7-8-7z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 2M9 4h6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  undo: '<path d="M9 14.5 4 9.5l5-5"/><path d="M4 9.5h11a5 5 0 0 1 0 10h-3"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  list: '<path d="M8 4h13M8 12h13M8 20h13M3 4h.01M3 12h.01M3 20h.01"/>',
  archive: '<rect x="4" y="4" width="16" height="5" rx="1"/><path d="M6 9v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9M10 13h4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  close: '<path d="M4 4l16 16M20 4 4 20"/>',
  back: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  note: '<path d="M4 3h11l5 5v13H4z"/><path d="M15 3v5h5M8 13h8M8 17h6"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  star: '<path d="m12 3.4 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 10l6.2-.9z"/>',
  alert: '<path d="M12 4 3 20h18z"/><path d="M12 10v4M12 17h.01"/>',
  trash: '<path d="M4 5h16M9 5V3h6v2M6 5v15a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V5"/><path d="M10 10v7M14 10v7"/>',
  card: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M7 15h3"/>',
  id: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M5.5 15.5a3.5 3.5 0 0 1 7 0M14 9h4M14 13h4"/>'
};
// Inline SVG icons are built from fixed markup above, never from user data.
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name];
  return svg;
}
export function iconButton(name, label, attributes = {}) {
  return element("button", { type: "button", className: "icon-button", title: label, "aria-label": label, ...attributes }, icon(name));
}
// An eye button that reveals a password input while pressed on.
export function revealButton(input, attributes = {}) {
  const reveal = iconButton("eye", "Show password", { "aria-pressed": "false", ...attributes });
  reveal.addEventListener("click", () => {
    const shown = reveal.getAttribute("aria-pressed") !== "true";
    reveal.setAttribute("aria-pressed", String(shown));
    input.type = shown ? "text" : "password";
    const label = shown ? "Hide password" : "Show password";
    reveal.title = label; reveal.setAttribute("aria-label", label);
  });
  return reveal;
}
// Wraps an existing password input with an in-field action button (used for static markup).
export function passwordField(input, ...actions) {
  const wrap = element("div", { className: "password-field" });
  input.replaceWith(wrap);
  wrap.append(input, element("span", { className: "field-actions" }, ...actions));
  return wrap;
}
// "just now", "5 min ago", "3 days ago": short, for last-used hints.
export function relativeTime(time, now = Date.now()) {
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} day${days === 1 ? "" : "s"} ago` : new Date(time).toLocaleDateString();
}

// Instant styled tooltips for every element with a `title`. The browser's own tooltip is
// slow (~1s hover) and unstyled; this shows a small pill after a beat and uses a popover so
// it paints in the top layer — above modal dialogs too. The title is parked in data-tip
// while hovering so the native tooltip never stacks on ours.
let tipEl = null, tipFor = null, tipTimer = 0;
function hideTip() {
  clearTimeout(tipTimer);
  if (tipFor?.dataset.tip != null) { tipFor.title = tipFor.dataset.tip; delete tipFor.dataset.tip; }
  tipFor = null;
  if (tipEl?.matches(":popover-open")) tipEl.hidePopover();
}
function showTip(target) {
  const text = target.dataset.tip ?? target.title;
  if (!text || !target.isConnected) return;
  tipEl ??= element("div", { className: "tip", popover: "manual", role: "tooltip", "aria-hidden": "true" });
  if (!tipEl.isConnected) document.body.append(tipEl);
  tipEl.textContent = text;
  tipEl.showPopover();
  const rect = target.getBoundingClientRect();
  const { width, height } = tipEl.getBoundingClientRect();
  const left = Math.max(6, Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 6));
  const top = rect.bottom + 7 + height > innerHeight - 4 ? rect.top - height - 7 : rect.bottom + 7;
  Object.assign(tipEl.style, { left: `${left}px`, top: `${Math.max(4, top)}px` });
}
function armTip(target, delay) {
  if (target === tipFor) return;
  hideTip();
  tipFor = target;
  // Park the title right away so the native tooltip never fires underneath ours.
  if (target.title) { target.dataset.tip = target.title; target.removeAttribute("title"); }
  tipTimer = setTimeout(() => { if (tipFor === target) showTip(target); }, delay);
}
if (typeof document !== "undefined") {
  // Clicking the dimmed backdrop closes any .modal dialog — the dialog element is the event
  // target for backdrop clicks, while clicks inside land on its children. Require the press
  // to also start on the backdrop so selecting text that ends outside can't dismiss it.
  let backdropDown = null;
  document.addEventListener("pointerdown", event => {
    backdropDown = event.target instanceof HTMLDialogElement && event.target.classList.contains("modal") ? event.target : null;
  });
  document.addEventListener("click", event => {
    if (backdropDown && event.target === backdropDown) backdropDown.close();
    backdropDown = null;
  });
  document.addEventListener("pointerover", event => {
    const target = event.target instanceof Element ? event.target.closest("[title], [data-tip]") : null;
    if (target) armTip(target, 220); else hideTip();
  });
  document.addEventListener("pointerdown", hideTip, true);
  document.addEventListener("pointerout", event => { if (!event.relatedTarget) hideTip(); });
  document.addEventListener("focusin", event => {
    const target = event.target instanceof Element ? event.target.closest("[title], [data-tip]") : null;
    if (target) armTip(target, 80);
  });
  document.addEventListener("focusout", hideTip);
  document.addEventListener("scroll", hideTip, true);
}
