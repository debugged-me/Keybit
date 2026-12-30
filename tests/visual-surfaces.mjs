// Visual verification for the remaining KeyBit/PeekBit surfaces: narrow vault,
// command palette, developer inspector, and PeekBit popup/preview. One shared
// headless browser, sequential pages, isolated temporary profile.
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, root, delay } from "../scripts/cdp.mjs";

const out = join(root, "tests", "shots");
mkdirSync(out, { recursive: true });

const server = createServer((request, response) => {
  response.setHeader("content-type", "text/html; charset=utf-8");
  if (request.url === "/target") {
    response.end("<!doctype html><title>Preview target</title><body style='font:16px system-ui;padding:40px'><h1>Preview target</h1><p>A safe page inside the floating preview.</p></body>");
    return;
  }
  response.end("<!doctype html><title>Peek source</title><body style='font:16px system-ui;padding:40px'><a id='safe' href='/target'>Safe preview</a></body>");
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await launch();
const closeTarget = target => browser.send("Target.closeTarget", { targetId: target.targetId }).catch(() => {});
try {
  await browser.developerMode();
  const { id } = await browser.loadExtension(root);
  const base = `chrome-extension://${id}/src`;
  const vault = await browser.page(`${base}/vault-ui/vault.html`);
  await browser.waitFor(vault.session, `document.readyState === 'complete'`);
  const created = await browser.evaluate(vault.session, `chrome.runtime.sendMessage({ type: "CREATE", password: "correct horse battery staple" })`);
  if (!created?.ok) throw new Error(`Could not create visual-test vault: ${created?.error ?? "no response"}`);
  let state = created.data;
  for (const item of [
    { type: "login", environment: "other", name: "Northwind Console", urls: ["http://localhost/Keybit/Keybit/store/templates/demo-login.html"], username: "maria@northwind.test", password: "hunter2-correct-horse", project: "Northwind" },
    { type: "login", environment: "other", name: "GitHub", urls: ["https://github.com/login"], username: "octocat", password: "hunter2-correct-horse" },
    { type: "login", environment: "other", name: "Bank of Example", urls: ["https://bank.example.com/signin"], username: "maria.santos", password: "hunter2-correct-horse" }
  ]) {
    const saved = await browser.evaluate(vault.session, `chrome.runtime.sendMessage(${JSON.stringify({ type: "SAVE", session: state.session, revision: state.revision, item })})`);
    if (!saved?.ok) throw new Error(`Could not save visual-test login: ${saved?.error ?? "no response"}`);
    state = saved.data;
  }
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? true; location.reload()`);
  await browser.waitFor(vault.session, `!document.querySelector('#app').hidden && document.querySelectorAll('#items .item-row').length >= 3`);
  await delay(300);

  // Narrow vault widths: rail must remain a rail rather than moving navigation to the top.
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }, vault.session);
  await delay(250);
  await browser.shot(vault.session, join(out, "20-vault-narrow-700.png"));
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 500, height: 900, deviceScaleFactor: 1, mobile: false }, vault.session);
  await delay(250);
  await browser.shot(vault.session, join(out, "21-vault-narrow-500.png"));
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('dark') ?? document.documentElement.setAttribute('data-theme','dark')`);
  await delay(300);
  await browser.shot(vault.session, join(out, "22-vault-narrow-dark.png"));
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? document.documentElement.setAttribute('data-theme','light')`);
  await delay(250);
  await browser.send("Emulation.clearDeviceMetricsOverride", {}, vault.session).catch(() => {});

  // Command palette on the real demo login page.
  const demoUrl = "http://localhost/Keybit/Keybit/store/templates/demo-login.html";
  const demo = await browser.page(demoUrl);
  await browser.waitFor(demo.session, `document.querySelector('#email')`);
  await delay(250);
  const opened = await browser.evaluate(vault.session, `chrome.tabs.query({}).then(tabs => {
    const tab = tabs.find(tab => tab.url === ${JSON.stringify(demoUrl)});
    return tab ? chrome.tabs.sendMessage(tab.id, { event: "keybit-palette" }).then(() => true).catch(() => false) : false;
  })`);
  if (!opened) throw new Error("Could not ask the demo tab to open the command palette");
  await browser.frameTarget("/src/command/palette.html#");
  await browser.waitFor(demo.session, `Boolean(document.querySelector('[data-keybit="palette"]'))`);
  await delay(450);
  await browser.shot(demo.session, join(out, "32-command-palette.png"));
  await browser.shot(demo.session, join(out, "15-palette.png"));
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('dark') ?? true`);
  await delay(350);
  await browser.shot(demo.session, join(out, "34-command-palette-dark.png"));
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? true`);
  await delay(250);

  // Inspector report matched back to the demo tab by URL.
  const inspector = await browser.page(`${base}/developer/inspector.html?url=${encodeURIComponent(demoUrl)}`);
  await browser.waitFor(inspector.session, `document.querySelector('.field-table') || !document.querySelector('#empty').hidden`, 80);
  await delay(350);
  await browser.shot(inspector.session, join(out, "33-inspector.png"));
  await closeTarget(inspector);
  await closeTarget(demo);

  // Dark shared surfaces with real rows: popup, inline suggestions, and their measured hairlines.
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('dark') ?? true`);
  const popupDark = await browser.page(`${base}/popup/popup.html`);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 380, height: 600, deviceScaleFactor: 1, mobile: false }, popupDark.session);
  await browser.waitFor(popupDark.session, `!document.querySelector('#unlocked').hidden`);
  await browser.evaluate(popupDark.session, `document.querySelector('#scope-all')?.click() ?? true`);
  await browser.waitFor(popupDark.session, `document.querySelectorAll('.login-item').length >= 3`);
  await delay(250);
  await browser.shot(popupDark.session, join(out, "35-popup-dark.png"));
  await closeTarget(popupDark);

  const demoDark = await browser.page(demoUrl);
  await browser.waitFor(demoDark.session, `document.querySelector('#email')`);
  await browser.evaluate(demoDark.session, `document.querySelector('#email').focus() || true`);
  await browser.frameTarget("/src/inline/panel.html#");
  await delay(650);
  await browser.shot(demoDark.session, join(out, "36-inline-dark.png"));
  await closeTarget(demoDark);
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? true`);

  // PeekBit settings popup.
  const peek = await browser.loadExtension(join(root, "peek"), "/src/background.js");
  const peekPopup = await browser.page(`chrome-extension://${peek.id}/src/popup.html`);
  await browser.waitFor(peekPopup.session, `document.readyState === 'complete'`);
  await delay(300);
  await browser.shot(peekPopup.session, join(out, "30-peek-popup.png"));
  await closeTarget(peekPopup);

  // PeekBit floating preview on a local source page.
  const source = await browser.page(`${origin}/`);
  await browser.waitFor(source.session, `Boolean(document.querySelector('#safe'))`);
  const point = await browser.evaluate(source.session, `(() => { const r = document.querySelector('#safe').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await browser.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1, modifiers: 8 }, source.session);
  }
  await browser.waitFor(source.session, "Boolean(document.querySelector('[data-peekbit]')?.shadowRoot?.querySelector('iframe'))");
  await delay(700);
  await browser.shot(source.session, join(out, "31-peek-preview.png"));
  await closeTarget(source);
  await closeTarget(vault);
  console.log("surface shots written to", out);
} finally {
  await browser.close();
  server.close();
}
