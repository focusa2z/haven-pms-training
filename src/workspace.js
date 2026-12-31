'use strict';
// ============================================================================
// Haven PMS Navigation, Profiles, Sales, Reports, Alerts & Traces (src/workspace.js)
// ============================================================================
// A single route inventory drives both the top application menu and F2 Quick
// Launch. Also contains Guest/Company/Travel Agent profile management, Look to
// Book Sales Screen, Property Availability, Alerts, Traces, Deposits, Billing
// Routing Instructions, Transfers, and Table Reports.
// ============================================================================

const sections = {
  'Client Relations': {
    Profiles: ['Manage Profiles', 'New Guest Profile', 'New Company / Agent'],
  },
  Bookings: {
    Reservations: ['Look to Book Sales Screen', 'Manage Reservation', 'Cancellations', 'No Shows'],
    Blocks: ['Manage Blocks', 'New Block'],
  },
  'Front Desk': {
    '': ['Arrivals', 'In House', 'Departures', 'Queue', 'Checked Out'],
    'Front Desk Workspace': [
      'Room Assignment',
      'Available Room Search',
      'Guest Messages',
      'Wake Up Calls',
      'Traces',
    ],
  },
  Inventory: {
    Availability: ['House Status', 'Property Availability'],
    'Room Management': [
      'Housekeeping Board',
      'Floor Plan',
      'Task Sheets',
      'Discrepancies',
      'Out of Order',
      'Out of Service',
    ],
  },
  Financials: {
    Cashiering: ['Billing', 'Cashier Closure', 'Accounts Receivable', 'Folio History', 'Transaction Research'],
    'End of Day': ['Manage End of Day'],
  },
  Channel: { '': ['Channel Inventory', 'Channel Sell Limits'] },
  Miscellaneous: { '': ['Changes Log', 'Quick Launch'] },
  Reports: { '': ['Run Reports'] },
};

// Maps menu labels to internal [page, tab] tuples used by navigate().
const routes = {
  'Manage Blocks': ['Manage Blocks'],
  'Floor Plan': ['Floor Plan'],
  'House Status': ['House Status'],
  'Channel Inventory': ['Channel Inventory'],
  'Manage Profiles': ['Manage Profiles'],
  'Manage Reservation': ['Reservations'],
  Cancellations: ['Reservations', 'Cancelled'],
  'No Shows': ['Reservations', 'No shows'],
  'Room Assignment': ['Room Assignment'],
  'Available Room Search': ['Available Room Search'],
  'Guest Messages': ['Guest Messages'],
  'Wake Up Calls': ['Wake Up Calls'],
  Traces: ['Traces'],
  'Property Availability': ['Property Availability'],
  'Housekeeping Board': ['Rooms Management'],
  'Task Sheets': ['Task Sheets'],
  Discrepancies: ['Discrepancies'],
  'Out of Order': ['Rooms Management', 'Out of order'],
  'Out of Service': ['Rooms Management', 'Out of service'],
  Billing: ['Cashiering'],
  'Cashier Closure': ['Cashier Closure'],
  'Accounts Receivable': ['Accounts Receivable'],
  'Folio History': ['Cashiering', 'Closed folios'],
  'Transaction Research': ['Transaction Research'],
  'Manage End of Day': ['Financials'],
  'Changes Log': ['Financials', 'Activity log'],
  'Run Reports': ['Run Reports'],
};

// Dispatches a menu or Quick Launch selection to its screen or modal workflow.
function go(label) {
  dialog.close();
  document.querySelectorAll('nav details').forEach((el) => (el.open = false));
  if (label === 'New Block') return blockForm();
  if (label === 'Channel Sell Limits') return limitForm();
  if (label === 'New Guest Profile') return guestForm({ kind: 'Guest' });
  if (label === 'New Company / Agent') return guestForm({ kind: 'Company' });
  if (label === 'Quick Launch') return quick();
  if (label === 'Look to Book Sales Screen') return look();
  if (label === 'Dashboard') return navigate('Dashboard');
  if (routes[label]) return navigate(...routes[label]);
  navigate('Front Desk', label);
}

// Builds the horizontal dropdown navigation bar from the single `sections` map.
function menuHTML() {
  return (
    '<nav class="office">' +
    btn('route', icon('hotel'), '', 'Dashboard', 'aria-label="Dashboard" title="Dashboard"') +
    Object.entries(sections)
      .map(
        ([name, groups]) => `<details><summary>${name}${icon('down')}</summary><div class="fly">
    ${Object.entries(groups)
      .map(
        ([group, items]) =>
          (group ? '<b>' + group + '</b>' : '') + items.map((item) => btn('route', item, '', item)).join(''),
      )
      .join('')}</div></details>`,
      )
      .join('') +
    '</nav>'
  );
}

// Close open header menus on outside click.
document.addEventListener('click', (e) => {
  for (const menu of document.querySelectorAll('nav details[open]'))
    if (!menu.contains(e.target)) menu.open = false;
});

// Global keyboard shortcuts: Escape closes menus, F2 opens Quick Launch,
// and Shift+F3 jumps straight to House Status (matching OPERA Cloud conventions).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('nav details').forEach((el) => (el.open = false));
  if (e.key === 'F2' && !dialog.open) {
    e.preventDefault();
    quick();
  }
  if (e.key === 'F3' && e.shiftKey && !dialog.open) {
    e.preventDefault();
    go('House Status');
  }
});

// Opens the F2 Quick Launch searchable route palette.
function quick() {
  modal(
    'Quick Launch',
    field('Search menu items', 'keyword', '', 'search') + '<div class="grid" id="links"></div>',
  );
  const input = $('[name=keyword]');
  input.oninput = () =>
    ($('#links').innerHTML =
      ['Dashboard', ...Object.values(sections).flatMap((groups) => Object.values(groups).flat())]
        .filter((x) => x.toLowerCase().includes(input.value.toLowerCase()))
        .map((x) => btn('route', x, 'choice', x))
        .join('') || 'No results');
  input.oninput();
  input.focus();
}

// ----------------------------------------------------------------------------
// Dashboard Overview
// ----------------------------------------------------------------------------
function homeScreen() {
  const groups = [
    ['Arrivals', arr(), 'bell'],
    ['In House', inside(), 'bed'],
    ['Departures', due(), 'cal'],
    ['Queue', arr().filter((r) => r.queue), 'time'],
  ];
  const roomEntries = Object.entries(h.rooms);
  const kpis = groups
    .map(
      ([label, list, i]) =>
        `<div class="stat"><div class="between">${icon(i)}${btn('route', label, 'link', label)}</div><b>${list.length}</b><small>${label === 'In House' ? 'Including today’s departures' : label === 'Queue' ? 'Waiting for a room' : label === 'Departures' ? 'Due out today' : 'Expected today'}</small></div>`,
    )
    .join('');
  const summary = H.conditions
    .map(
      (status) =>
        '<div class="between stripe">' +
        status +
        '<b>' +
        roomEntries.filter(([, q]) => q.status === status).length +
        '</b></div>',
    )
    .join('');
  $('#panel').innerHTML =
    `<div class="space stack"><div class="between"><h2>Property overview</h2>${btn('new', icon('plus') + 'New Reservation', 'primary')}</div>
  <div class="stats">${kpis}</div><div class="twoCol"><div class="lesson"><div class="between"><h3>Upcoming arrivals</h3>${btn('route', 'View all', 'link', 'Arrivals')}</div>
  ${table(
    ['Time', 'Guest', 'Room type', 'Room'],
    arr()
      .sort((x, y) => x.eta.localeCompare(y.eta))
      .slice(0, 5)
      .map(
        (r) =>
          '<tr><td>' +
          r.eta +
          '</td><td>' +
          btn('detail', esc(r.name), 'link', r.id) +
          '</td><td>' +
          r.type +
          '</td><td>' +
          btn('assign', r.room || 'Assign', 'link', r.id) +
          '</td></tr>',
      )
      .join(''),
  )}</div>
  <div class="lesson"><div class="between"><h3>Room status</h3>${btn('route', 'Housekeeping Board', 'link', 'Housekeeping Board')}</div>
  ${summary}<div class="between stripe"><strong>Vacant and ready</strong><strong>${roomEntries.filter(([n, q]) => !H.live(h, n) && ['Clean', 'Inspected'].includes(q.status)).length}</strong></div></div></div>
  <div class="row">${['Manage Profiles', 'House Status', 'Property Availability', 'Traces', 'Billing', 'Run Reports'].map((k) => btn('route', k, '', k)).join('')}</div></div>`;
}

// ----------------------------------------------------------------------------
// Profiles (Guest, Company & Travel Agent)
// ----------------------------------------------------------------------------
function directory() {
  $('#panel').innerHTML =
    '<div class="tools between"><h2>Profile Search</h2>' +
    '<div class="row">' +
    btn('company-new', icon('plus') + 'New Company / Agent', '') +
    btn('guest-new', icon('plus') + 'New Guest Profile', 'primary') +
    '</div></div><div class="filters">' +
    field('Name, profile ID, email or phone', 'guestQuery', '', 'search') +
    select('Profile type', 'guestKind', ['All types', ...H.profileKinds], 'All types') +
    '</div><div id="people"></div>';
  const input = $('[name=guestQuery]');
  const kindSelect = $('[name=guestKind]');
  function refreshDirectory() {
    const q = input.value.trim().toLowerCase();
    const kind = kindSelect.value;
    $('#people').innerHTML = table(
      ['Profile ID', 'Name', 'Type', 'VIP', 'Country', 'Email', 'Reservations'],
      h.guests
        .filter(
          (g) =>
            (kind === 'All types' || (g.kind || 'Guest') === kind) &&
            [g.name, g.key, g.phone, g.email, g.kind].join(' ').toLowerCase().includes(q),
        )
        .map(
          (g) =>
            `<tr><td>${g.key}</td><td>${btn('guest-view', esc(g.name), 'link', g.key)}</td><td>${badge(g.kind || 'Guest', (g.kind || 'Guest') === 'Guest' ? '' : 'green')}</td><td>${esc(g.vip)}</td><td>${esc(g.country || '—')}</td><td>${esc(g.email || '—')}</td><td>${h.stays.filter((r) => r.guest === g.key).length}</td></tr>`,
        )
        .join(''),
    );
  }
  input.oninput = refreshDirectory;
  kindSelect.onchange = refreshDirectory;
  refreshDirectory();
}

function guestForm(g = {}, fromBooking = false) {
  const kind = g.kind || 'Guest';
  modal(
    g.key ? 'Edit Profile' : kind === 'Guest' ? 'New Guest Profile' : 'New Company / Agent Profile',
    note('Fictional details only. Profiles are shared across reservations and billing routing payees.') +
      `<input type="hidden" name="guest" value="${g.key || ''}"><div class="grid">
    ${field('Profile name', 'name', g.name, 'text', 'required minlength="2" maxlength="70"')}
    ${select('Profile type', 'kind', H.profileKinds, kind)}
    ${select('VIP', 'vip', ['None', 'VIP 1', 'VIP 2', 'VIP 3'], g.vip)}
    ${field('Email', 'email', g.email, 'email', 'maxlength="100"')}${field('Phone', 'phone', g.phone, 'tel', 'maxlength="25"')}
    ${field('Country', 'country', g.country, 'text', 'maxlength="55"')}${field('Preferences / notes', 'preferences', g.preferences, 'text', 'maxlength="120"')}</div>`,
    (fromBooking ? btn('resume-sale', 'Back to booking', 'plain') : '') + submit('Save profile'),
    fromBooking ? 'sale-guest' : 'guest',
  );
}

const guestById = (id) => h.guests.find((g) => g.key === Number(id));

function guestCard(g) {
  if (!g) return toast('Profile not found.');
  modal(
    'Profile Presentation',
    `<div class="between"><h2>${esc(g.name)} · ${g.key}</h2>${badge(g.kind || 'Guest', (g.kind || 'Guest') === 'Guest' ? '' : 'green')}</div>
  <p>${esc([g.email, g.phone, g.country, g.vip].filter(Boolean).join(' · '))}</p>
  ${g.preferences ? note(esc(g.preferences)) : ''}<h3>Past and future stays</h3>` +
      listStays(h.stays.filter((r) => r.guest === g.key)),
    btn('guest-edit', 'Edit', '', g.key) + btn('guest-book', 'New Reservation', 'primary', g.key),
  );
}

// ----------------------------------------------------------------------------
// Look to Book Sales Screen (Rate Search & Multi-Room Booking)
// ----------------------------------------------------------------------------
let sale;
function look(guest = '', copy = null) {
  sale = {
    guest,
    arrive: h.today,
    nights: copy ? copy.depart - copy.arrive : 1,
    rooms: 1,
    adults: copy?.adults || 1,
    children: copy?.children || 0,
    market: copy?.market || 'Leisure',
    source: copy?.source || 'Direct',
    extra: copy?.extra || 'None',
    method: copy?.method || methods[0],
    eta: copy?.eta || '15:00',
  };
  dialog.close();
  navigate('Look to Book Sales Screen');
}

function rateSearch() {
  const s = sale;
  $('#panel').innerHTML = `<form id="rate-query" class="filters">
    ${field('Arrival', 'arrive', date(s.arrive), 'date', 'required min="' + date(h.today) + '" max="' + date(h.today + 730) + '"')}
    ${field('Nights', 'nights', s.nights, 'number', 'min="1" max="90" required')}
    ${field('Departure', 'depart', date(s.arrive + s.nights), 'date', 'required min="' + date(s.arrive + 1) + '"')}
    ${select('Rooms', 'rooms', [1, 2, 3, 4], s.rooms)}${select('Adults / room', 'adults', [1, 2], s.adults)}${select('Children / room', 'children', [0, 1, 2], s.children)}
    <button class="primary">${icon('search')} Search</button></form>
    <div id="rates"><div class="space">${note('Search for available rates and room types at Hotel Alameda Madrid. Select a rate to continue booking.')}</div></div>`;
  const f = $('#rate-query').elements;
  $('#rate-query').oninput = (e) => {
    const a = H.number(f.arrive.value);
    $('#rates').innerHTML = '';
    if (!Number.isInteger(a)) return;
    f.depart.min = date(a + 1);
    if (e.target === f.depart) f.nights.value = H.number(f.depart.value) - a;
    else if (f.nights.value) f.depart.value = date(a + Number(f.nights.value));
  };
}

function showRates(data) {
  if (data)
    Object.assign(sale, {
      arrive: H.number(data.arrive),
      nights: +data.nights,
      adults: +data.adults,
      rooms: +data.rooms,
      children: +data.children,
    });
  const s = sale;
  // Guard against invalid manual date/night edits before querying room availability.
  if (!Number.isInteger(s.arrive) || !Number.isInteger(s.nights) || s.nights < 1 || s.nights > 90) {
    $('#rates').innerHTML =
      '<div class="space">' + note('Enter a valid arrival date and a stay length of 1–90 nights.') + '</div>';
    return;
  }
  const rows = types
    .map((type, i) => {
      const avail = H.roomCount(h, type, s.arrive, s.arrive + s.nights);
      const cells = Object.keys(H.plans)
        .map((code) => {
          const rate = H.price(type, code) * (s.total ? s.nights : 1);
          return (
            '<td>' +
            (avail < s.rooms ? 'Sold out' : btn('rate', money(rate), 'link', i + '-' + code)) +
            '</td>'
          );
        })
        .join('');
      return '<tr><td><b>' + type + '</b></td><td>' + avail + '</td>' + cells + '</tr>';
    })
    .join('');
  $('#rates').innerHTML =
    `<div class="tools between"><strong>Hotel Alameda Madrid · ${s.nights} night(s)</strong>${btn('rate-mode', s.total ? 'Show nightly rate' : 'Show stay total', 'link')}</div>` +
    table(['Room type', 'Available', 'BAR · Flexible', 'CORP · Corporate', 'ADV · Advance'], rows) +
    '<div class="foot">EUR per room · ' +
    (s.total ? 'Stay total' : 'Nightly rate') +
    ' · Includes training tax. Select a price to review policies.</div>';
}

function rateDetail(id) {
  const [i, code] = id.split('-');
  Object.assign(sale, { type: types[i], rateCode: code, rate: H.price(types[i], code) });
  const policy = {
    BAR: 'Flexible rate. No deposit required.',
    CORP: 'Corporate rate. Verify the company agreement in this exercise.',
    ADV: 'Advance rate. Collect the simulated room deposit after confirmation.',
  };
  modal(
    'Rate details',
    '<h2>' +
      sale.type +
      ' · ' +
      code +
      '</h2>' +
      note(policy[code]) +
      '<p>' +
      money(sale.rate) +
      ' × ' +
      sale.nights +
      ' night(s) × ' +
      sale.rooms +
      ' room(s)</p><h3>Estimated amount ' +
      money(sale.rate * sale.nights * sale.rooms) +
      '</h3>',
    btn('close', 'Back to rates') + btn('resume-sale', 'Select', 'primary'),
  );
}

function saleDetails() {
  const s = sale;
  modal(
    'Stay Information',
    `<div class="between"><h3>${s.type} · ${s.rateCode}</h3><b>${date(s.arrive)} → ${date(s.arrive + s.nights)}</b></div>
  <p>${s.rooms} room(s) · ${s.adults} adult(s) and ${s.children} child(ren) per room · ${money(s.rate)} nightly</p>
  <div class="between"><h3>Guest profile</h3>${btn('sale-new', 'New Profile', 'link')}</div>
  ${field('Search name or profile number', 'profileSearch', '', 'search')}
  <label>Selected profile<select name="guest" required></select></label>
  <div class="grid">${select('Market', 'market', ['Leisure', 'Corporate', 'Group'], s.market)}${select('Source', 'source', ['Direct', 'Telephone', 'Website', 'Travel agent'], s.source)}
  ${select('Package per room / night', 'extra', Object.keys(H.packages), s.extra)}
  ${select('Payment method', 'method', methods, s.method)}${field('Arrival time', 'eta', s.eta, 'time', 'required')}
  ${field('Special requests', 'notes', s.notes, 'text', 'maxlength="300"')}</div><div class="notice" id="sale-total"></div>`,
    btn('close', 'Back to rates') + '<button class="primary">Book Now</button>',
    'book',
  );
  const f = $('#task').elements;
  function refreshProfiles() {
    f.guest.innerHTML =
      '<option value="">Select a guest</option>' +
      h.guests
        .filter((g) => (g.name + ' ' + g.key).toLowerCase().includes(f.profileSearch.value.toLowerCase()))
        .map(
          (g) =>
            '<option value="' +
            g.key +
            '" ' +
            (g.key === +s.guest ? 'selected' : '') +
            '>' +
            esc(g.name) +
            ' · ' +
            g.key +
            '</option>',
        )
        .join('');
  }
  function calculate() {
    $('#sale-total').textContent =
      'Estimated stay total · ' + money((s.rate + H.packages[f.extra.value]) * s.rooms * s.nights);
  }
  refreshProfiles();
  calculate();
  $('#task').oninput = (e) => {
    if (e.target === f.profileSearch) refreshProfiles();
    else {
      s[e.target.name] = e.target.value;
      calculate();
    }
  };
}

// Validates every room in a multi-room booking before committing a single transaction.
function bookRooms(p) {
  const guest = guestById(p.guest);
  if (!guest) throw Error('Select a guest.');
  let next = h;
  for (let i = 0; i < sale.rooms; i++)
    next = H.apply(next, 'reserve', { ...sale, ...p, name: guest.name, depart: sale.arrive + sale.nights });
  return next;
}

// ----------------------------------------------------------------------------
// Availability, Front Desk Work Lists, Messages, Deposits & Transfers
// ----------------------------------------------------------------------------
function availability() {
  const start = h.today + offset + 1;
  const days = Array.from({ length: 7 }, (_, i) => start + i);
  $('#panel').innerHTML =
    '<div class="tools between">' +
    btn('week', 'Previous week', '', '-7') +
    btn('week', 'Today', '', '0') +
    btn('week', 'Next week', '', '7') +
    '</div>' +
    table(
      ['Room type', ...days.map((d) => fmt(d))],
      types
        .map(
          (type) =>
            '<tr><td>' +
            type +
            '</td>' +
            days.map((d) => '<td>' + H.roomCount(h, type, d, d + 1) + '</td>').join('') +
            '</tr>',
        )
        .join(''),
    ) +
    '<p class="foot">Unsold rooms per night. Out-of-order inventory has been deducted.</p>';
}

function workList() {
  const list =
    page === 'Room Assignment'
      ? arr()
      : h.stays.filter((r) => H.active(r) && (page !== 'Wake Up Calls' || r.state === 'In house'));
  $('#panel').innerHTML =
    '<div class="tools between"><strong>' +
    list.length +
    ' reservations</strong>' +
    (page === 'Room Assignment' ? btn('auto-assign', 'Auto-Assign Ready Rooms', 'primary') : '') +
    '</div>' +
    table(
      ['Guest', 'Confirmation', 'Room', 'Status', 'Pending messages', 'Wake-up call', 'Action'],
      list
        .map(
          (
            r,
          ) => `<tr><td>${btn('detail', esc(r.name), 'link', r.id)}</td><td>${r.id}</td><td>${r.room || '—'}</td><td>${pill(r)}</td><td>${r.messages.filter((m) => !m.delivered).length}</td>
    <td>${r.wake ? fmt(r.wake.day) + ' ' + r.wake.time : '—'}</td><td>${page === 'Room Assignment' ? btn('assign', 'Assign room', 'more', r.id) : page === 'Guest Messages' ? btn('message', 'Messages', 'more', r.id) : btn('wake', 'Wake-up call', 'more', r.id)}</td></tr>`,
        )
        .join(''),
    );
}

// ----------------------------------------------------------------------------
// Reservation Alerts & Inter-Departmental Traces
// ----------------------------------------------------------------------------
function alertsModal(r) {
  const items = r.alerts
    .map(
      (a) =>
        `<div class="lesson"><div class="between">${badge(a.area, 'amber')}${btn('alert-delete', 'Delete', 'link danger', r.id + '-' + a.key)}</div><p>${esc(a.text)}</p><small>Added ${date(a.day)}</small></div>`,
    )
    .join('');
  modal(
    'Reservation Alerts',
    summary(r) +
      (items || note('No alerts. Check-In alerts appear on arrival; Check-Out alerts appear in Billing.')) +
      '<div class="grid">' +
      select('Alert area', 'area', H.alertAreas, 'Check-In') +
      field('Alert message', 'text', '', 'text', 'required maxlength="200"') +
      '</div>',
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Add alert</button>',
    'addAlert',
    r.id,
  );
}

function tracesModal(r) {
  const items = r.traces
    .map(
      (t) =>
        `<div class="lesson"><div class="between">${badge(t.department, t.resolved ? 'green' : 'amber')}<small>${date(t.day)}</small></div><p>${esc(t.text)}</p>${t.resolved ? badge('Resolved', 'green') : btn('trace-resolve', 'Resolve', 'link', r.id + '-' + t.key)}</div>`,
    )
    .join('');
  modal(
    'Reservation Traces',
    summary(r) +
      (items || note('No traces yet. Use traces to assign follow-up tasks to hotel departments.')) +
      '<div class="grid">' +
      select('Department', 'department', H.traceDepartments, 'Housekeeping') +
      field(
        'Due date',
        'day',
        date(Math.max(h.today, r.arrive <= h.today ? h.today : r.arrive)),
        'date',
        'required min="' + date(h.today) + '" max="' + date(r.depart) + '"',
      ) +
      '</div>' +
      field('Trace text', 'text', '', 'text', 'required maxlength="240"'),
    btn('detail', 'Back', 'plain', r.id) + '<button class="primary">Add trace</button>',
    'addTrace',
    r.id,
  );
}

// Property-wide Traces Workspace across all active reservations with dept/status filters.
function tracesWorkspace() {
  const allTraces = h.stays
    .filter((r) => H.active(r))
    .flatMap((r) => r.traces.map((t) => ({ ...t, stay: r })))
    .sort((a, b) => Number(a.resolved) - Number(b.resolved) || a.day - b.day);
  $('#panel').innerHTML =
    '<div class="tools between"><h2>Traces Workspace</h2><strong>' +
    allTraces.filter((t) => !t.resolved).length +
    ' open trace(s)</strong></div>' +
    '<div class="filters">' +
    select('Department', 'traceDept', ['All departments', ...H.traceDepartments], 'All departments') +
    select('Status', 'traceStatus', ['Open', 'All', 'Resolved'], 'Open') +
    '</div><div id="trace-rows"></div>';
  const deptSel = $('[name=traceDept]');
  const statusSel = $('[name=traceStatus]');
  function refreshTraces() {
    const dept = deptSel.value;
    const st = statusSel.value;
    const rows = allTraces.filter(
      (t) =>
        (dept === 'All departments' || t.department === dept) &&
        (st === 'All' || (st === 'Open' ? !t.resolved : t.resolved)),
    );
    $('#trace-rows').innerHTML = table(
      ['Date', 'Department', 'Guest', 'Confirmation', 'Room', 'Trace text', 'Status', 'Action'],
      rows
        .map(
          (t) =>
            `<tr><td>${date(t.day)}</td><td>${badge(t.department, t.resolved ? 'green' : 'amber')}</td><td>${btn('detail', esc(t.stay.name), 'link', t.stay.id)}</td><td>${t.stay.id}</td><td>${t.stay.room || '—'}</td><td>${esc(t.text)}</td><td>${t.resolved ? badge('Resolved', 'green') : badge('Open', 'amber')}</td><td>${t.resolved ? btn('traces', 'View', 'link', t.stay.id) : btn('trace-resolve-page', 'Resolve', 'more', t.stay.id + '-' + t.key)}</td></tr>`,
        )
        .join(''),
    );
  }
  deptSel.onchange = refreshTraces;
  statusSel.onchange = refreshTraces;
  refreshTraces();
}

function messages(r) {
  modal(
    'Guest Messages',
    summary(r) +
      r.messages
        .map(
          (m, i) =>
            '<div class="lesson"><p>' +
            esc(m.text) +
            '</p>' +
            (m.delivered
              ? badge('Delivered', 'green')
              : btn('deliver', 'Mark delivered', 'link', r.id + '-' + i)) +
            '</div>',
        )
        .join('') +
      field('New message', 'text', '', 'text', 'required maxlength="240"'),
    submit('Save message'),
    'message',
    r.id,
  );
}

function deposits(r) {
  const credit = Math.max(0, -H.balance(r));
  modal(
    'Deposit Payments',
    summary(r) +
      note('Deposit held · ' + money(credit) + ' / ' + money(H.estimate(r))) +
      select('Transaction', 'operation', credit ? ['Refund', 'Deposit'] : ['Deposit']) +
      select('Payment method', 'label', methods, r.method) +
      field(
        'Amount (€)',
        'amount',
        ((credit || H.estimate(r)) / 100).toFixed(2),
        'number',
        'min="0.01" step="0.01" required',
      ),
    submit('Post transaction'),
    'deposits',
    r.id,
  );
}

let currentWindow = 1;
function transfer(r) {
  const charges = r.lines
    .map((l, i) =>
      l.amount > 0 && !l.kind && (l.window || 1) === currentWindow
        ? '<option value="' +
          i +
          '">' +
          fmt(l.day) +
          ' · ' +
          esc(l.label) +
          ' · ' +
          money(l.amount) +
          '</option>'
        : '',
    )
    .join('');
  modal(
    'Transfer posting',
    summary(r) +
      '<label>Charge in window ' +
      currentWindow +
      '<select name="index" required>' +
      charges +
      '</select></label>' +
      select(
        'To window',
        'target',
        H.windows.filter((w) => w !== currentWindow),
      ),
    submit('Transfer'),
    'transfer',
    r.id,
  );
}

// ----------------------------------------------------------------------------
// Reports & Transaction Research
// ----------------------------------------------------------------------------
function reports() {
  const reportNames = [
    'Arrivals',
    'In House',
    'Departures',
    'Housekeeping',
    'Cashier journal',
    'Guest ledger',
    'Trial balance',
    'AR aging',
    'No shows',
    'Cancellations',
  ];
  const name =
    page === 'Transaction Research' ? 'Cashier journal' : reportNames.includes(tab) ? tab : reportNames[0];
  const toolbar =
    '<div class="tools between"><div class="row">' +
    (page === 'Transaction Research'
      ? '<strong>Cashier journal</strong>'
      : '<select aria-label="Report" id="report">' + options(reportNames, name) + '</select>') +
    '<small>' +
    date(h.today) +
    '</small></div><div class="row">' +
    btn('export-csv', 'Export CSV', '', name) +
    btn('print', 'Print report', 'primary') +
    '</div></div>';
  let result;
  if (name === 'Trial balance') {
    const todayLines = h.stays.flatMap((r) => r.lines).filter((l) => l.day === h.today);
    const buckets = {};
    for (const l of todayLines) {
      const cat = l.kind === 'directBill'
        ? 'Direct Bill (AR)'
        : l.kind === 'adjustment'
          ? 'Adjustments / Rebates'
          : l.amount < 0
            ? 'Payments & Deposits'
            : l.label;
      buckets[cat] = (buckets[cat] || 0) + l.amount;
    }
    const entries = Object.entries(buckets);
    result =
      table(
        ['Category', 'Net amount today'],
        entries.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${money(v)}</td></tr>`).join(''),
      ) +
      '<div class="foot between"><b>' +
      todayLines.length +
      ' posting(s) today</b><b>Total · ' +
      money(entries.reduce((t, [, v]) => t + v, 0)) +
      '</b></div>';
  } else if (name === 'AR aging') {
    const list = h.ar || [];
    result =
      table(
        ['Invoice', 'Date', 'Account', 'Guest', 'Amount', 'Paid', 'Balance', 'Status'],
        list
          .map(
            (inv) =>
              `<tr><td>AR-${inv.key}</td><td>${date(inv.day)}</td><td>${esc(inv.payeeName)}</td><td>${esc(inv.guestName)}</td><td>${money(inv.amount)}</td><td>${money(inv.paid)}</td><td>${money(inv.amount - inv.paid)}</td><td>${inv.status}</td></tr>`,
          )
          .join(''),
      ) +
      '<div class="foot between"><b>' +
      list.length +
      ' invoice(s)</b><b>Outstanding · ' +
      money(list.reduce((t, inv) => t + (inv.amount - inv.paid), 0)) +
      '</b></div>';
  } else if (name === 'Cashier journal') {
    const lines = h.stays
      .flatMap((r) => r.lines.map((l) => ({ ...l, id: r.id, name: r.name })))
      .sort((a, b) => b.day - a.day);
    result = table(
      ['Date', 'Confirmation', 'Guest', 'Window', 'Transaction', 'Amount'],
      lines
        .map(
          (l) =>
            `<tr><td>${date(l.day)}</td><td>${l.id}</td><td>${esc(l.name)}</td><td>${l.window || 1}</td><td>${esc(l.label)}</td><td>${money(l.amount)}</td></tr>`,
        )
        .join(''),
    );
  } else if (name === 'Housekeeping') {
    result = table(
      ['Room', 'Type', 'Occupancy', 'Status'],
      Object.entries(h.rooms)
        .map(
          ([n, q]) =>
            '<tr><td>' +
            n +
            '</td><td>' +
            q.type +
            '</td><td>' +
            (H.live(h, n) ? 'Occupied' : 'Vacant') +
            '</td><td>' +
            q.status +
            '</td></tr>',
        )
        .join(''),
    );
  } else {
    const list = {
      Arrivals: arr(),
      'In House': inside(),
      Departures: due(),
      'Guest ledger': inside(),
      'No shows': h.stays.filter((r) => r.state === 'No show'),
      Cancellations: h.stays.filter((r) => r.state === 'Cancelled'),
    }[name];
    result =
      table(
        ['Confirmation', 'Guest', 'Room', 'Arrival', 'Departure', 'Status', 'Balance'],
        list
          .map(
            (r) =>
              `<tr><td>${r.id}</td><td>${esc(r.name)}</td><td>${r.room || '—'}</td><td>${date(r.arrive)}</td><td>${date(r.depart)}</td><td>${status(r)}</td><td>${money(H.balance(r))}</td></tr>`,
          )
          .join(''),
      ) +
      '<div class="foot between"><b>' +
      list.length +
      ' guests</b><b>Total · ' +
      money(list.reduce((t, r) => t + H.balance(r), 0)) +
      '</b></div>';
  }
  $('#panel').innerHTML = toolbar + result;
}

// Routes workspace pages rendered outside the standard tabbed list template.
function workspace() {
  switch (page) {
    case 'Available Room Search':
      availableRoomForm();
      break;
    case 'Manage Blocks':
      blocks();
      break;
    case 'Floor Plan':
      floorPlan();
      break;
    case 'House Status':
      houseStatus();
      break;
    case 'Task Sheets':
      taskSheets();
      break;
    case 'Discrepancies':
      discrepancies();
      break;
    case 'Cashier Closure':
      cashierClosure();
      break;
    case 'Accounts Receivable':
      accountsReceivable();
      break;
    case 'Traces':
      tracesWorkspace();
      break;
    case 'Channel Inventory':
      channelInventory();
      break;
    case 'Dashboard':
      homeScreen();
      break;
    case 'Look to Book Sales Screen':
      rateSearch();
      break;
    case 'Manage Profiles':
      directory();
      break;
    case 'Property Availability':
      availability();
      break;
    case 'Room Assignment':
    case 'Guest Messages':
    case 'Wake Up Calls':
      workList();
      break;
    case 'Run Reports':
    case 'Transaction Research':
      reports();
      break;
    default:
      return false;
  }
  return true;
}

// ----------------------------------------------------------------------------
// Reservation Action Palette ("I Want To…")
// ----------------------------------------------------------------------------
function guestActions(r) {
  const b = (a, label) => btn(a, label, '', r.id);
  return (
    btn('guest-view', 'Profile', '', r.guest) +
    b('copy', 'Copy reservation') +
    (H.active(r) ? b('routing', 'Routing Instructions (' + r.routing.length + ')') : '') +
    (H.active(r) ? b('room-routing', 'Cross-Room Routing') : '') +
    (H.active(r) ? b('fixed', 'Fixed Charges (' + (r.fixedCharges?.length || 0) + ')') : '') +
    (H.active(r) ? b('upgrade', 'Room Upgrade') : '') +
    (H.active(r) && r.room ? b('share', 'Add Room Share') : '') +
    (H.active(r) ? b('auth', 'Card Pre-Auth') : '') +
    (H.active(r) ? b('alerts', 'Alerts (' + r.alerts.length + ')') : '') +
    (H.active(r) ? b('traces', 'Traces (' + r.traces.filter((t) => !t.resolved).length + ')') : '') +
    (r.state === 'In house' && r.arrive === h.today && r.depart > h.today
      ? b('reverse', 'Reverse Check In')
      : '') +
    (r.state === 'In house' && r.depart > h.today ? b('early', 'Check Out Early') : '') +
    (r.state === 'In house' && !r.block ? b('extend', 'Extend stay') : '') +
    (r.room && H.active(r) ? b('lock', r.locked ? 'Release Do Not Move' : 'Do Not Move') : '') +
    (H.active(r) ? b('message', 'Messages (' + r.messages.filter((m) => !m.delivered).length + ')') : '') +
    (r.state === 'In house' ? b('wake', 'Wake-up call') + b('registration', 'Registration card') : '') +
    (r.state === 'Booked' ? b('deposits', 'Deposit payments') + b('registration', 'Registration card') : '') +
    (r.state === 'Checked out' && r.depart === h.today ? b('reinstateCheckout', 'Reinstate Checked Out') : '') +
    ((r.state === 'Cancelled' && r.arrive >= h.today) ||
    (r.state === 'No show' && r.depart > h.today && !r.block)
      ? b('reinstate', 'Reinstate Reservation')
      : '') +
    (r.state === 'Cancelled' && r.cancellation
      ? note('Cancellation ' + r.cancellation + ' · ' + esc(r.cancelReason))
      : '')
  );
}

function printDocument(r) {
  modal(
    'Registration Card',
    `<h3>Hotel Alameda Madrid</h3>${summary(r)}<p>Room and package estimate · ${money(H.estimate(r))}</p><p>Guest signature __________________________________</p><small>Training sample · Fictional guests only</small>`,
    btn('print', 'Print', 'primary'),
  );
}

// Secondary click action dispatcher delegated from src/app.js openAction().
async function extraAction(a, id, r) {
  switch (a) {
    case 'routing':
      return routingList(r);
    case 'upgrade':
      return upgradeModal(r);
    case 'share':
      return shareModal(r);
    case 'fixed':
      return fixedChargesModal(r);
    case 'fixed-delete': {
      const [stayId, key] = id.split('-').map(Number);
      await persist(H.apply(h, 'removeFixedCharge', { id: stayId, key }));
      render();
      return fixedChargesModal(H.find(h, stayId));
    }
    case 'auth':
      return authCardModal(r);
    case 'room-routing':
      return roomRoutingModal(r);
    case 'clear-room-routing':
      await persist(H.apply(h, 'clearRoomRouting', { id: r.id }));
      render();
      return roomRoutingModal(H.find(h, r.id));
    case 'split-charge':
      return splitChargeModal(r);
    case 'direct-bill':
      return directBillModal(r);
    case 'auto-assign':
      await persist(H.apply(h, 'autoAssign'));
      render();
      return toast(h.log[0].message);
    case 'task-new':
      return taskForm();
    case 'task-done': {
      const [key, nextStatus] = id.split('-');
      await persist(H.apply(h, 'completeTask', { key: Number(key), status: nextStatus }));
      render();
      return toast(h.log[0].message);
    }
    case 'disc-set': {
      const [room, disc] = id.split('-');
      await persist(H.apply(h, 'setDiscrepancy', { room, discrepancy: disc }));
      render();
      return toast(h.log[0].message);
    }
    case 'ar-pay':
      return arPaymentModal(id);
    case 'export-csv':
      return exportReportCsv(id);
    case 'alerts':
      return alertsModal(r);
    case 'alert-delete': {
      const [stayId, key] = id.split('-').map(Number);
      await persist(H.apply(h, 'removeAlert', { id: stayId, key }));
      render();
      return alertsModal(H.find(h, stayId));
    }
    case 'traces':
      return tracesModal(r);
    case 'trace-resolve':
    case 'trace-resolve-page': {
      const [stayId, key] = id.split('-').map(Number);
      await persist(H.apply(h, 'resolveTrace', { id: stayId, key }));
      render();
      if (a === 'trace-resolve') return tracesModal(H.find(h, stayId));
      toast('Trace resolved');
      return;
    }
    case 'reinstateCheckout':
      return modal(
        'Reinstate Checked Out',
        summary(r) +
          note(
            'Return this same-day checked-out reservation to In house status in Room ' +
              esc(r.room) +
              '.',
          ),
        submit('Reinstate stay'),
        'reinstateCheckout',
        r.id,
      );
    case 'route-edit':
    case 'route-delete': {
      const [key, ruleKey] = id.split('-').map(Number);
      const stay = H.find(h, key),
        rule = stay.routing.find((x) => x.key === ruleKey);
      if (a === 'route-edit') return routingEditor(stay, rule);
      return modal(
        'Delete routing instruction',
        note(
          'Stop future routing to window ' +
            rule.target +
            '. Previously posted charges will stay where they are.',
        ) +
          '<input type="hidden" name="key" value="' +
          rule.key +
          '">',
        submit('Delete'),
        'removeRouting',
        key,
      );
    }
    case 'reverse':
      return modal(
        'Reverse Check In',
        summary(r) +
          select('Room options', 'option', ['Retain Room', 'Remove Room']) +
          select('Update Room Status', 'status', ['Dirty', 'Clean', 'Inspected'], h.rooms[r.room].status),
        submit('Reverse Check In'),
        a,
        id,
      );
    case 'early':
      return modal(
        'Check Out Early',
        summary(r) +
          note(
            'Change departure to ' +
              date(h.today) +
              ' and open Billing. No early penalty applies at this training property.',
          ),
        submit('Continue with Early Departure'),
        a,
        id,
      );
    case 'extend':
      return modal(
        'Extend stay',
        summary(r) +
          field(
            'New departure',
            'depart',
            date(r.depart + 1),
            'date',
            'required min="' + date(r.depart + 1) + '" max="' + date(r.arrive + 90) + '"',
          ),
        submit('Extend stay'),
        a,
        id,
      );
    case 'returnCredit':
      return modal(
        'Return unused credit',
        summary(r) +
          note('Return ' + money(-H.balance(r, 1)) + ' from this window.') +
          select('Tender', 'label', methods, r.method),
        submit('Return credit'),
        a,
        id,
      );
    case 'suggest':
      $('#task').elements.room.value = id;
      return;
    case 'lock':
      return modal('Do Not Move', summary(r), submit(r.locked ? 'Release lock' : 'Lock room'), a, id);
    case 'room-info':
      return roomInfo(id);
    case 'pickup':
      return pickupForm(id);
    case 'release':
      return modal(
        'Release remaining rooms',
        note('Booked rooms will be retained. Unused allocation will return to general inventory.') +
          '<input type="hidden" name="block" value="' +
          id +
          '">',
        submit('Release rooms'),
        'release',
      );
    case 'limit':
      return limitForm(...id.split('-').map(Number));
    case 'quick':
      return quick();
    case 'route':
      return go(id);
    case 'print':
      return window.print();
    case 'registration':
      return printDocument(r);
    case 'rate-mode':
      sale.total = !sale.total;
      return showRates();
    case 'rate':
      return rateDetail(id);
    case 'resume-sale':
      return saleDetails();
    case 'sale-new':
      return guestForm({ kind: 'Guest' }, true);
    case 'guest-new':
      return guestForm({ kind: 'Guest' });
    case 'company-new':
      return guestForm({ kind: 'Company' });
    case 'guest-edit':
      return guestForm(guestById(id));
    case 'guest-view':
      return guestCard(guestById(id));
    case 'guest-book':
      return look(+id);
    case 'copy':
      return look(r.guest, r);
    case 'message':
      return messages(r);
    case 'deliver': {
      const [stay, index] = id.split('-');
      await persist(H.apply(h, 'deliver', { id: +stay, index: +index }));
      render();
      return messages(H.find(h, stay));
    }
    case 'wake':
      return modal(
        'Wake Up Call',
        summary(r) +
          field(
            'Date',
            'day',
            date(r.wake?.day || h.today + 1),
            'date',
            'required min="' + date(h.today) + '" max="' + date(r.depart) + '"',
          ) +
          field('Time · clear to cancel', 'time', r.wake?.time || '', 'time') +
          note('This exercise records a request. No phone call is made.'),
        submit('Save request'),
        'wake',
        r.id,
      );
    case 'deposits':
      return deposits(r);
    case 'reinstate':
      return modal(
        'Reinstate reservation',
        summary(r) +
          (r.state === 'No show'
            ? note('Reset arrival to ' + date(h.today) + ' and keep the original departure.')
            : ''),
        submit('Reinstate'),
        'reinstate',
        r.id,
      );
    case 'window': {
      const [key, w] = id.split('-');
      return folio(H.find(h, key), +w);
    }
    case 'transfer':
      return transfer(r);
    case 'calendar':
      dialog.close();
      return navigate('Timeline');
    default:
      throw Error('Unknown command: ' + a);
  }
}

// ----------------------------------------------------------------------------
// Routing Instructions List & Editor (Window 1 → Windows 2–8)
// ----------------------------------------------------------------------------
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function routingList(r) {
  const cards = r.routing
    .map((rule) => {
      const cap =
        rule.mode === 'None' ? 'No limit' : rule.mode === 'Percent' ? rule.value + '%' : money(rule.value);
      const key = r.id + '-' + rule.key;
      const payeeName = guestById(rule.payee)?.name || r.name;
      return `<section class="lesson"><div class="between"><strong>Window ${rule.target} · ${esc(payeeName)}</strong><span>${cap}</span></div>
      <p>${rule.codes.map(esc).join(', ')}</p><small>${rule.entire ? 'Entire stay' : date(rule.begin) + ' – ' + date(rule.end)} · ${rule.days.map((i) => weekdays[i]).join(', ')}</small>
      <div class="row">${btn('route-edit', 'Edit', 'link', key)}${btn('route-delete', 'Delete', 'link danger', key)}</div></section>`;
    })
    .join('');
  modal(
    'Routing Instructions',
    summary(r) + (cards || note('No instructions. Charges stay in the window where you post them.')),
    btn('detail', 'Reservation', 'plain', r.id) +
      (r.state === 'In house' ? btn('folio', 'Billing', '', r.id) : '') +
      btn('route-edit', icon('plus') + 'New', 'primary', r.id),
  );
}

function routingEditor(r, rule) {
  const target = rule?.target || 2;
  const payee = rule?.payee || r.payees[target] || r.guest;
  const dates = 'required min="' + date(r.arrive) + '" max="' + date(r.depart) + '"';
  const checks = (key, values, chosen) =>
    values
      .map((text, i) => {
        const val = key === 'days' ? i : text;
        return (
          '<label class="check"><input type="checkbox" name="' +
          key +
          '" value="' +
          esc(val) +
          '" ' +
          (chosen.includes(val) ? 'checked' : '') +
          '>' +
          esc(text) +
          '</label>'
        );
      })
      .join('');
  modal(
    rule ? 'Edit Routing Instruction' : 'New Routing Instruction',
    `
    <input type="hidden" name="key" value="${rule?.key || ''}">
    <div class="grid">${select('Type · Folio window', 'target', H.windows.slice(1), target)}
    <label>Payee<select name="payee">${h.guests.map((g) => '<option value="' + g.key + '" ' + (g.key === payee ? 'selected' : '') + '>' + esc(g.name) + ' [' + esc(g.kind || 'Guest') + '] · ' + g.key + '</option>').join('')}</select></label></div>
    ${select('Date range', 'range', ['Entire Stay', 'Specific Dates'], rule && !rule.entire ? 'Specific Dates' : 'Entire Stay')}
    <div class="grid" id="route-dates">${field('Begin date', 'begin', date(rule?.begin || r.arrive), 'date', dates)}${field('End date', 'end', date(rule?.end || r.depart), 'date', dates)}</div>
    <div class="row">${checks('days', weekdays, rule?.days || [0, 1, 2, 3, 4, 5, 6])}</div>
    <h3>Transaction codes</h3><div class="grid">${checks('codes', H.routeCodes, rule?.codes || [])}</div>
    <div class="grid">${select('Routing limit', 'mode', ['None', 'Amount', 'Percent'], rule?.mode)}
    ${field('Value (€ or %)', 'value', rule?.mode === 'Amount' ? (rule.value / 100).toFixed(2) : rule?.value || '', 'number', 'required')}</div>
    ${r.state === 'In house' ? '<label class="check"><input type="checkbox" name="refresh">Apply to existing unallocated charges in window 1</label>' : ''}
    ${note('Routing starts in window 1. Amount limits apply across the stay. Earlier splits, payments and deposits remain unchanged.')}`,
    btn('routing', 'Back', 'plain', r.id) + '<button class="primary">Save</button>',
    'routing',
    r.id,
  );
  const f = $('#task').elements;
  function refreshFields() {
    const entire = f.range.value === 'Entire Stay';
    $('#route-dates').style.display = entire ? 'none' : 'grid';
    f.begin.disabled = f.end.disabled = entire;
    f.value.disabled = f.mode.value === 'None';
    const percent = f.mode.value === 'Percent';
    f.value.min = f.value.step = percent ? '1' : '0.01';
    f.value.max = percent ? '100' : '1000000';
  }
  f.target.onchange = () => {
    f.payee.value = r.payees[f.target.value] || r.guest;
  };
  f.range.onchange = f.mode.onchange = refreshFields;
  refreshFields();
}
