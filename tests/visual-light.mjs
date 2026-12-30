// Light-theme verification pass.
import { launch, root, delay } from "../scripts/cdp.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const out = join(root, "tests", "shots");
mkdirSync(out, { recursive: true });

const browser = await launch();
try {
  await browser.developerMode();
  const { id } = await browser.loadExtension(root);
  const popup = await browser.page(`chrome-extension://${id}/src/popup/popup.html`);
  await browser.waitFor(popup.session, `document.querySelector('#master-password')`);
  await browser.evaluate(popup.session, `(() => {
    document.querySelector('#master-password').value = 'correct horse battery staple';
    document.querySelector('#confirm-password').value = 'correct horse battery staple';
    return true;
  })()`);
  await browser.trustedClick(popup.session, "#auth button[type=submit]");
  await browser.waitFor(popup.session, `!document.querySelector('#unlocked').hidden`);
  const vault = await browser.page(`chrome-extension://${id}/src/vault-ui/vault.html`);
  await browser.waitFor(vault.session, `!document.querySelector('#app').hidden`);
  // Force light theme before anything renders content.
  await browser.evaluate(vault.session, `globalThis.keybitTheme?.set('light') ?? true`);
  await delay(300);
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
  await browser.evaluate(vault.session, `document.querySelector('.item-row')?.click() ?? true`);
  await delay(450);
  await browser.shot(vault.session, join(out, "10-vault-light-detail.png"));
  // edit dialog open
  await browser.evaluate(vault.session, `[...document.querySelectorAll('.detail-actions button, .detail-actions .primary-button')].find(b => b.textContent.trim() === 'Edit')?.click() ?? true`);
  await delay(500);
  await browser.shot(vault.session, join(out, "11-vault-edit-dialog.png"));
  await browser.evaluate(vault.session, `document.querySelector('#cancel')?.click() ?? true`);
  await delay(300);
  // settings in light
  await browser.evaluate(vault.session, `document.querySelector('[data-view="settings"]')?.click() ?? true`);
  await delay(450);
  await browser.shot(vault.session, join(out, "12-vault-light-settings.png"));
  // security center
  await browser.evaluate(vault.session, `document.querySelector('[data-view="health"]')?.click() ?? true`);
  await delay(450);
  await browser.shot(vault.session, join(out, "13-vault-light-security.png"));
  // changed-password prompt in light theme on the real demo form
  const demoUrl = "http://localhost/Keybit/Keybit/store/templates/demo-login.html";
  const demo = await browser.page(demoUrl);
  await browser.waitFor(demo.session, `document.querySelector('#email') && document.querySelector('#password')`);
  await browser.evaluate(demo.session, `document.querySelector('#email').dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})); document.querySelector('#email').value = 'maria@northwind.test'; document.querySelector('#password').value = 'Maple-Signal-Orbit-4'; document.querySelector('button').click()`);
  await browser.frameTarget("/src/inline/save.html#");
  await delay(650);
  await browser.shot(demo.session, join(out, "16-save-prompt.png"));
  await browser.send("Target.closeTarget", { targetId: demo.targetId }).catch(() => {});
  // lock screen light
  const lock = await browser.page(`chrome-extension://${id}/src/vault-ui/vault.html`);
  await browser.evaluate(lock.session, `chrome.runtime.sendMessage({type:'LOCK'}).catch(()=>0) ?? true`);
  await delay(600);
  await browser.shot(lock.session, join(out, "14-vault-locked.png"));
  console.log("light shots done");
} finally { await browser.close(); }
