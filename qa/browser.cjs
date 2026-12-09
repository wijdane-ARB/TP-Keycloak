/* Real browser smoke. Run against a disposable local stack: this creates one order. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const screenshots = process.env.TP_SCREENSHOTS || path.join(root, 'screenshots');
const fixture = require('../keycloak/bdcc-realm-realm.json');
const web = 'http://localhost:14200';
const kc = 'http://localhost:18080';

const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const link = (page, name) => page.getByRole('link', { name, exact: true });
const visible = (loc) => loc.waitFor({ state: 'visible', timeout: 20000 });
async function capture(page, name) {
  await page.screenshot({ path: path.join(screenshots, name + '.png'), animations: 'disabled', fullPage: true });
}
async function fillLogin(page, username, password) {
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
}
async function beginLogin(page) {
  await page.goto(web);
  await button(page, 'Se connecter').click();
  await page.waitForURL(/\/protocol\/openid-connect\/auth/);
  const auth = new URL(page.url());
  assert.equal(auth.searchParams.get('client_id'), 'ecom-client-ang');
  assert.equal(auth.searchParams.get('response_type'), 'code');
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(auth.searchParams.get('code_challenge')?.length >= 43, 'PKCE challenge absent');
  await visible(page.locator('#kc-login'));
}
async function login(page, username) {
  const password = fixture.users.find(u => u.username === username)?.credentials?.[0]?.value;
  assert.ok(password, 'Missing disposable demo fixture');
  const exchange = page.waitForResponse(r => {
    if (!r.url().endsWith('/protocol/openid-connect/token') || r.request().method() !== 'POST') return false;
    return new URLSearchParams(r.request().postData() || '').get('grant_type') === 'authorization_code';
  });
  await fillLogin(page, username, password);
  const response = await exchange;
  assert.equal(response.status(), 200);
  assert.ok(new URLSearchParams(response.request().postData() || '').get('code_verifier')?.length >= 43,
    'PKCE verifier absent');
  await visible(page.getByText(username, { exact: true }));
}
async function logout(page) {
  const request = page.waitForRequest(r => r.url().includes('/protocol/openid-connect/logout'));
  await button(page, 'Se déconnecter').click();
  await request;
  await page.waitForURL(web + '/');
  await visible(page.getByText('Non connecté', { exact: true }));
}
async function go(page, href, name) {
  await link(page, href).click();
  await visible(heading(page, name));
}
function timedPage(page) {
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(30000);
  return page;
}
async function run() {
  fs.mkdirSync(screenshots, { recursive: true });
  const options = { headless: true };
  if (process.env.TP_CHROMIUM_MODULE) {
    const binary = require(process.env.TP_CHROMIUM_MODULE);
    options.args = binary.args;
    options.executablePath = await binary.executablePath();
  }
  const browser = await chromium.launch(options);
  try {
    const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, locale: 'en-US' });
    const page = timedPage(await context.newPage());

    await beginLogin(page);
    await capture(page, '01-connexion-keycloak');
    await login(page, 'alice');
    await visible(page.getByText('USER', { exact: true }));
    assert.equal(await link(page, 'Produits').count(), 0);
    await go(page, 'Clients', 'Clients');
    await capture(page, '02-alice-clients');
    await go(page, 'Commandes', 'Commandes');
    await visible(link(page, 'Commande 1'));
    assert.equal(await button(page, 'Commander un clavier').count(), 0);
    await page.goto(web + '/products');
    await visible(heading(page, '403 · Accès refusé'));
    await capture(page, '03-alice-acces-produits-refuse');
    await logout(page);
    console.log('PASS Alice (USER): clients, commandes, produits refusés; logout');

    await beginLogin(page); // login form on same browser after Alice logout proves SSO session ended
    await login(page, 'sara');
    await visible(page.getByText('ADMIN · USER', { exact: true }));
    await go(page, 'Produits', 'Produits');
    await visible(page.getByText(/Clavier.*en stock/i));
    await capture(page, '04-sara-inventaire');
    await go(page, 'Commandes', 'Commandes');
    const created = page.waitForResponse(r => r.url().endsWith('/api/orders') && r.request().method() === 'POST');
    await button(page, 'Commander un clavier').click();
    const order = await created;
    assert.equal(order.status(), 201);
    const { id } = await order.json();
    assert.ok(Number.isInteger(id));
    await visible(page.getByText('Commande ' + id + ' créée (201).', { exact: true }));
    await capture(page, '05-sara-commandes-creation');
    const detail = page.waitForResponse(r => r.url().endsWith('/api/orders/' + id) && r.request().method() === 'GET');
    await go(page, 'Commande ' + id, 'Détail de commande');
    assert.equal((await detail).status(), 200);
    await visible(page.getByText(/Clavier.*Stock/));
    await capture(page, '06-sara-detail-inventaire');
    await logout(page);
    console.log('PASS Sara (ADMIN + USER): inventaire, création 201, détail enrichi par Inventaire; logout');

    await beginLogin(page);
    await login(page, 'nadir');
    await visible(page.getByText('Aucun rôle métier', { exact: true }));
    assert.equal(await link(page, 'Clients').count() + await link(page, 'Commandes').count() + await link(page, 'Produits').count(), 0);
    for (const target of ['/customers', '/orders', '/products']) {
      await page.goto(web + target);
      await visible(heading(page, '403 · Accès refusé'));
    }
    await capture(page, '07-nadir-acces-refuse');
    await logout(page);
    await capture(page, '08-session-deconnectee');
    console.log('PASS Nadir: trois routes protégées refusées; logout');
    const adminUser = process.env.KEYCLOAK_ADMIN;
    const adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD;
    if (adminUser && adminPassword) {
      const adminPage = page;
      await adminPage.setViewportSize({ width: 1540, height: 1080 });
      await adminPage.goto(kc + '/admin/master/console/#/bdcc-realm/clients');
      await visible(adminPage.locator('#kc-login'));
      await fillLogin(adminPage, adminUser, adminPassword);
      const start = kc + '/admin/master/console/#/bdcc-realm/';
      for (const [route, expected, name] of [
        ['clients', 'ecom-client-ang', '09-console-clients'],
        ['roles', 'ADMIN', '10-console-roles'],
        ['users', 'alice', '11-console-utilisateurs'],
      ]) {
        await adminPage.goto(start + route);
        const row = adminPage.getByText(expected, { exact: true }).first();
        if (route === 'users') {
          // Search the common fictitious surname to capture all three demo accounts.
          const search = adminPage.getByRole('textbox', { name: /search/i });
          await visible(search);
          await search.fill('TP');
          await search.press('Enter');
          for (const user of ['alice', 'sara', 'nadir']) {
            await visible(adminPage.getByText(user, { exact: true }).first());
          }
          const canceled = adminPage.getByText('No users found due to canceled', { exact: false });
          if (await canceled.isVisible()) {
            const close = canceled.locator('xpath=ancestor::*[contains(@class,"pf-c-alert")]').last().getByRole('button');
            if ((await close.count()) === 1) await close.click();
            else await canceled.waitFor({ state: 'hidden', timeout: 10000 });
          }
        }
        await visible(row);
        await capture(adminPage, name);
      }
      console.log('PASS Console: clients, rôles et utilisateurs du realm');
    } else {
      console.log('SKIP Console: KEYCLOAK_ADMIN et KEYCLOAK_ADMIN_PASSWORD non fournis');
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => {
  // Never include Playwright call traces: they can include PKCE/session URLs and field values.
  console.error('Browser verification failed: ' + (error.name || 'Error'));
  if (process.env.TP_PRIVATE_DIAGNOSTICS === '1') {
    const lines = (error.stack || '').split('\n').filter(x => x.includes(__filename));
    console.error(lines.join('\n'));
  }
  process.exitCode = 1;
});
