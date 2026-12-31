const { chromium } = require('../.build/node_modules/playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(4000);
  const click = (sel) => p.locator(sel).first().click();
  const action = (a, id) => click('[data-action="' + a + '"]' + (id ? '[data-id="' + id + '"]' : ''));
  const submit = async () => {
    await click('#task button:not([type])');
    await p.waitForTimeout(100);
    assert.equal(await p.locator('.error:not(:empty)').count(), 0);
  };
  const route = async (label) => {
    await p.keyboard.press('F2');
    await p.locator('dialog [data-id="' + label + '"]').click();
  };
  try {
    await p.goto(pathToFileURL(path.resolve('src/index.html')).href);
    await p.waitForSelector('.stats');
    const groups = await p
      .locator('nav details')
      .evaluateAll((nodes) =>
        nodes.map((node) => [
          node.querySelector('summary').innerText,
          [...node.querySelectorAll('button')].map((b) => b.dataset.id),
        ]),
      );
    let count = 0;
    for (const [group, items] of groups) {
      for (const label of items) {
        await p.locator('summary').filter({ hasText: group }).click();
        await click('details[open] [data-id="' + label + '"]');
        await p.waitForTimeout(40);
        assert.equal(await p.locator('#toast:visible').count(), 0, label);
        assert.ok((await p.locator('#panel').innerText()).trim().length > 0, label);
        if (await p.locator('dialog[open]').count()) await action('close');
        count++;
      }
    }
    console.log('Opened', count, 'menu entries in', groups.length, 'menus');
    await route('Available Room Search');
    await p.selectOption('[name=floor]', '2');
    await p.selectOption('[name=condition]', 'Ready');
    await click('#room-search button');
    assert.ok((await p.locator('#room-list table').innerText()).includes('204'));
    assert.ok(!(await p.locator('#room-list table').innerText()).includes('203'));
    await route('Arrivals');
    await action('detail', 740284);
    await action('cancel', 740284);
    await submit();
    assert.match(await p.locator('dialog').innerText(), /900001/);
    await action('close');
    await route('Cancellations');
    await action('detail', 740284);
    await action('reinstate', 740284);
    await submit();
    await route('New Block');
    await p.fill('[name=name]', 'Study group');
    await submit();
    await action('pickup', 5001);
    await p.fill('[name=name]', 'Alex Example');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /Block 5001/);
    await action('close');
    await action('release', 5001);
    await submit();
    await route('Floor Plan');
    await action('tab', 'Floor 2');
    assert.equal(await p.locator('.floor-room').count(), 8);
    await action('room-info', 204);
    await action('close');
    await route('Channel Sell Limits');
    await p.fill('[name=limit]', '0');
    await submit();
    assert.match(await p.locator('tbody').innerText(), /0 \/ 0/);
    await route('Guest Messages');
    await action('message', 740281);
    await p.fill('[name=text]', 'Test message');
    await submit();
    await action('deliver', '740281-0');
    await p.getByText('Delivered', { exact: true }).waitFor();
    await action('close');
    await route('Arrivals');
    await action('detail', 740281);
    await action('deposits', 740281);
    await p.fill('[name=amount]', '50');
    await submit();
    await action('checkin', 740281);
    await action('suggest', 204);
    await p.selectOption('[name=method]', 'Cash');
    await p.check('[name=locked]');
    await p.check('[name=verified]');
    await p.screenshot({ path: '.build/check.png' });
    await submit();
    await route('In House');
    await action('detail', 740281);
    assert.match(await p.locator('dialog').innerText(), /Release Do Not Move/);
    await action('wake', 740281);
    await p.fill('[name=time]', '06:30');
    await submit();
    await route('Departures');
    await action('detail', 740291);
    await action('routing', 740291);
    await action('route-edit', 740291);
    await p.check('[name=codes][value=Minibar]');
    await p.selectOption('[name=mode]', 'Percent');
    await p.fill('[name=value]', '50');
    await submit();
    await action('route-edit', '740291-1');
    await p.fill('[name=value]', '25');
    await submit();
    await action('folio', 740291);
    await action('charge');
    await p.selectOption('[name=label]', 'Minibar');
    await p.fill('[name=amount]', '12');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /Window 2 · €3.00/);
    await action('payment');
    await submit();
    await action('routing', 740291);
    await action('route-delete', '740291-1');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /No instructions/);
    await action('folio', 740291);
    // Test 0.3.0 Adjust / Rebate inside Billing.
    await action('adjust', 740291);
    await p.selectOption('[name=reason]', 'Service recovery');
    await p.fill('[name=amount]', '2');
    await submit();
    await action('transfer', 740291);
    await p.selectOption('[name=target]', '8');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /Window 8/);
    await action('payment');
    await submit();
    await action('window', '740291-1');
    await action('payment');
    await submit();
    await action('checkout');
    await submit();
    // Test 0.3.0 Same-day Checked Out reinstatement.
    await route('Checked Out');
    await action('detail', 740291);
    await action('reinstateCheckout', 740291);
    await submit();
    // In-house guest due today renders badge "Due out" (and shows Billing / Check Out actions).
    assert.match(await p.locator('dialog').innerText(), /Due out/);
    await action('close');
    // Test 0.3.0 Company / Travel Agent profile creation and filter.
    await route('New Company / Agent');
    await p.fill('[name=name]', 'Iberia Corp Travel');
    await p.selectOption('[name=kind]', 'Company');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /Company/);
    await action('close');
    await p.selectOption('[name=guestKind]', 'Company');
    assert.equal(await p.locator('#people tbody tr').count(), 1);
    // Test 0.3.0 Reservation Alert surfaced at Check-In.
    await route('Arrivals');
    await action('detail', 740283);
    await action('alerts', 740283);
    await p.selectOption('[name=area]', 'Check-In');
    await p.fill('[name=text]', 'VIP welcome bottle ready');
    await submit();
    // Click Back inside the open Reservation Alerts dialog to return to Reservation overview.
    await click('dialog [data-action="detail"][data-id="740283"]');
    await action('checkin', 740283);
    assert.match(await p.locator('dialog').innerText(), /VIP welcome bottle ready/);
    await action('close');
    // Test 0.3.0 Reservation Trace & Traces Workspace resolution.
    await route('Arrivals');
    await action('detail', 740283);
    await action('traces', 740283);
    await p.selectOption('[name=department]', 'Concierge');
    await p.fill('[name=text]', 'Confirm airport taxi');
    await submit();
    await action('close');
    await route('Traces');
    assert.match(await p.locator('#trace-rows').innerText(), /Confirm airport taxi/);
    await action('trace-resolve-page', '740283-1');
    await p.waitForTimeout(60);
    // Test 0.3.0 House Status via Shift+F3.
    await p.keyboard.press('Shift+F3');
    await p.waitForSelector('.stats .stat');
    assert.match(await p.locator('#panel').innerText(), /Rooms to Sell/);
    // Test 0.3.0 Bulk Update Status & OOO reason/return date.
    await route('Housekeeping Board');
    await action('bulk-clean');
    await action('bulk-dirty');
    await p.selectOption('[name=status]', 'Clean');
    await submit();
    await action('clean', 202);
    await p.selectOption('[name=status]', 'Out of order');
    await p.fill('[name=oooReason]', 'Window seal repair');
    await submit();
    await action('tab', 'Out of order');
    assert.match(await p.locator('#panel').innerText(), /Window seal repair/);
    // Test v1.0.0 Task Sheets, Discrepancies, Out of Service, Cashier Closure, AR & Reports.
    await route('Task Sheets');
    await action('task-new');
    await p.selectOption('[name=attendant]', 'Maria Lopez');
    await p.selectOption('[name=room]', '203');
    await submit();
    await action('task-done', '1-Inspected');
    await p.waitForTimeout(50);
    await route('Discrepancies');
    await action('disc-set', '101-Skip');
    await p.waitForTimeout(50);
    await action('disc-set', '101-None');
    await p.waitForTimeout(50);
    await route('Cashier Closure');
    await click('#cashier-form button');
    await p.waitForTimeout(80);
    assert.match(await p.locator('#panel').innerText(), /Shift #2/);
    // Test v1.0.0 Direct Bill & AR Settlement using the Company profile created earlier.
    await route('In House');
    await action('detail', 740292);
    await action('folio', 740292);
    await action('split-charge', 740292);
    await p.fill('[name=amount]', '50');
    await submit();
    await action('direct-bill', 740292);
    await p.fill('[name=amount]', '50');
    await submit();
    await action('close');
    await route('Accounts Receivable');
    assert.match(await p.locator('#panel').innerText(), /Iberia Corp Travel/);
    await action('ar-pay', 1001);
    await submit();
    assert.match(await p.locator('#panel').innerText(), /Paid/);
    // Test v1.0.0 Auto-Assign on Room Assignment screen.
    await route('Room Assignment');
    await action('auto-assign');
    await p.waitForTimeout(50);
    // Test v1.0.0 Room Upgrade & Room Share modal.
    await route('Arrivals');
    await action('detail', 740286);
    await action('share', 740286);
    await p.fill('[name=name]', 'Taylor Share');
    await submit();
    assert.match(await p.locator('dialog').innerText(), /Add Room Share/);
    await action('close');
    await route('Run Reports');
    for (const name of await p.locator('#report option').allTextContents()) {
      await p.selectOption('#report', name);
      await p.waitForSelector('tbody tr');
    }
    await p.setViewportSize({ width: 930, height: 680 });
    await route('Look to Book Sales Screen');
    await click('#rate-query button');
    assert.equal(await p.evaluate(() => document.body.scrollWidth), 930);
    await p.goto(pathToFileURL(path.resolve('dist/OPERA-Cloud-26.5-Map-1.0.0.html')).href);
    await p.waitForSelector('#results tr');
    await p.selectOption('#compare', '21.4');
    await p.fill('#query', 'deposit');
    assert.ok((await p.locator('#results tr').count()) > 0);
    await p.selectOption('#state', { index: 1 });
    assert.ok((await p.locator('#results b').count()) > 0);
    assert.deepEqual(errors, []);
    console.log('PASS operations and documentation index');
  } catch (e) {
    console.error(
      errors,
      await p
        .locator('body')
        .innerText()
        .then((s) => s.slice(-500)),
    );
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
