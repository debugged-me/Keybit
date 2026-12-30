// Visual verification: drives the real extension UI in a headless browser and captures
// screenshots of the redesigned surfaces into tests/shots/.
import { launch, root, delay } from "../scripts/cdp.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const out = join(root, "tests", "shots");
mkdirSync(out, { recursive: true });

const browser = await launch();
const closeTarget = target => browser.send("Target.closeTarget", { targetId: target.targetId }).catch(() => {});
async function fitPopupViewport(target) {
  const height = await browser.evaluate(target.session, `Math.min(600, Math.max(320, Math.ceil(document.body.scrollHeight + 1)))`);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 380, height, deviceScaleFactor: 1, mobile: false }, target.session);
}
try {
  await browser.developerMode();
  const { id } = await browser.loadExtension(root);

  // 1. Create a vault through the popup.
  const popup = await browser.page(`chrome-extension://${id}/src/popup/popup.html`);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 380, height: 600, deviceScaleFactor: 1, mobile: false }, popup.session);
  await browser.waitFor(popup.session, `document.querySelector('#master-password') && document.querySelector('#confirm-password')`);
  await browser.evaluate(popup.session, `globalThis.keybitTheme?.set('light')`);
  await fitPopupViewport(popup);
  await browser.shot(popup.session, join(out, "01-popup-create.png"));
  await browser.evaluate(popup.session, `(() => {
    document.querySelector('#master-password').value = 'correct horse battery staple';
    document.querySelector('#confirm-password').value = 'correct horse battery staple';
    return true;
  })()`);
  await browser.trustedClick(popup.session, "#auth button[type=submit]");
  await browser.waitFor(popup.session, `!document.querySelector('#unlocked').hidden`);

  await closeTarget(popup);

  // 2. Add logins through the vault UI dialog.
  const vault = await browser.page(`chrome-extension://${id}/src/vault-ui/vault.html`);
  await browser.waitFor(vault.session, `!document.querySelector('#app').hidden`);
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? document.documentElement.setAttribute('data-theme','light')`);
  await delay(150);
  async function addLogin(name, username, url) {
    await browser.evaluate(vault.session, `document.querySelector('#add-login').click() ?? true`);
    await browser.waitFor(vault.session, `document.querySelector('#login-dialog')?.open`);
    await browser.evaluate(vault.session, `(() => {
      document.querySelector('#name').value = ${JSON.stringify(name)};
      document.querySelector('#username').value = ${JSON.stringify(username)};
      document.querySelector('#password').value = 'hunter2-correct-horse';
      document.querySelector('#website').value = ${JSON.stringify(url)};
      return true;
    })()`);
    await browser.evaluate(vault.session, `document.querySelector('#save').click() ?? true`);
    await browser.waitFor(vault.session, `!document.querySelector('#login-dialog').open`);
  }
  await addLogin('Northwind Console', 'maria@northwind.test', 'http://localhost/Keybit/Keybit/store/templates/demo-login.html');
  await addLogin('GitHub', 'octocat', 'https://github.com/login');
  await addLogin('Bank of Example', 'maria.santos', 'https://bank.example.com/signin');
  await delay(400);
  await browser.shot(vault.session, join(out, "02-vault-list.png"));

  // 3. Detail pane — click the first row.
  await browser.evaluate(vault.session, `document.querySelector('.item-row').click() ?? true`);
  await delay(500);
  await browser.shot(vault.session, join(out, "03-vault-detail.png"));

  // 4. Settings view (accent picker etc).
  await browser.evaluate(vault.session, `document.querySelector('[data-view="settings"]')?.click() ?? true`);
  await delay(450);
  await browser.shot(vault.session, join(out, "04-vault-settings.png"));

  // 5. Dark mode.
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('dark') ?? document.documentElement.setAttribute('data-theme','dark')`);
  await delay(350);
  await browser.evaluate(vault.session, `document.querySelector('[data-view="logins"]')?.click() ?? true`);
  await delay(350);
  await browser.shot(vault.session, join(out, "05-vault-dark.png"));
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? document.documentElement.setAttribute('data-theme','light')`);
  await delay(250);

  await closeTarget(vault);

  // 6. Popup unlocked (small viewport is inherent to popups).
  const popup2 = await browser.page(`chrome-extension://${id}/src/popup/popup.html`);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 380, height: 600, deviceScaleFactor: 1, mobile: false }, popup2.session);
  await browser.waitFor(popup2.session, `!document.querySelector('#unlocked').hidden`);
  await delay(350);
  await fitPopupViewport(popup2);
  await browser.shot(popup2.session, join(out, "06-popup-unlocked.png"));

  await closeTarget(popup2);

  // 7. Inline dropdown on the demo login page.
  const demo = await browser.page(`http://localhost/Keybit/Keybit/store/templates/demo-login.html`);
  await browser.waitFor(demo.session, `document.querySelector('#email')`);
  await browser.evaluate(demo.session, `document.querySelector('#email').focus() || true`);
  await delay(900);
  await browser.shot(demo.session, join(out, "07-inline-panel.png"));

  await closeTarget(demo);
  console.log("shots written to", out);
  if (browser.errors.length) console.log("browser errors (non-fatal):", JSON.stringify(browser.errors).slice(0, 600));
} finally {
  await browser.close();
}
