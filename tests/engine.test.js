const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/engine');
const arrive = { id: 740281, room: '204', method: 'Cash', verified: true };
const booking = {
  name: 'Ana Guest',
  adults: 2,
  eta: '12:00',
  type: 'Junior Suite',
  rate: 11199,
  arrive: H.start,
  depart: H.start + 1,
};
test('inventory considers each night, not just arrival', () => {
  let h = H.seed();
  assert.throws(() => H.apply(h, 'reserve', booking), /sold out/);
  const a = H.start + 2;
  h = H.apply(h, 'reserve', { ...booking, arrive: a, depart: a + 2 });
  assert.equal(h.next, 740303);
  assert.throws(() => H.apply(h, 'assign', { id: 740302, room: '308' }), /available/);
  assert.throws(() => H.apply(h, 'assign', { id: 740302, room: '408' }), /available/);
});
test('dirty room allowed for preassignment, blocked at check-in', () => {
  let h = H.seed();
  const guest = { ...arrive, id: 740282, room: '102' };
  assert.throws(() => H.apply(h, 'checkin', guest), /vacant/);
  h = H.apply(h, 'clean', { room: '102', status: 'Clean' });
  h = H.apply(h, 'checkin', guest);
  assert.equal(H.live(h, '102').queue, false);
  assert.throws(() => H.apply(h, 'clean', { room: '102', status: 'Out of order' }), /Reassign/);
});
test('invalid arrivals cannot check in and failed operations leave the hotel unchanged', () => {
  const h = H.seed();
  for (const param of [
    { verified: false },
    { method: '' },
    { room: '104' },
    { room: '201' },
    { room: '304' },
    { room: '401' },
    { id: 740299 },
  ]) {
    assert.throws(() => H.apply(h, 'checkin', { ...arrive, ...param }));
  }
  assert.deepEqual(h, H.seed());
});
test('room move releases dirty inventory and rejects occupied rooms', () => {
  const h = H.apply(H.seed(), 'checkin', arrive);
  assert.throws(() => H.apply(h, 'move', { id: arrive.id, room: '104' }), /ready/);
  const next = H.apply(h, 'move', { id: arrive.id, room: '105' });
  assert.equal(next.rooms[204].status, 'Dirty');
  assert.equal(H.live(next, '105').id, arrive.id);
});
test('partial settlement, excess payment, zero balance and closed folio', () => {
  let h = H.seed();
  const id = 740291;
  const pay = (amount) => H.apply(h, 'payment', { id, amount, label: 'Cash' });
  assert.throws(() => pay(0));
  assert.throws(() => pay(25001));
  h = pay(1000);
  assert.equal(H.balance(H.find(h, id)), 24000);
  assert.throws(() => H.apply(h, 'checkout', { id }), /Settle/);
  h = pay(24000);
  h = H.apply(h, 'checkout', { id });
  assert.equal(h.rooms['101'].status, 'Dirty');
  assert.throws(() => pay(100));
  assert.throws(() => H.apply(h, 'charge', { id, amount: 12, label: 'Parking' }));
});
test('audit blocks unresolved departures and posts tax-inclusive room revenue once per night', () => {
  let h = H.apply(H.seed(), 'checkin', arrive);
  assert.throws(() => H.apply(h, 'audit'), /departures/);
  for (const id of [740291, 740292, 740293]) {
    h = H.apply(h, 'payment', { id, amount: H.balance(H.find(h, id)), label: 'Training card' });
    h = H.apply(h, 'checkout', { id });
  }
  h = H.apply(h, 'audit');
  assert.equal(H.date(h.today), '2027-01-01');
  assert.equal(H.find(h, 740282).state, 'No show');
  assert.equal(H.balance(H.find(h, arrive.id)), 18500);
  assert.equal(H.find(h, arrive.id).lines.length, 2);
  assert.throws(() => H.apply(h, 'audit'), /departures/);
});
test('cancel releases assigned inventory and prevents check-in', () => {
  let h = H.apply(H.seed(), 'cancel', { id: 740283 });
  assert.throws(() => H.apply(h, 'checkin', { ...arrive, id: 740283, room: '308' }));
  h = H.apply(h, 'reserve', booking);
  assert.equal(H.find(h, 740302).name, booking.name);
});
test('business day and money bounds', () => {
  const h = H.seed();
  for (const bad of [
    { arrive: H.start - 1 },
    { depart: H.start },
    { depart: H.start + 91 },
    { rate: 0 },
    { rate: 0.1 },
    { eta: '25:00' },
    { adults: 3 },
  ]) {
    assert.throws(() => H.apply(h, 'reserve', { ...booking, type: 'Classic Queen', ...bad }));
  }
});
