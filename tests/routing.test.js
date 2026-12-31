const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/engine');
const id = 740291;
const instruction = {
  id,
  target: 2,
  payee: 10001,
  mode: 'None',
  entire: true,
  days: [0, 1, 2, 3, 4, 5, 6],
  codes: ['Minibar'],
};
const route = (h, params = {}) => H.apply(h, 'routing', { ...instruction, ...params });
const post = (h, amount) => H.apply(h, 'charge', { id, label: 'Minibar', amount });
const bal = (h, w) => H.balance(H.find(h, id), w);
test('percentages preserve the original cent total and refresh is idempotent', () => {
  let h = route(post(H.seed(), 999), { mode: 'Percent', value: 50, refresh: true });
  assert.equal(bal(h, 2), 500);
  assert.equal(bal(h), 25999);
  h = route(h, { key: 1, mode: 'Percent', value: 50, refresh: true });
  assert.equal(bal(h, 2), 500);
  assert.equal(bal(h), 25999);
});
test('amount limit applies cumulatively, including after settlement', () => {
  let h = post(route(H.seed(), { mode: 'Amount', value: 1000 }), 600);
  h = H.apply(h, 'payment', { id, label: 'Cash', amount: 600, window: 2 });
  h = post(post(h, 700), 900);
  assert.equal(bal(h, 2), 400);
  assert.equal(bal(h, 1), 26200);
  h = H.apply(h, 'removeRouting', { id, key: 1 });
  assert.equal(bal(post(h, 100), 2), 400);
});
test('rejects overlaps, invalid targets, competing payees and invalid dates', () => {
  const h = route(H.seed());
  for (const opts of [
    { target: 3 },
    { target: 1, key: 1 },
    { codes: ['Parking'], payee: 10002 },
    { days: [], key: 1 },
    { entire: false, begin: H.start, end: H.start + 1, key: 1 },
    { codes: [], key: 1 },
  ])
    assert.throws(() => route(h, opts));
});
test('a refresh cannot create credit by moving paid postings', () => {
  const h = H.apply(post(H.seed(), 1000), 'payment', { id, label: 'Cash', amount: 26000 });
  assert.throws(() => route(h, { refresh: true }), /payments/);
  assert.equal(bal(h, 1), 0);
  assert.equal(bal(h, 2), 0);
});
test('night audit routes accommodation, tax and package once', () => {
  const guest = 740281;
  let h = H.seed();
  h = H.apply(h, 'reserve', { ...H.find(h, guest), extra: 'Breakfast' });
  h = route(h, { id: guest, codes: ['Accommodation', 'Training tax · 10%', 'Breakfast package'], target: 8 });
  h = H.apply(h, 'checkin', { id: guest, room: '204', method: 'Cash', verified: true });
  for (const key of [740291, 740292, 740293]) {
    h = H.apply(h, 'payment', { id: key, label: 'Cash', amount: H.balance(H.find(h, key)) });
    h = H.apply(h, 'checkout', { id: key });
  }
  h = H.apply(h, 'audit');
  assert.equal(H.balance(H.find(h, guest), 8), 20000);
  assert.equal(H.balance(H.find(h, guest), 1), 0);
});
test('past date selection does not route today’s charges', () => {
  const h = route(H.seed(), { entire: false, begin: H.start - 1, end: H.start - 1 });
  assert.equal(bal(post(h, 300), 2), 0);
});
test('removing an unused rule clears its unused payee but preserves used windows', () => {
  const h = route(H.seed());
  const empty = H.apply(h, 'removeRouting', { id, key: 1 });
  assert.equal(H.find(empty, id).payees[2], undefined);
  const used = H.apply(post(h, 500), 'removeRouting', { id, key: 1 });
  assert.equal(H.find(used, id).payees[2], 10001);
});
test('refresh applies only the selected instruction and preserves the other charges', () => {
  let h = H.apply(post(H.seed(), 500), 'charge', { id, label: 'Parking', amount: 1300 });
  h = route(h);
  h = route(h, { target: 3, codes: ['Parking'], refresh: true });
  assert.equal(bal(h, 2), 0);
  assert.equal(bal(h, 3), 1300);
  assert.equal(bal(h, 1), 25500);
});
