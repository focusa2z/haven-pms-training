// ============================================================================
// Haven PMS Training 0.3.0 — Advanced Feature Unit Tests (tests/advanced.test.js)
// Covers Alerts, Traces, Billing Adjustments, Same-Day Checked-Out Reinstatement,
// Out-of-Order metadata, Bulk Housekeeping, Company/Agent profiles, and
// idempotent schema upgrade regressions.
// ============================================================================
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/engine');

const arrivalId = 740281; // Sofia Bennett (arriving today)
const departureId = 740291; // Leon Martin (due out today, €250 balance)

test('alerts can be added and removed with validation', () => {
  let h = H.seed();
  assert.throws(() => H.apply(h, 'addAlert', { id: arrivalId, area: 'Invalid', text: 'Hi' }));
  assert.throws(() => H.apply(h, 'addAlert', { id: arrivalId, area: 'Check-In', text: '   ' }));
  h = H.apply(h, 'addAlert', { id: arrivalId, area: 'Check-In', text: 'Ask for passport copy' });
  assert.equal(H.find(h, arrivalId).alerts.length, 1);
  assert.equal(H.find(h, arrivalId).alerts[0].area, 'Check-In');
  h = H.apply(h, 'removeAlert', { id: arrivalId, key: 1 });
  assert.equal(H.find(h, arrivalId).alerts.length, 0);
  assert.throws(() => H.apply(h, 'removeAlert', { id: arrivalId, key: 1 }));
});

test('traces enforce valid departments, stay date bounds, and single resolution', () => {
  let h = H.seed();
  const stay = H.find(h, arrivalId);
  assert.throws(() =>
    H.apply(h, 'addTrace', { id: arrivalId, department: 'Security', day: h.today, text: 'x' }),
  );
  assert.throws(() =>
    H.apply(h, 'addTrace', { id: arrivalId, department: 'Housekeeping', day: stay.depart + 1, text: 'x' }),
  );
  h = H.apply(h, 'addTrace', {
    id: arrivalId,
    department: 'Housekeeping',
    day: h.today,
    text: 'Place baby cot in room',
  });
  assert.equal(H.find(h, arrivalId).traces.length, 1);
  h = H.apply(h, 'resolveTrace', { id: arrivalId, key: 1 });
  assert.equal(H.find(h, arrivalId).traces[0].resolved, true);
  assert.throws(() => H.apply(h, 'resolveTrace', { id: arrivalId, key: 1 }));
});

test('folio adjustments reduce open balance and reject invalid reasons or over-adjustments', () => {
  let h = H.seed();
  const open = H.balance(H.find(h, departureId), 1);
  assert.throws(() => H.apply(h, 'adjust', { id: departureId, reason: 'Other', amount: 100 }));
  assert.throws(() => H.apply(h, 'adjust', { id: departureId, reason: 'Service recovery', amount: open + 1 }));
  h = H.apply(h, 'adjust', { id: departureId, reason: 'Service recovery', amount: 2000 });
  assert.equal(H.balance(H.find(h, departureId), 1), open - 2000);
  assert.equal(H.find(h, departureId).lines.at(-1).kind, 'adjustment');
});

test('same-day checked-out reservation can be reinstated only when room is free and in service', () => {
  let h = H.seed();
  const open = H.balance(H.find(h, departureId), 1);
  h = H.apply(h, 'payment', { id: departureId, amount: open, label: 'Cash' });
  h = H.apply(h, 'checkout', { id: departureId });
  assert.equal(H.find(h, departureId).state, 'Checked out');
  assert.equal(h.rooms['101'].status, 'Dirty');

  // Cannot reinstate if room 101 was placed Out of order (simulating direct OOO state).
  const ooo = structuredClone(h);
  ooo.rooms['101'].status = 'Out of order';
  assert.throws(() => H.apply(ooo, 'reinstateCheckout', { id: departureId }), /out of order/i);

  // Also cannot reinstate if another guest is now checked into room 101.
  const occ = structuredClone(h);
  occ.stays.push({
    id: 999999,
    name: 'New Guest',
    room: '101',
    state: 'In house',
    arrive: occ.today,
    depart: occ.today + 1,
    lines: [],
  });
  assert.throws(() => H.apply(occ, 'reinstateCheckout', { id: departureId }), /occupied/i);

  // Succeeds while room is vacant and in service.
  h = H.apply(h, 'reinstateCheckout', { id: departureId });
  assert.equal(H.find(h, departureId).state, 'In house');
});

test('out-of-order metadata is saved, validated, and cleared when returned to service', () => {
  let h = H.seed();
  assert.throws(() =>
    H.apply(h, 'clean', { room: '202', status: 'Out of order', oooReturn: h.today - 1 }),
  );
  h = H.apply(h, 'clean', {
    room: '202',
    status: 'Out of order',
    oooReason: 'Deep carpet clean',
    oooReturn: h.today + 2,
  });
  assert.equal(h.rooms['202'].oooReason, 'Deep carpet clean');
  assert.equal(h.rooms['202'].oooReturn, h.today + 2);

  h = H.apply(h, 'clean', { room: '202', status: 'Clean' });
  assert.equal(h.rooms['202'].oooReason, '');
  assert.equal(h.rooms['202'].oooReturn, null);
});

test('bulkClean updates multiple rooms and rejects Out of order rooms', () => {
  let h = H.seed();
  assert.throws(() => H.apply(h, 'bulkClean', { rooms: [], status: 'Clean' }));
  assert.throws(() => H.apply(h, 'bulkClean', { rooms: ['102', '408'], status: 'Clean' }), /Out of order/);
  assert.throws(() => H.apply(h, 'bulkClean', { rooms: ['102'], status: 'Out of order' }));

  h = H.apply(h, 'bulkClean', { rooms: ['102', '203', '304'], status: 'Inspected' });
  assert.equal(h.rooms['102'].status, 'Inspected');
  assert.equal(h.rooms['203'].status, 'Inspected');
  assert.equal(h.rooms['304'].status, 'Inspected');
});

test('company and travel agent profiles can be created and used as routing payees', () => {
  let h = H.seed();
  assert.throws(() => H.apply(h, 'guest', { name: 'Bad Type', kind: 'Vendor' }));
  h = H.apply(h, 'guest', { name: 'Acme Travel SL', kind: 'Company', email: 'billing@acme.example' });
  const company = h.guests.find((g) => g.name === 'Acme Travel SL');
  assert.equal(company.kind, 'Company');

  h = H.apply(h, 'routing', {
    id: departureId,
    target: 2,
    payee: company.key,
    mode: 'None',
    value: 0,
    entire: true,
    begin: H.find(h, departureId).arrive,
    end: H.find(h, departureId).depart,
    days: [0, 1, 2, 3, 4, 5, 6],
    codes: ['Minibar'],
  });
  h = H.apply(h, 'charge', { id: departureId, label: 'Minibar', amount: 1500 });
  assert.equal(H.balance(H.find(h, departureId), 2), 1500);
  assert.equal(H.find(h, departureId).payees[2], company.key);
});

test('upgrade is idempotent across all 0.3.0 fields', () => {
  const legacy = H.seed();
  legacy.guests.forEach((g) => delete g.kind);
  Object.values(legacy.rooms).forEach((q) => {
    delete q.oooReason;
    delete q.oooReturn;
  });
  legacy.stays.forEach((r) => {
    delete r.alerts;
    delete r.traces;
    delete r.nextAlert;
    delete r.nextTrace;
  });
  const once = H.upgrade(legacy);
  const snapshot = structuredClone(once);
  const twice = H.upgrade(once);
  assert.deepEqual(twice, snapshot);
});
