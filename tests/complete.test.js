// ============================================================================
// Haven PMS Training v1.0.0 — Complete Edition Unit Tests (tests/complete.test.js)
// Covers Room Shares, Cross-Type Upgrades, Auto-Assign, Fixed Charges, Out of
// Service, Attendant Task Sheets, Discrepancies, Split Charges, Cross-Room
// Routing, Card Pre-Authorization, Direct Bill / AR, Cashier Closure, and
// idempotent v1.0.0 schema upgrades.
// ============================================================================
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/engine');

const arrivalId = 740281; // Sofia Bennett (Deluxe King, unassigned today)
const arrivalAssignedId = 740283; // Amelia Chen (Junior Suite, room 308)
const departureId = 740291; // Leon Martin (Classic Queen, room 101, €250 open)
const departure2Id = 740292; // Emma Davis (Deluxe King, room 305)

test('room shares occupy one physical room and allow independent check-in', () => {
  let h = H.seed();
  const before = H.roomCount(h, 'Junior Suite', h.today, h.today + 2);
  h = H.apply(h, 'addShare', {
    id: arrivalAssignedId,
    name: 'Sam Sharer',
    arrive: h.today,
    depart: h.today + 2,
    adults: 1,
    rate: 0,
  });
  const sharer = H.find(h, h.next - 1);
  assert.equal(sharer.room, '308');
  assert.equal(sharer.shareGroup, arrivalAssignedId);
  assert.equal(H.find(h, arrivalAssignedId).shareGroup, arrivalAssignedId);
  // Sharing MUST NOT consume a second physical room from inventory.
  assert.equal(H.roomCount(h, 'Junior Suite', h.today, h.today + 2), before);

  h = H.apply(h, 'checkin', { id: arrivalAssignedId, room: '308', method: 'Cash', verified: true });
  h = H.apply(h, 'checkin', { id: sharer.id, room: '308', method: 'Cash', verified: true });
  assert.equal(H.find(h, sharer.id).state, 'In house');
});

test('cross-type room upgrade updates room/type, protects rate if requested, and respects locks', () => {
  let h = H.seed();
  const origRate = H.find(h, arrivalAssignedId).rate;
  h = H.apply(h, 'upgrade', { id: arrivalAssignedId, room: '204', keepRate: true });
  assert.equal(H.find(h, arrivalAssignedId).type, 'Deluxe King');
  assert.equal(H.find(h, arrivalAssignedId).room, '204');
  assert.equal(H.find(h, arrivalAssignedId).rate, origRate);

  h = H.apply(h, 'upgrade', { id: arrivalAssignedId, room: '202', keepRate: false });
  assert.equal(H.find(h, arrivalAssignedId).rate, H.price('Classic Queen', 'BAR'));

  h = H.apply(h, 'lock', { id: arrivalAssignedId });
  assert.throws(() => H.apply(h, 'upgrade', { id: arrivalAssignedId, room: '204' }), /Do Not Move/);
});

test('autoAssign matches unassigned today arrivals to ready rooms', () => {
  let h = H.seed();
  assert.equal(H.find(h, arrivalId).room, '');
  h = H.apply(h, 'autoAssign');
  assert.ok(H.find(h, arrivalId).room.length > 0);
});

test('fixed charges post Daily vs Once during Night Audit', () => {
  let h = H.seed();
  h = H.apply(h, 'checkin', { id: arrivalId, room: '204', method: 'Cash', verified: true });
  h = H.apply(h, 'addFixedCharge', { id: arrivalId, label: 'Baby cot', amount: 1000, frequency: 'Once' });
  h = H.apply(h, 'addFixedCharge', { id: arrivalId, label: 'Resort fee', amount: 500, frequency: 'Daily' });
  for (const dep of [740291, 740292, 740293]) {
    h = H.apply(h, 'payment', { id: dep, amount: H.balance(H.find(h, dep)), label: 'Cash' });
    h = H.apply(h, 'checkout', { id: dep });
  }
  h = H.apply(h, 'audit');
  const lines1 = H.find(h, arrivalId).lines;
  assert.equal(lines1.filter((l) => l.label === 'Fixed · Baby cot').length, 1);
  assert.equal(lines1.filter((l) => l.label === 'Fixed · Resort fee').length, 1);

  // Check out any in-house guests now due out on day 2 (Nora Clark 740294 & Jacob Reed 740296).
  for (const s of h.stays.filter((x) => x.state === 'In house' && x.depart <= h.today)) {
    h = H.apply(h, 'payment', { id: s.id, amount: H.balance(H.find(h, s.id)), label: 'Cash' });
    h = H.apply(h, 'checkout', { id: s.id });
  }
  h = H.apply(h, 'audit');
  const lines2 = H.find(h, arrivalId).lines;
  assert.equal(lines2.filter((l) => l.label === 'Fixed · Baby cot').length, 1); // Once stays at 1
  assert.equal(lines2.filter((l) => l.label === 'Fixed · Resort fee').length, 2); // Daily posts twice
});

test('out of service keeps room sellable in capacity and clears metadata on Clean', () => {
  let h = H.seed();
  const before = H.roomCount(h, 'Classic Queen', h.today, h.today + 1);
  h = H.apply(h, 'clean', {
    room: '202',
    status: 'Out of service',
    oooReason: 'Touch-up paint',
    oooReturn: h.today + 1,
  });
  assert.equal(h.rooms['202'].status, 'Out of service');
  assert.equal(H.roomCount(h, 'Classic Queen', h.today, h.today + 1), before);
  h = H.apply(h, 'clean', { room: '202', status: 'Clean' });
  assert.equal(h.rooms['202'].oooReason, '');
  assert.equal(h.rooms['202'].oooReturn, null);
});

test('task sheets assign attendants and update housekeeping status on completion', () => {
  let h = H.seed();
  h = H.apply(h, 'assignTask', { attendant: 'Maria Lopez', room: '102', credits: 2 });
  assert.equal(h.tasks.length, 1);
  h = H.apply(h, 'completeTask', { key: 1, status: 'Inspected' });
  assert.equal(h.tasks[0].done, true);
  assert.equal(h.rooms['102'].status, 'Inspected');
  assert.throws(() => H.apply(h, 'completeTask', { key: 1, status: 'Clean' }));
});

test('room discrepancy flags and resolves Skip and Sleep states', () => {
  let h = H.seed();
  h = H.apply(h, 'setDiscrepancy', { room: '101', discrepancy: 'Skip' });
  assert.equal(h.rooms['101'].discrepancy, 'Skip');
  h = H.apply(h, 'setDiscrepancy', { room: '101', discrepancy: 'Sleep' });
  assert.equal(h.rooms['101'].discrepancy, 'Sleep');
  h = H.apply(h, 'setDiscrepancy', { room: '101', discrepancy: 'None' });
  assert.equal(h.rooms['101'].discrepancy, 'None');
});

test('splitCharge divides a line cleanly preserving exact cent total', () => {
  let h = H.seed();
  h = H.apply(h, 'charge', { id: departureId, label: 'Restaurant', amount: 5500 });
  const idx = H.find(h, departureId).lines.length - 1;
  const before = H.balance(H.find(h, departureId), 1);
  h = H.apply(h, 'splitCharge', { id: departureId, index: idx, amount: 2000 });
  const after = H.find(h, departureId).lines;
  assert.equal(after[idx].amount, 2000);
  assert.equal(after[idx + 1].amount, 3500);
  assert.equal(H.balance(H.find(h, departureId), 1), before);
});

test('cross-room routing forwards qualifying charges to target in-house stay', () => {
  let h = H.seed();
  const targetBefore = H.balance(H.find(h, departure2Id), 1);
  const srcBefore = H.balance(H.find(h, departureId), 1);
  h = H.apply(h, 'setRoomRouting', {
    id: departureId,
    targetStayId: departure2Id,
    codes: ['Minibar'],
  });
  h = H.apply(h, 'charge', { id: departureId, label: 'Minibar', amount: 1800 });
  assert.equal(H.balance(H.find(h, departureId), 1), srcBefore);
  assert.equal(H.balance(H.find(h, departure2Id), 1), targetBefore + 1800);
  h = H.apply(h, 'clearRoomRouting', { id: departureId });
  assert.equal(H.find(h, departureId).roomRouting, null);
});

test('card pre-authorization accumulates hold amount', () => {
  let h = H.seed();
  h = H.apply(h, 'authorizeCard', { id: arrivalId, amount: 15000 });
  h = H.apply(h, 'authorizeCard', { id: arrivalId, amount: 5000 });
  assert.equal(H.find(h, arrivalId).authAmount, 20000);
});

test('direct bill creates AR invoice for Company/Agent profile and settles with AR payments', () => {
  let h = H.seed();
  h = H.apply(h, 'guest', { name: 'Madrid Corp SL', kind: 'Company', email: 'ap@madrid.example' });
  const company = h.guests.find((g) => g.name === 'Madrid Corp SL');
  const due = H.balance(H.find(h, departureId), 1);

  assert.throws(() => H.apply(h, 'directBill', { id: departureId, payee: 10001, amount: 1000 }));
  h = H.apply(h, 'directBill', { id: departureId, payee: company.key, amount: due });
  assert.equal(H.balance(H.find(h, departureId), 1), 0);
  assert.equal(h.ar.length, 1);
  assert.equal(h.ar[0].status, 'Open');

  h = H.apply(h, 'arPayment', { invoice: h.ar[0].key, label: 'Training card', amount: 10000 });
  assert.equal(h.ar[0].status, 'Open');
  h = H.apply(h, 'arPayment', { invoice: h.ar[0].key, label: 'Cash', amount: due - 10000 });
  assert.equal(h.ar[0].status, 'Paid');
});

test('cashier closure computes expected tenders, variance, and advances shift', () => {
  let h = H.seed();
  h = H.apply(h, 'payment', { id: departureId, label: 'Cash', amount: 10000 });
  h = H.apply(h, 'payment', { id: departureId, label: 'Training card', amount: 5000 });
  // Opening float is €500 (50000); expected cash drawer is €600 (60000), card is €50 (5000).
  h = H.apply(h, 'closeCashier', { actualCash: 59500, actualCard: 5000, nextFloat: 50000 });
  assert.equal(h.cashier.shift, 2);
  assert.equal(h.cashier.closures[0].cashVariance, -500);
  assert.equal(h.cashier.closures[0].cardVariance, 0);
});

test('upgrade is idempotent across all v1.0.0 fields', () => {
  const legacy = H.seed();
  delete legacy.tasks;
  delete legacy.nextTask;
  delete legacy.ar;
  delete legacy.nextAr;
  delete legacy.cashier;
  Object.values(legacy.rooms).forEach((q) => {
    delete q.features;
    delete q.discrepancy;
  });
  legacy.stays.forEach((r) => {
    delete r.fixedCharges;
    delete r.nextFixed;
    delete r.roomRouting;
    delete r.shareGroup;
    delete r.authAmount;
  });
  const once = H.upgrade(legacy);
  const snap = structuredClone(once);
  assert.deepEqual(H.upgrade(once), snap);
});
