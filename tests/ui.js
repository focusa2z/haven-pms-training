const { chromium } = require('../.build/node_modules/playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
    p.setDefaultTimeout(4000);
    p.on('pageerror', console.error);
    const click = (sel) => p.locator(sel).first().click();
    const action = (a, id) => click('[data-action="' + a + '"]' + (id ? '[data-id="' + id + '"]' : ''));
    const submit = async () => {
      await click('#task button:not([type])');
      await p.waitForTimeout(100);
    };
    const rows = () => p.locator('tbody tr').count();
    await p.goto(pathToFileURL(path.resolve('src/index.html')).href);
    const route = async (group, item) => {
      await p.locator('summary').filter({ hasText: group }).click();
      await click('details[open] [data-id="' + item + '"]');
    };
    await p.waitForSelector('.stats');
    await p.screenshot({ path: '.build/home.png' });
    await route('Front Desk', 'Arrivals');
    await p.waitForSelector('#results tr');
    await p.screenshot({ path: '.build/desk.png' });
    assert.equal(await rows(), 10);
    for (const width of [930, 1100, 1280, 1536]) {
      await p.setViewportSize({ width, height: 760 });
      console.log(
        width,
        await p.evaluate(() => [
          document.body.scrollWidth,
          document.querySelector('.scroll').scrollWidth - document.querySelector('.scroll').clientWidth,
        ]),
      );
    }
    await action('detail', 740281);
    await action('checkin');
    await p.selectOption('[name=room]', '204');
    await p.selectOption('[name=method]', 'Training card');
    await p.check('[name=verified]');
    await submit();
    assert.equal(await rows(), 9);
    await p.reload();
    await route('Front Desk', 'Arrivals');
    assert.equal(await rows(), 9);
    await action('profile');
    await action('switch', 2);
    await route('Front Desk', 'Arrivals');
    assert.equal(await rows(), 10);
    await action('profile');
    await action('switch', 1);
    await route('Front Desk', 'Arrivals');
    assert.equal(await rows(), 9);
    await route('Inventory', 'Housekeeping Board');
    await action('clean', 102);
    await p.selectOption('[name=status]', 'Clean');
    await submit();
    await route('Front Desk', 'Arrivals');
    await action('detail', 740282);
    await action('checkin');
    await p.selectOption('[name=method]', 'Cash');
    await p.check('[name=verified]');
    await submit();
    await action('tab', 'Departures');
    await action('detail', 740291);
    await action('folio');
    await action('charge');
    await p.selectOption('[name=label]', 'Minibar');
    await p.fill('[name=amount]', '12');
    await submit();
    assert.equal(await p.isDisabled('[data-action=checkout]'), true);
    await action('payment');
    await submit();
    await action('checkout');
    await submit();
    assert.equal(await rows(), 2);
    await action('new');
    await click('#rate-query button');
    await action('rate', '0-BAR');
    await action('resume-sale');
    await action('sale-new');
    await p.fill('[name=name]', 'Ana Example');
    await submit();
    await submit();
    await click('dialog [data-action=detail]');
    await click('dialog [data-action=assign]');
    await p.selectOption('dialog [name=room]', '202');
    await submit();
    await action('profile');
    await action('calendar');
    await action('smart', 740302);
    await click('dialog [data-action=detail]');
    await action('close');
    await action('guide');
    assert.equal(await p.locator('.lesson .green').count(), 4);
    await action('close');
    await action('page', 'Operations dashboard');
    await action('overview', 'Departures');
    await action('close');
    await action('page', 'Find reservation');
    await p.fill('[name=query]', 'Ana Example');
    assert.equal(await p.locator('#matches tbody tr').count(), 1);
    await action('close');
    await action('page', 'Front Desk');
    await route('Financials', 'Manage End of Day');
    await action('audit');
    assert.equal(await p.isDisabled('#task button:not([type])'), true);
    await action('close');
    await route('Front Desk', 'Departures');
    for (const id of [740292, 740293]) {
      await action('detail', id);
      await action('folio');
      await action('payment');
      await submit();
      await action('checkout');
      await submit();
    }
    await route('Financials', 'Manage End of Day');
    await action('audit');
    await submit();
    await action('guide');
    assert.equal(await p.locator('.lesson .green').count(), 5);
    await action('close');
    await action('profile');
    await action('reset');
    await submit();
    assert.equal(await rows(), 10);
    console.log('PASS desktop UI workflow');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
