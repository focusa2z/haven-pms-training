const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/engine');
const id = 740281,
  type = 'Classic Queen',
  arrive = H.start,
  depart = arrive + 1;
const stay = { name: 'Morgan Teacher', type, arrive, depart, rate: 9000, adults: 1, eta: '12:00' };
const payable = { id, amount: 9500, label: 'Cash' };
test('upgrading an old hotel is idempotent and keeps unrelated profiles separate', () => {
  const old = H.seed();
  delete old.guests;
  delete old.nextGuest;
  old.stays.forEach((r) => delete r.guest);
  H.upgrade(old);
  const upgraded = structuredClone(old);
  H.upgrade(old);
  assert.deepEqual(old, upgraded);
  const guest = old.guests[0].key;
  const next = H.apply(old, 'guest', { guest, name: 'Fictional Tutor', email: 'guest@example.test' });
  assert.equal(H.find(next, id).name, 'Fictional Tutor');
  assert.equal(next.guests.length, 21);
  assert.throws(() => H.apply(old, 'guest', { name: 'No Email', email: 'invalid' }));
});
test('channel cap is nightly and does not shrink direct inventory', () => {
  let h = H.apply(H.seed(), 'limit', { channel: 'Website', type, day: arrive + 1, limit: 0 });
  assert.throws(
    () => H.apply(h, 'reserve', { ...stay, depart: arrive + 2, source: 'Website' }),
    /channel limit/,
  );
  h = H.apply(h, 'reserve', { ...stay, source: 'Website' });
  h = H.apply(h, 'reserve', { ...stay, depart: arrive + 2, source: 'Direct' });
  h = H.apply(h, 'limit', { channel: 'Website', type, day: arrive + 1, limit: '' });
  assert.ok(H.roomCount(h, type, arrive, arrive + 2, undefined, 'Website') > 0);
});
test('group pickup deducts once, release frees only unsold rooms', () => {
  const avail = (h) => H.roomCount(h, type, arrive, depart);
  let h = H.seed();
  const before = avail(h);
  h = H.apply(h, 'block', { ...stay, rooms: 2 });
  assert.equal(avail(h), before - 2);
  h = H.apply(h, 'reserve', { ...stay, block: 5001 });
  assert.equal(avail(h), before - 2);
  h = H.apply(h, 'cancel', { id: 740302 });
  assert.equal(avail(h), before - 2);
  h = H.apply(h, 'reinstate', { id: 740302 });
  assert.equal(avail(h), before - 2);
  h = H.apply(h, 'release', { block: 5001 });
  assert.equal(avail(h), before - 1);
  assert.throws(() => H.apply(h, 'reserve', { ...stay, block: 5001 }));
});
test('cannot take the last room out of order after a group allocation', () => {
  let h = H.seed();
  const rooms = H.roomCount(h, type, arrive, depart);
  h = H.apply(h, 'block', { ...stay, rooms });
  assert.throws(() => H.apply(h, 'clean', { room: '202', status: 'Out of order' }), /oversell/);
});
test('deposit credit survives check-in and excess refunds cannot be posted', () => {
  let h = H.apply(H.seed(), 'deposit', payable);
  assert.throws(() => H.apply(h, 'refund', { ...payable, amount: 9501 }));
  assert.throws(() => H.apply(h, 'cancel', { id }));
  const checked = H.apply(h, 'checkin', { id, room: '204', method: 'Cash', verified: true });
  assert.equal(H.balance(H.find(checked, id)), -9500);
  h = H.apply(h, 'refund', payable);
  assert.equal(H.find(H.apply(h, 'cancel', { id }), id).state, 'Cancelled');
});
test('room locks survive arrival, prevent reassignment and can be released', () => {
  let h = H.apply(H.seed(), 'assign', { id, room: '204' });
  h = H.apply(h, 'lock', { id });
  assert.throws(() => H.apply(h, 'assign', { id, room: '205' }));
  h = H.apply(h, 'checkin', { id, room: '204', method: 'Cash', verified: true });
  assert.throws(() => H.apply(h, 'move', { id, room: '105' }));
  h = H.apply(h, 'lock', { id });
  h = H.apply(h, 'move', { id, room: '105' });
  assert.equal(H.find(h, id).room, '105');
});
test('split billing settles windows independently', () => {
  const id = 740291;
  let h = H.apply(H.seed(), 'transfer', { id, index: 0, target: 8 });
  const part = H.balance(H.find(h, id), 8);
  assert.ok(part > 0);
  assert.throws(() => H.apply(h, 'payment', { id, amount: 25000, label: 'Cash' }));
  h = H.apply(h, 'payment', { id, amount: 25000 - part, label: 'Cash' });
  assert.throws(() => H.apply(h, 'checkout', { id }));
  h = H.apply(h, 'payment', { id, amount: part, label: 'Training card', window: 8 });
  assert.equal(H.find(H.apply(h, 'checkout', { id }), id).state, 'Checked out');
});
test('messages are delivered once, wake-up requests respect checkout date', () => {
  let h = H.apply(H.seed(), 'message', { id, text: 'Test' });
  h = H.apply(h, 'deliver', { id, index: 0 });
  assert.throws(() => H.apply(h, 'deliver', { id, index: 0 }));
  assert.throws(() => H.apply(h, 'wake', { id: 740291, time: '08:00', day: h.today + 1 }));
});
test('full prepayment reconciles exactly to overnight rates including breakfast', () => {
  let h = H.apply(H.seed(), 'reserve', { ...stay, rate: 10999, extra: 'Breakfast' });
  const key = h.next - 1;
  h = H.apply(h, 'deposit', { id: key, label: 'Cash', amount: 12499 });
  h = H.apply(h, 'checkin', { id: key, room: '202', verified: true, method: 'Cash' });
  for (const id of [740291, 740292, 740293]) {
    h = H.apply(h, 'payment', { id, label: 'Cash', amount: H.balance(H.find(h, id)) });
    h = H.apply(h, 'checkout', { id });
  }
  h = H.apply(h, 'audit');
  assert.equal(H.balance(H.find(h, key)), 0);
  assert.equal(H.find(H.apply(h, 'checkout', { id: key }), key).state, 'Checked out');
});
test('reverse a same-day arrival and release its room only before charging', () => {
  const h = H.apply(H.seed(), 'checkin', { id, room: '204', method: 'Cash', verified: true });
  const reverse = { id, option: 'Remove Room', status: 'Dirty' };
  const undone = H.apply(h, 'reverse', reverse);
  assert.equal(H.find(undone, id).state, 'Booked');
  assert.equal(H.find(undone, id).room, '');
  assert.equal(undone.rooms[204].status, 'Dirty');
  const posted = H.apply(h, 'charge', { id, label: 'Parking', amount: 500 });
  assert.throws(() => H.apply(posted, 'reverse', reverse));
});
test('early departure handles unspent credit before settlement', () => {
  let h = H.apply(H.seed(), 'deposit', payable);
  h = H.apply(h, 'checkin', { id, room: '204', verified: true, method: 'Cash' });
  assert.throws(() => H.apply(h, 'early', { id }));
  h = H.apply(h, 'returnCredit', { id, label: 'Cash' });
  h = H.apply(h, 'early', { id });
  assert.equal(H.find(h, id).depart, h.today);
  assert.equal(H.find(H.apply(h, 'checkout', { id }), id).state, 'Checked out');
});
test('an extension respects back-to-back bookings', () => {
  const h = H.seed();
  assert.throws(() => H.apply(h, 'extend', { id: 740291, depart: h.today + 2 }));
  const next = H.apply(h, 'extend', { id: 740291, depart: h.today + 1 });
  assert.equal(H.find(next, 740291).depart, h.today + 1);
});
test('weekday selection applies only inside the requested date range', () => {
  const params = { channel: 'Website', type, day: arrive, end: arrive + 6, days: [4], limit: 1 };
  const h = H.apply(H.seed(), 'limit', params);
  assert.deepEqual(Object.keys(h.limits.Website[type]), [String(arrive)]);
  assert.throws(() => H.apply(h, 'limit', { ...params, days: [] }));
});
test('no-show reinstatement preserves original departure when nights remain', () => {
  let h = H.seed();
  for (const id of [740291, 740292, 740293]) {
    h = H.apply(h, 'payment', { id, amount: H.balance(H.find(h, id)), label: 'Cash' });
    h = H.apply(h, 'checkout', { id });
  }
  h = H.apply(h, 'audit');
  h = H.apply(h, 'reinstate', { id });
  assert.equal(H.find(h, id).arrive, h.today);
  assert.equal(H.find(h, id).depart, H.start + 2);
  assert.throws(() => H.apply(h, 'reinstate', { id: 740285 }));
});
