'use strict';
// ============================================================================
// Haven PMS Advanced Operations & Cashiering Views (src/operations.js) — v1.0.0
// ============================================================================
// Implements the complete OPERA Cloud v1.0.0 operational modules:
// - Housekeeping Task Sheets (attendant assignment, credits, completion)
// - Room Discrepancies (Skip / Sleep flagging & resolution)
// - Cashier Shift Closure (expected Cash/Card reconciliation & variance log)
// - Accounts Receivable / Direct Bill (company/agent invoicing & payments)
// - Reservation modals: Room Shares, Cross-Type Upgrades, Fixed Charges,
//   Card Pre-Authorization, Cross-Room Routing, Split Charge, Direct Bill
// - RFC-4180 CSV export for any report table
// ============================================================================

// ----------------------------------------------------------------------------
// Housekeeping Task Sheets
// ----------------------------------------------------------------------------
function taskSheets() {
  const tasks = h.tasks || [];
  const summaryRows = H.attendants
    .map((att) => {
      const assigned = tasks.filter((t) => t.attendant === att);
      const open = assigned.filter((t) => !t.done);
      const credits = assigned.reduce((s, t) => s + t.credits, 0);
      const doneCredits = assigned.filter((t) => t.done).reduce((s, t) => s + t.credits, 0);
      return `<tr><td><b>${esc(att)}</b></td><td>${assigned.length}</td><td>${open.length}</td><td>${doneCredits} / ${credits}</td></tr>`;
    })
    .join('');
  $('#panel').innerHTML =
    '<div class="space stack">' +
    '<div class="tools between"><h2>Housekeeping Task Sheets</h2>' +
    btn('task-new', icon('plus') + 'Assign Task', 'primary') +
    '</div>' +
    table(['Attendant', 'Total rooms', 'Open tasks', 'Credits (done / total)'], summaryRows) +
    '<div class="filters">' +
    select('Filter attendant', 'attFilter', ['All attendants', ...H.attendants], 'All attendants') +
    select('Status', 'taskFilter', ['Open', 'All', 'Done'], 'Open') +
    '</div><div id="task-rows"></div></div>';

  const attSel = $('[name=attFilter]');
  const stSel = $('[name=taskFilter]');
  function refresh() {
    const att = attSel.value;
    const st = stSel.value;
    const list = tasks.filter(
      (t) =>
        (att === 'All attendants' || t.attendant === att) &&
        (st === 'All' || (st === 'Open' ? !t.done : t.done)),
    );
    $('#task-rows').innerHTML = table(
      ['Date', 'Attendant', 'Room', 'Type', 'Credits', 'Current HK', 'Status', 'Action'],
      list
        .map(
          (t) =>
            `<tr><td>${date(t.day)}</td><td>${esc(t.attendant)}</td><td><b>${t.room}</b></td><td>${h.rooms[t.room]?.type || '—'}</td><td>${t.credits}</td><td>${h.rooms[t.room]?.status || '—'}</td><td>${t.done ? badge('Done', 'green') : badge('Open', 'amber')}</td><td>${t.done ? '—' : btn('task-done', 'Mark Clean', 'more', t.key + '-Clean') + ' ' + btn('task-done', 'Inspect', 'link', t.key + '-Inspected')}</td></tr>`,
        )
        .join(''),
    );
  }
  attSel.onchange = refresh;
  stSel.onchange = refresh;
  refresh();
}

function taskForm() {
  const rooms = Object.entries(h.rooms)
    .filter(([, q]) => q.status !== 'Out of order')
    .map(([n, q]) => `<option value="${n}">Room ${n} · ${q.type} (${q.status})</option>`)
    .join('');
  modal(
    'Assign Housekeeping Task',
    select('Attendant', 'attendant', H.attendants) +
      `<label>Room<select name="room" required>${rooms}</select></label>` +
      field('Room credits (1–4)', 'credits', '1', 'number', 'required min="1" max="4"'),
    submit('Assign task'),
    'assignTask',
  );
}

// ----------------------------------------------------------------------------
// Room Discrepancies (Skip / Sleep)
// ----------------------------------------------------------------------------
function discrepancies() {
  const flaggedCount = Object.values(h.rooms).filter((q) => q.discrepancy && q.discrepancy !== 'None').length;
  $('#panel').innerHTML =
    '<div class="space stack">' +
    `<div class="tools between"><h2>Room Discrepancies</h2><strong>${flaggedCount} active discrepancy(s)</strong></div>` +
    note(
      '<b>Skip:</b> Front Office shows Occupied, Housekeeping reports Vacant. ' +
        '<b>Sleep:</b> Front Office shows Vacant, Housekeeping reports Occupied.',
    ) +
    '<div class="filters">' +
    select('View', 'discFilter', ['All rooms', 'Discrepancies only'], 'All rooms') +
    '</div><div id="disc-rows"></div></div>';

  const sel = $('[name=discFilter]');
  function refresh() {
    const only = sel.value === 'Discrepancies only';
    const rows = Object.entries(h.rooms).filter(
      ([, q]) => !only || (q.discrepancy && q.discrepancy !== 'None'),
    );
    $('#disc-rows').innerHTML = table(
      ['Room', 'Room type', 'Front Office', 'Housekeeping', 'Discrepancy', 'Actions'],
      rows
        .map(([n, q]) => {
          const disc = q.discrepancy || 'None';
          const pillColor = disc === 'None' ? '' : 'amber';
          return `<tr><td><b>${n}</b></td><td>${q.type}</td><td>${H.live(h, n) ? 'Occupied' : 'Vacant'}</td><td>${q.status}</td><td>${badge(disc, pillColor)}</td><td>${btn('disc-set', 'Skip', 'link', n + '-Skip')} ${btn('disc-set', 'Sleep', 'link', n + '-Sleep')} ${disc !== 'None' ? btn('disc-set', 'Resolve', 'more', n + '-None') : ''}</td></tr>`;
        })
        .join(''),
    );
  }
  sel.onchange = refresh;
  refresh();
}

// ----------------------------------------------------------------------------
// Cashier Shift Closure
// ----------------------------------------------------------------------------
function cashierClosure() {
  const c = h.cashier;
  const todayLines = h.stays
    .flatMap((s) => s.lines)
    .filter(
      (l) =>
        l.day === h.today &&
        (l.label === 'Cash' ||
          l.label === 'Training card' ||
          l.kind === 'deposit' ||
          l.kind === 'refund'),
    );
  const expectedCash = todayLines
    .filter((l) => l.label.includes('Cash'))
    .reduce((sum, l) => sum - l.amount, 0);
  const expectedCard = todayLines
    .filter((l) => l.label.includes('Training card'))
    .reduce((sum, l) => sum - l.amount, 0);
  const expectedDrawer = c.float + expectedCash;

  const historyRows = (c.closures || [])
    .map(
      (x) =>
        `<tr><td>#${x.shift}</td><td>${date(x.day)}</td><td>${money(x.openingFloat)}</td><td>${money(x.expectedCash)}</td><td>${money(x.actualCash)}</td><td>${badge(money(x.cashVariance), x.cashVariance === 0 ? 'green' : 'amber')}</td><td>${money(x.expectedCard)}</td><td>${money(x.actualCard)}</td><td>${badge(money(x.cardVariance), x.cardVariance === 0 ? 'green' : 'amber')}</td></tr>`,
    )
    .join('');

  $('#panel').innerHTML =
    '<div class="space stack">' +
    `<div class="between"><h2>Cashier Closure · Shift #${c.shift}</h2><small>Opened ${date(c.openedDay)}</small></div>` +
    `<div class="stats">
      <div class="stat"><small>Opening Float</small><b>${money(c.float)}</b></div>
      <div class="stat"><small>Cash Collected Today</small><b>${money(expectedCash)}</b></div>
      <div class="stat"><small>Expected Cash Drawer</small><b>${money(expectedDrawer)}</b></div>
      <div class="stat"><small>Card Batch Today</small><b>${money(expectedCard)}</b></div>
    </div>` +
    `<form id="cashier-form" class="lesson stack" data-task="closeCashier">
      <h3>Close Current Shift</h3>
      <div class="grid">
        ${field('Counted cash in drawer (€)', 'actualCash', (expectedDrawer / 100).toFixed(2), 'number', 'required min="0" step="0.01"')}
        ${field('Counted card batch total (€)', 'actualCard', (expectedCard / 100).toFixed(2), 'number', 'required min="0" step="0.01"')}
        ${field('Next shift opening float (€)', 'nextFloat', (c.float / 100).toFixed(2), 'number', 'required min="0" step="0.01"')}
      </div>
      <div class="row"><button class="primary">Close Shift #${c.shift}</button></div>
    </form>` +
    '<h3>Closed Shift History</h3>' +
    table(
      ['Shift', 'Date', 'Opening Float', 'Exp. Cash', 'Act. Cash', 'Cash Var.', 'Exp. Card', 'Act. Card', 'Card Var.'],
      historyRows,
    ) +
    '</div>';
}

// ----------------------------------------------------------------------------
// Accounts Receivable / Direct Bill Ledger
// ----------------------------------------------------------------------------
function accountsReceivable() {
  const list = h.ar || [];
  const openList = list.filter((x) => x.status === 'Open');
  const outstanding = openList.reduce((s, x) => s + (x.amount - x.paid), 0);
  const collected = list.reduce((s, x) => s + x.paid, 0);

  $('#panel').innerHTML =
    '<div class="space stack">' +
    `<div class="between"><h2>Accounts Receivable</h2>${btn('route', 'New Company / Agent', '', 'New Company / Agent')}</div>` +
    `<div class="stats">
      <div class="stat"><small>Open Invoices</small><b>${openList.length}</b></div>
      <div class="stat"><small>Total Outstanding</small><b>${money(outstanding)}</b></div>
      <div class="stat"><small>Total Collected</small><b>${money(collected)}</b></div>
      <div class="stat"><small>All Invoices</small><b>${list.length}</b></div>
    </div>` +
    table(
      ['Invoice', 'Date', 'Account', 'Guest / Stay', 'Amount', 'Paid', 'Balance', 'Status', 'Action'],
      list
        .map((inv) => {
          const bal = inv.amount - inv.paid;
          return `<tr><td><b>AR-${inv.key}</b></td><td>${date(inv.day)}</td><td>${esc(inv.payeeName)}</td><td>${esc(inv.guestName)} · #${inv.stayId}</td><td>${money(inv.amount)}</td><td>${money(inv.paid)}</td><td>${money(bal)}</td><td>${badge(inv.status, inv.status === 'Paid' ? 'green' : 'amber')}</td><td>${inv.status === 'Open' ? btn('ar-pay', 'Post Payment', 'more', inv.key) : 'Settled'}</td></tr>`;
        })
        .join(''),
    ) +
    '<p class="foot">Transfer guest folio balances to AR using <b>Billing → Direct Bill (AR)</b> (requires a Company or Travel Agent profile).</p>' +
    '</div>';
}

function arPaymentModal(invKey) {
  const inv = (h.ar || []).find((x) => x.key === Number(invKey));
  if (!inv) throw Error('AR invoice not found.');
  const remaining = inv.amount - inv.paid;
  modal(
    'Post AR Payment · AR-' + inv.key,
    note(esc(inv.payeeName) + ' · Open balance ' + money(remaining)) +
      select('Payment method', 'label', methods, methods[0]) +
      field(
        'Amount (€)',
        'amount',
        (remaining / 100).toFixed(2),
        'number',
        'required min="0.01" max="' + (remaining / 100).toFixed(2) + '" step="0.01"',
      ) +
      `<input type="hidden" name="invoice" value="${inv.key}">`,
    submit('Post AR payment'),
    'arPayment',
  );
}

// ----------------------------------------------------------------------------
// Reservation & Billing Modals (Share, Upgrade, Fixed Charges, Pre-Auth, etc.)
// ----------------------------------------------------------------------------
function shareModal(r) {
  if (!r.room) {
    return modal(
      'Room Share',
      note('Assign a room to this reservation before adding a sharing guest.'),
      btn('detail', 'Back', 'plain', r.id),
    );
  }
  const sharers = h.stays.filter((s) => r.shareGroup && s.shareGroup === r.shareGroup);
  const existing = sharers.length
    ? '<h3>Current room sharers</h3>' + listStays(sharers)
    : '';
  modal(
    'Add Room Share · Room ' + r.room,
    summary(r) +
      existing +
      note('Sharing guests occupy the same physical room and count as 1 room in availability.') +
      `<div class="grid">
        ${field('Sharing guest name', 'name', '', 'text', 'required minlength="2" maxlength="70"')}
        ${select('Adults', 'adults', ['1', '2'], '1')}
        ${field('Arrival', 'arrive', date(Math.max(h.today, r.arrive)), 'date', 'required min="' + date(Math.max(h.today, r.arrive)) + '" max="' + date(r.depart - 1) + '"')}
        ${field('Departure', 'depart', date(r.depart), 'date', 'required min="' + date(Math.max(h.today, r.arrive) + 1) + '" max="' + date(r.depart) + '"')}
        ${field('Nightly rate (€, 0 for split)', 'rate', '0.00', 'number', 'required min="0" max="10000" step="0.01"')}
      </div>` +
      (r.state === 'In house'
        ? '<label class="check"><input type="checkbox" name="checkinNow" checked>Check in sharing guest immediately (if arriving today)</label>'
        : ''),
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Add sharer</button>',
    'addShare',
    r.id,
  );
}

function upgradeModal(r) {
  const ref = { ...r, arrive: r.state === 'In house' ? h.today : r.arrive };
  const opts = Object.entries(h.rooms)
    .filter(([n, q]) => n !== r.room && q.status !== 'Out of order')
    .map(([n, q]) => {
      const checkStay = { ...ref, type: q.type };
      const ok = r.state === 'In house' ? H.ready(h, checkStay, n) : H.available(h, checkStay, n);
      const label =
        'Room ' + n + ' · ' + q.type + ' · ' + q.status + ' (' + money(H.price(q.type, r.rateCode)) + ')';
      return `<option value="${n}" ${ok ? '' : 'disabled'}>${esc(label)}${ok ? '' : ' — unavailable'}</option>`;
    })
    .join('');
  modal(
    'Room Upgrade / Move Type',
    summary(r) +
      `<label>Target room (all types)<select name="room" required><option value="">Select target room</option>${opts}</select></label>` +
      '<label class="check"><input type="checkbox" name="keepRate" checked>Keep current nightly rate (complimentary upgrade)</label>' +
      note('If the guest is in house, the previous room will be marked Dirty.'),
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Apply upgrade</button>',
    'upgrade',
    r.id,
  );
}

function fixedChargesModal(r) {
  const rows = (r.fixedCharges || [])
    .map(
      (fc) =>
        `<div class="lesson"><div class="between"><strong>${esc(fc.label)} · ${fc.frequency}</strong><b>${money(fc.amount)}</b></div><small>Posted ${fc.postedDays.length} time(s)</small> ${btn('fixed-delete', 'Delete', 'link danger', r.id + '-' + fc.key)}</div>`,
    )
    .join('');
  modal(
    'Fixed Charges',
    summary(r) +
      (rows || note('No fixed charges. Fixed charges post automatically during Night Audit.')) +
      `<div class="grid">
        ${select('Charge', 'label', H.fixedChargeCodes)}
        ${select('Frequency', 'frequency', ['Daily', 'Once'])}
        ${field('Amount (€)', 'amount', '25.00', 'number', 'required min="0.01" max="10000" step="0.01"')}
      </div>`,
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Add fixed charge</button>',
    'addFixedCharge',
    r.id,
  );
}

function authCardModal(r) {
  modal(
    'Card Pre-Authorization',
    summary(r) +
      note('Current simulated authorization hold: <b>' + money(r.authAmount || 0) + '</b>') +
      field('Additional hold amount (€)', 'amount', (H.estimate(r) / 100).toFixed(2), 'number', 'required min="0.01" step="0.01"'),
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Authorize hold</button>',
    'authorizeCard',
    r.id,
  );
}

function roomRoutingModal(r) {
  const targets = h.stays.filter((s) => H.active(s) && s.id !== r.id);
  const current = r.roomRouting;
  const targetOpts = targets
    .map(
      (s) =>
        `<option value="${s.id}" ${current?.targetStayId === s.id ? 'selected' : ''}>#${s.id} · ${esc(s.name)} ${s.room ? '(Rm ' + s.room + ')' : ''} · ${s.state}</option>`,
    )
    .join('');
  const checks = H.routeCodes
    .map(
      (code) =>
        `<label class="check"><input type="checkbox" name="codes" value="${esc(code)}" ${current?.codes?.includes(code) ? 'checked' : ''}>${esc(code)}</label>`,
    )
    .join('');
  modal(
    'Cross-Room Routing',
    summary(r) +
      (current
        ? note(
            'Active: qualifying charges route to #' +
              current.targetStayId +
              ' (' +
              esc(H.find(h, current.targetStayId)?.name || 'Unknown') +
              ') — ' +
              btn('clear-room-routing', 'Remove cross-room routing', 'link danger', r.id),
          )
        : note('Forward qualifying Window 1 charges to another active reservation’s folio.')) +
      `<label>Target reservation<select name="targetStayId" required><option value="">Select target reservation</option>${targetOpts}</select></label>` +
      '<h3>Transaction codes</h3><div class="grid">' +
      checks +
      '</div>',
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Save cross-room routing</button>',
    'setRoomRouting',
    r.id,
  );
}

function splitChargeModal(r) {
  const charges = r.lines
    .map((l, i) =>
      l.amount > 1 && !l.kind && (l.window || 1) === currentWindow
        ? `<option value="${i}">${fmt(l.day)} · ${esc(l.label)} · ${money(l.amount)}</option>`
        : '',
    )
    .join('');
  modal(
    'Split Charge',
    summary(r) +
      `<label>Charge in window ${currentWindow}<select name="index" required>${charges}</select></label>` +
      field('First split amount (€)', 'amount', '1.00', 'number', 'required min="0.01" step="0.01"') +
      note('The remainder stays as a second line in the same window. Exact cent total is preserved.'),
    btn('window', 'Back', 'plain', r.id + '-' + currentWindow) + '<button class="primary">Split charge</button>',
    'splitCharge',
    r.id,
  );
}

function directBillModal(r) {
  const accounts = h.guests.filter((g) => g.kind === 'Company' || g.kind === 'Travel Agent');
  if (!accounts.length) {
    return modal(
      'Direct Bill (AR)',
      note('Create a Company or Travel Agent profile first under Client Relations → New Company / Agent.'),
      btn('window', 'Back', 'plain', r.id + '-' + currentWindow) +
        btn('company-new', 'New Company / Agent', 'primary'),
    );
  }
  const open = H.balance(r, currentWindow);
  const opts = accounts
    .map((g) => `<option value="${g.key}">${esc(g.name)} [${esc(g.kind)}] · ${g.key}</option>`)
    .join('');
  modal(
    'Direct Bill to Accounts Receivable',
    summary(r) +
      `<label>Company / Travel Agent account<select name="payee" required>${opts}</select></label>` +
      field(
        'Amount to transfer (€)',
        'amount',
        (open / 100).toFixed(2),
        'number',
        'required min="0.01" max="' + (open / 100).toFixed(2) + '" step="0.01"',
      ) +
      note('Settles window ' + currentWindow + ' and creates an open AR invoice.'),
    btn('window', 'Back', 'plain', r.id + '-' + currentWindow) +
      '<button class="primary">Transfer to AR</button>',
    'directBill',
    r.id,
  );
}

// ----------------------------------------------------------------------------
// RFC-4180 CSV Report Exporter (100% offline Blob download)
// ----------------------------------------------------------------------------
function exportReportCsv(name) {
  const tbl = $('#panel table');
  if (!tbl) return toast('No table data to export.');
  const rows = [...tbl.querySelectorAll('tr')].map((tr) =>
    [...tr.querySelectorAll('th,td')]
      .map((cell) => '"' + cell.innerText.replace(/\s+/g, ' ').trim().replace(/"/g, '""') + '"')
      .join(','),
  );
  const blob = new Blob([rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'haven-' + String(name || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + date(h.today) + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Exported CSV report.');
}
