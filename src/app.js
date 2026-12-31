'use strict';
// ============================================================================
// Haven PMS Main Application Shell & Persistence (src/app.js) — Version 0.3.0
// ============================================================================
// Coordinates:
// - IndexedDB storage with optimistic revision locking (8 isolated trainee slots)
// - Shared HTML rendering primitives (buttons, fields, badges, tables, dialogs)
// - Front Desk list views, Housekeeping Board (+ Bulk Update), Timeline, Billing
// - End of Day (Night Audit), Practice Guide (5 core + 3 advanced exercises)
// - Global click / change / submit event delegation to Hotel.apply()
// ============================================================================

const $ = (s) => document.querySelector(s),
  H = Hotel,
  dialog = $('#modal');

// Escapes untrusted strings before interpolating into HTML templates.
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (c) => ((c || 0) / 100).toLocaleString('en-IE', { style: 'currency', currency: 'EUR' });
const fmt = (d, long = false) =>
  new Date(d * 86400000).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: long ? 'long' : 'short',
    ...(long ? { year: 'numeric', weekday: 'long' } : {}),
  });
const btn = (a, t, c = '', id = '', attrs = '') =>
  `<button type="button" class="${c}" data-action="${a}" data-id="${id}" ${attrs}>${t}</button>`;
const options = (a, v) => a.map((x) => `<option ${v === x ? 'selected' : ''}>${esc(x)}</option>`).join('');
const field = (label, key, value = '', type = 'text', extra = '') =>
  `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const select = (label, key, values, v) =>
  `<label>${label}<select name="${key}">${options(values, v)}</select></label>`;
const badge = (label, color = '') => `<span class="badge ${color}">${esc(label)}</span>`;
const table = (heads, rows) =>
  `<div class="scroll"><table><thead><tr>${heads.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${rows || '<tr><td class="empty" colspan="' + heads.length + '">No matching records</td></tr>'}</tbody></table></div>`;
const note = (t) => '<div class="notice">' + t + '</div>';
const types = Object.keys(H.types),
  methods = H.methods,
  date = H.date;

// Global UI state (persisted hotel data lives in IndexedDB per trainee slot 1–8).
let page = 'Front Desk',
  tab = 'Arrivals',
  filter = {},
  order = 'Default',
  offset = -1,
  db,
  profile = 1,
  revision = 0,
  h,
  busy = false,
  timer;

// ----------------------------------------------------------------------------
// IndexedDB Storage with Optimistic Concurrency Control
// ----------------------------------------------------------------------------
const read = (key) =>
  new Promise((resolve, reject) => {
    const req = db.transaction('hotels').objectStore('hotels').get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function openProfile(key) {
  const record = await read(key);
  profile = key;
  revision = record?.revision || 0;
  h = H.upgrade(record?.hotel || H.seed());
  localStorage.setItem('trainee', String(key));
  dialog.close();
  navigate('Dashboard');
}

// Writes `next` only if the stored revision matches our in-memory revision,
// preventing silent overwrites if two windows are accidentally open at once.
function persist(next) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('hotels', 'readwrite'),
      os = tx.objectStore('hotels'),
      req = os.get(profile);
    req.onsuccess = () => {
      if ((req.result?.revision || 0) !== revision) {
        tx.abort();
        return;
      }
      os.put({ revision: revision + 1, hotel: next }, profile);
    };
    tx.oncomplete = () => {
      revision++;
      h = next;
      resolve();
    };
    tx.onabort = () => reject(Error('Save failed. Close other copies and reopen Haven before continuing.'));
  });
}

function toast(text) {
  clearTimeout(timer);
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  timer = setTimeout(() => ($('#toast').hidden = true), 4200);
}

// Opens a modal <dialog> bound to an optional form submit task (`data-task`).
function modal(title, content, actions = '', submit = '', id = '') {
  $('#toast').hidden = true;
  dialog.classList.toggle(
    'wide',
    [
      'Billing · Guest folio',
      'Stay Information',
      'Check In Reservation',
      'Reservation overview',
      'Quick Launch',
    ].includes(title),
  );
  dialog.innerHTML = `<form id="task" data-task="${submit}" data-id="${id}">
    <div class="dhead between"><h2>${esc(title)}</h2>${btn('close', icon('close'), 'plain', '', 'aria-label="Close"')}</div>
    <div class="space stack">${content}</div><div class="error" role="alert"></div>
    ${actions ? '<div class="actions">' + actions + '</div>' : ''}</form>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.querySelector('button').focus({ preventScroll: true });
}

const submit = (t, disabled = false) =>
  btn('close', 'Cancel', 'plain') + `<button class="primary" ${disabled ? 'disabled' : ''}>${t}</button>`;
const arr = () => h.stays.filter((r) => r.state === 'Booked' && r.arrive === h.today);
const inside = () => h.stays.filter((r) => r.state === 'In house');
const due = () => inside().filter((r) => r.depart === h.today);
const status = (r) =>
  r.state === 'Booked'
    ? r.queue
      ? 'On queue'
      : r.arrive === h.today
        ? 'Due in'
        : 'Reserved'
    : r.state === 'In house' && r.depart === h.today
      ? 'Due out'
      : r.state;
const pill = (r) =>
  badge(
    status(r),
    r.queue || status(r) === 'Due out'
      ? 'amber'
      : r.state === 'In house'
        ? 'green'
        : !H.active(r)
          ? 'gray'
          : '',
  );

// ----------------------------------------------------------------------------
// Guided Practice Exercises (5 core tracked in header + 3 advanced)
// ----------------------------------------------------------------------------
function tasks() {
  const done = (a, id) => h.log.some((x) => x.action === a && (!id || x.id === id));
  const arrivalRoom = (id, rooms) =>
    H.find(h, id).state !== 'Booked' &&
    h.log.some((x) => x.action === 'checkin' && x.id === id && rooms.includes(x.room));
  const service = h.log.some(
    (x) => x.action === 'clean' && x.room === '102' && ['Clean', 'Inspected'].includes(x.status),
  );
  return [
    [
      'Check in Sofia Bennett',
      'Find confirmation 740281 in Arrivals. Assign a ready Deluxe King on floor 2, verify payment and complete check-in.',
      arrivalRoom(740281, ['204', '205']),
      'Front Desk',
      'Arrivals',
    ],
    [
      'Clear the waiting guest',
      'Oliver Hayes is on queue. Mark 102 Clean on the housekeeping board after simulated service, then check Oliver in to 102.',
      service && arrivalRoom(740282, ['102']),
      'Rooms Management',
    ],
    [
      'Settle a departure',
      'Open Leon Martin’s bill. Post €12 for the minibar, collect the full balance, then check him out.',
      H.find(h, 740291).state === 'Checked out' &&
        H.find(h, 740291).lines.some((l) => l.label === 'Minibar' && l.amount === 1200),
      'Front Desk',
      'Departures',
    ],
    [
      'Make a new booking',
      'Create a reservation for a fictional guest and assign a room. Review it under Reservations.',
      h.log.some((x) => x.action === 'assign' && x.id >= 740302 && x.room),
      'Reservations',
    ],
    [
      'Close the day',
      'Complete the remaining departures. Resolve arrivals or let the audit mark them as no-shows. Run End of Day to post room charges.',
      done('audit'),
      'Financials',
    ],
  ];
}

// Optional advanced workflows using v1.0.0 features (rendered in `.lesson-adv` cards).
function advancedTasks() {
  return [
    [
      'Set a Check-In Alert & Department Trace',
      'Open any arrival, add a Check-In alert, and create a Housekeeping or Concierge trace. View and resolve it in Front Desk → Traces.',
      h.log.some((x) => x.action === 'addAlert') && h.log.some((x) => x.action === 'resolveTrace'),
      'Traces',
    ],
    [
      'Post a Folio Adjustment & Company Routing',
      'Create a Company profile, route a charge to window 2 using that company as payee, or post a service recovery adjustment in Billing.',
      h.log.some((x) => x.action === 'adjust') && h.guests.some((g) => g.kind === 'Company'),
      'Manage Profiles',
    ],
    [
      'Run Bulk Housekeeping & Review House Status',
      'Open Housekeeping Board → Bulk Update Status to clean multiple rooms at once, then press Shift+F3 to verify occupancy in House Status.',
      h.log.some((x) => x.action === 'bulkClean'),
      'House Status',
    ],
    [
      'Room Share, Cross-Type Upgrade & Fixed Charges',
      'Assign a room, add a sharing guest, try a complimentary cross-type upgrade, or attach a Daily/Once fixed charge.',
      h.log.some((x) => x.action === 'addShare' || x.action === 'upgrade' || x.action === 'addFixedCharge'),
      'Room Assignment',
    ],
    [
      'Task Sheets & Room Discrepancies',
      'Assign a room to an attendant on Task Sheets, complete it as Inspected, and flag/resolve a Skip or Sleep discrepancy.',
      h.log.some((x) => x.action === 'completeTask' || x.action === 'setDiscrepancy'),
      'Task Sheets',
    ],
    [
      'Direct Bill (AR) & Cashier Closure',
      'Transfer a folio balance to a Company/Agent AR invoice in Billing, post payment in Accounts Receivable, and close Cashier Shift #1.',
      h.log.some((x) => x.action === 'directBill' || x.action === 'closeCashier'),
      'Cashier Closure',
    ],
  ];
}

// ----------------------------------------------------------------------------
// Page Navigation & Primary Shell Rendering
// ----------------------------------------------------------------------------
function navigate(p, t) {
  page = p;
  tab =
    t ||
    {
      'Front Desk': 'Arrivals',
      Reservations: 'All reservations',
      'Rooms Management': 'All rooms',
      Cashiering: 'Open folios',
      Financials: 'Overview',
    }[page] ||
    '';
  filter = {};
  order = 'Default';
  offset = -1;
  render();
  window.scrollTo(0, 0);
}

function render() {
  const progress = tasks().filter((x) => x[2]).length;
  document.body.classList.toggle('operations', page === 'Timeline');
  const menu =
    page === 'Timeline'
      ? {
          Timeline: 'timeline',
          'Operations dashboard': 'chart',
          'Find reservation': 'search',
          'Front Desk': 'bell',
        }
      : null;
  $('#top').innerHTML =
    `<div class="bar"><span class="brand">${icon('bell')}Haven <small>PMS</small></span><div class="hotel">${icon('hotel')}Hotel Alameda Madrid</div>
  <span class="grow"></span>${btn('quick', icon('search') + 'Quick Launch · F2')}${btn('guide', icon('book') + 'Practice guide &nbsp; ' + progress + '/5', 'guide')}
  ${btn('profile', '<span class="avatar">T' + profile + '</span>Trainee ' + profile + icon('down'))}</div>
  ${
    menu
      ? `<nav>${Object.entries(menu)
          .map(([p, i]) =>
            btn(
              'page',
              icon(i) + (page === 'Timeline' && p === 'Front Desk' ? 'Back to Front Desk' : p),
              page === p ? 'on' : '',
              p,
            ),
          )
          .join('')}</nav>`
      : menuHTML()
  }`;
  $('#main').innerHTML =
    `<section class="hero">${skyline()}<div><h1>${page}</h1><div class="row">${icon('cal')}Business date <b>${fmt(h.today, true)}</b></div></div></section><section class="panel" id="panel"></section>`;
  if (workspace()) return;
  if (page === 'Timeline') return timeline();
  if (page === 'Financials') return financials();
  if (page === 'Rooms Management') return rooms();

  const tabs =
    page === 'Front Desk'
      ? {
          Arrivals: arr(),
          'In House': inside(),
          Departures: due(),
          Queue: arr().filter((r) => r.queue),
          'Checked Out': h.stays.filter((r) => r.state === 'Checked out'),
        }
      : page === 'Cashiering'
        ? { 'Open folios': inside(), 'Closed folios': h.stays.filter((r) => r.state === 'Checked out') }
        : {
            'All reservations': h.stays,
            Future: h.stays.filter((r) => r.arrive > h.today && H.active(r)),
            Cancelled: h.stays.filter((r) => r.state === 'Cancelled'),
            'No shows': h.stays.filter((r) => r.state === 'No show'),
          };
  $('#panel').innerHTML =
    tabbar(tabs, btn('new', icon('plus') + 'New Reservation', 'primary')) +
    `<form class="filters" id="filters"><label>Guest name or room<div class="search">${icon('search')}<input type="search" name="q" placeholder="Search name or room number" value="${esc(filter.q)}"></div></label>
    ${field('Confirmation number', 'confirmation', filter.confirmation, 'search', 'placeholder="Enter confirmation number"')}
    ${select('Room type', 'type', ['All room types', ...types], filter.type)}
    <button class="primary">${icon('search')}Search</button>${btn('clear', 'Reset', 'link')}</form><div id="results"></div>`;
  const arrival = ['Arrivals', 'Queue'].includes(tab);
  let rows = tabs[tab].filter(
    (r) =>
      (r.name + ' ' + r.room).toLowerCase().includes((filter.q || '').trim().toLowerCase()) &&
      String(r.id).includes((filter.confirmation || '').trim()) &&
      (!types.includes(filter.type) || r.type === filter.type),
  );
  rows.sort((a, b) =>
    order === 'Guest name'
      ? a.name.localeCompare(b.name)
      : order === 'Room'
        ? Number(a.room || 999) - Number(b.room || 999)
        : order === 'Departure'
          ? a.depart - b.depart
          : arrival
            ? a.eta.localeCompare(b.eta)
            : a.arrive - b.arrive,
  );
  const billing = page === 'Cashiering' || tab === 'Departures' || tab === 'In House';
  $('#results').innerHTML =
    `<div class="tools between"><strong>${page === 'Cashiering' ? 'Folios' : 'Reservations'} <small>(${rows.length})</small></strong><div class="row">${icon('sort')}<small>Sort by</small><select id="sort" aria-label="Sort reservations">${options([arrival ? 'Arrival time' : 'Arrival date', 'Guest name', 'Room', 'Departure'], order)}</select></div></div>` +
    table(
      [
        'Guest name',
        'Confirmation',
        arrival ? 'Arrival time' : 'Arrival',
        'Departure',
        'Room type',
        'Room',
        billing ? 'Balance' : 'Guests',
        'Status',
        'Actions',
      ],
      rows
        .map((r) => {
          const room = r.room
            ? '<span class="room ' +
              (h.rooms[r.room].status === 'Dirty' ? 'dirty' : '') +
              '">' +
              (H.active(r) ? '<i></i>' : '') +
              r.room +
              '</span>'
            : 'Assign';
          return `<tr><td>${btn(page === 'Cashiering' ? 'folio' : 'detail', esc(r.name), 'link', r.id)}</td><td>${r.id}</td>
    <td>${arrival ? r.eta : fmt(r.arrive)}</td><td>${fmt(r.depart)}</td><td>${r.type}</td>
    <td>${r.state === 'Booked' ? btn('assign', room, 'link', r.id) : r.room || '—'}</td>
    <td>${billing ? money(H.balance(r)) : icon('person') + ' ' + (r.adults + r.children)}</td><td>${pill(r)}</td>
    <td>${btn('detail', 'I Want To… ' + icon('down'), 'more', r.id)}</td></tr>`;
        })
        .join(''),
    ) +
    `<div class="foot between"><span>${rows.length} of ${tabs[tab].length} records</span><span>Training property · Simulated transactions only</span></div>`;
}

function tabbar(tabs, extra = '') {
  return (
    '<div class="tabs">' +
    Object.entries(tabs)
      .map(([k, v]) =>
        btn('tab', k + (v ? '<span class="count">' + v.length + '</span>' : ''), tab === k ? 'on' : '', k),
      )
      .join('') +
    '<span class="grow"></span>' +
    extra +
    '</div>'
  );
}

// ----------------------------------------------------------------------------
// Housekeeping Board & Bulk Room Status Modal
// ----------------------------------------------------------------------------
function rooms() {
  const list = Object.entries(h.rooms),
    tabs = {
      'All rooms': list,
      Vacant: list.filter(([n]) => !H.live(h, n)),
      Occupied: list.filter(([n]) => H.live(h, n)),
      Dirty: list.filter(([, q]) => q.status === 'Dirty'),
      'Out of order': list.filter(([, q]) => q.status === 'Out of order'),
      'Out of service': list.filter(([, q]) => q.status === 'Out of service'),
    };
  $('#panel').innerHTML =
    tabbar(tabs) +
    '<div class="tools between"><strong>Housekeeping Board</strong>' +
    btn('bulk-clean', 'Bulk Update Status', 'primary') +
    '</div>' +
    table(
      ['Room', 'Room type', 'Front office', 'Housekeeping', 'Current guest', 'Arriving today', 'Actions'],
      tabs[tab]
        .map(([n, q]) => {
          const current = H.live(h, n),
            next = arr().find((r) => r.room === n);
          const hkExtra =
            (q.status === 'Out of order' || q.status === 'Out of service') &&
            (q.oooReason || q.oooReturn !== null)
              ? `<br><small>${esc(q.oooReason || 'Maintenance')}${q.oooReturn !== null && q.oooReturn !== undefined ? ' · return ' + date(q.oooReturn) : ''}</small>`
              : '';
          const statusColor =
            q.status === 'Dirty'
              ? 'amber'
              : q.status === 'Out of order'
                ? 'gray'
                : q.status === 'Out of service'
                  ? 'amber'
                  : 'green';
          return `<tr><td><b>${n}</b></td><td>${q.type}</td><td>${current ? 'Occupied' : 'Vacant'}</td>
    <td>${badge(q.status, statusColor)}${hkExtra}</td>
    ${[current, next].map((r) => '<td>' + (r ? btn('detail', esc(r.name), 'link', r.id) : '—') + '</td>').join('')}
    <td>${btn('clean', 'Update status', 'more', n)}</td></tr>`;
        })
        .join(''),
    );
}

function bulkCleanModal() {
  const selectable = Object.entries(h.rooms).filter(([, q]) => q.status !== 'Out of order');
  const checks = selectable
    .map(
      ([n, q]) =>
        `<label class="check" data-floor="${n[0]}" data-status="${q.status}"><input type="checkbox" name="rooms" value="${n}">${n} · ${q.status}</label>`,
    )
    .join('');
  modal(
    'Bulk Update Room Status',
    '<div class="grid">' +
      select('Filter floor', 'floorFilter', ['All floors', 'Floor 1', 'Floor 2', 'Floor 3', 'Floor 4']) +
      select('New status', 'status', ['Clean', 'Inspected', 'Dirty'], 'Clean') +
      '</div><div class="row">' +
      btn('bulk-dirty', 'Select all Dirty', 'link') +
      btn('bulk-clear', 'Clear selection', 'link') +
      '</div><div class="grid" id="bulk-rooms">' +
      checks +
      '</div>' +
      note('Out-of-order rooms are excluded and must be returned to service individually.'),
    submit('Apply status'),
    'bulkClean',
  );
  const f = $('#task').elements;
  f.floorFilter.onchange = () => {
    const selected = f.floorFilter.value;
    document.querySelectorAll('#bulk-rooms label').forEach((lbl) => {
      lbl.style.display = selected === 'All floors' || selected === 'Floor ' + lbl.dataset.floor ? 'flex' : 'none';
    });
  };
}

// ----------------------------------------------------------------------------
// Room Calendar (Timeline), Operations Dashboard & Quick Lookup
// ----------------------------------------------------------------------------
function manage(r) {
  return (
    `<div class="grid"><div class="lesson stack"><h3>Stay details</h3><div>${esc(r.name)}<br><small>#${r.id} · ${r.adults} adult(s)</small></div>
    <div>${r.type}<br>${r.room ? 'Space ' + r.room + ' · ' + h.rooms[r.room].status : 'No space assigned'}</div>
    <div>${money(r.rate)} per night</div></div>
    <div class="lesson stack"><h3>Status</h3><span>${pill(r)}</span>
    <div>Start<br><b>${date(r.arrive)} · ${r.eta}</b></div><div>End<br><b>${date(r.depart)} · 12:00</b></div></div></div>` +
    (r.notes ? note(esc(r.notes)) : '')
  );
}

function listStays(list) {
  return table(
    ['Guest', 'Space', 'Status', ''],
    list
      .map(
        (r) =>
          '<tr><td>' +
          esc(r.name) +
          '</td><td>' +
          (r.room || '—') +
          '</td><td>' +
          pill(r) +
          '</td><td>' +
          btn('smart', 'Open', 'link', r.id) +
          '</td></tr>',
      )
      .join(''),
  );
}

function dashboard(selected = 'Arrivals') {
  const groups = {
    Arrivals: arr(),
    Departures: due(),
    Staying: inside().filter((r) => r.depart > h.today),
    Unassigned: h.stays.filter((r) => H.active(r) && !r.room),
  };
  modal(
    'Operations dashboard',
    '<div class="grid">' +
      Object.entries(groups)
        .map(([k, rs]) => btn('overview', k + ' · ' + rs.length, k === selected ? 'primary' : '', k))
        .join('') +
      '</div>' +
      listStays(groups[selected]),
  );
}

function lookup() {
  modal(
    'Find reservation',
    field('Guest name, space or confirmation', 'query', '', 'search') + '<div id="matches"></div>',
  );
  const input = $('[name=query]');
  input.oninput = () =>
    ($('#matches').innerHTML = listStays(
      h.stays.filter((r) =>
        (r.name + ' ' + r.id + ' ' + r.room).toLowerCase().includes(input.value.trim().toLowerCase()),
      ),
    ));
  input.oninput();
  input.focus();
}

function timeline() {
  const a = h.today + offset,
    unassigned = h.stays.filter((r) => H.active(r) && !r.room && r.arrive < a + 7 && r.depart > a);
  const grid = (v, x, y, w = 1, c = 'cell') =>
    `<div class="${c}" style="grid-area:${y}/${x}/span 1/span ${w}">${v}</div>`;
  let s = grid('Room / space', 1, 1);
  for (let i = 0; i < 7; i++)
    s += grid('<b>' + fmt(a + i) + '</b>', i + 2, 1, 1, 'cell ' + (a + i === h.today ? 'today' : ''));
  let y = 1;
  for (const [n, q] of Object.entries(h.rooms).sort((a, b) => a[1].type.localeCompare(b[1].type))) {
    y++;
    s += grid(btn('clean', n, 'link', n) + ' <small>' + q.type + '</small>', 1, y);
    for (let i = 0; i < 7; i++)
      s += grid(
        q.status === 'Out of order' ? 'Unavailable' : '',
        i + 2,
        y,
        1,
        'cell ' + (a + i === h.today ? 'today' : ''),
      );
    for (const r of h.stays.filter((r) => r.room === n && H.active(r) && r.arrive < a + 7 && r.depart > a)) {
      const x = Math.max(0, r.arrive - a),
        w = Math.min(7, r.depart - a) - x;
      s += btn(
        'smart',
        '<span>' + esc(r.name) + '</span>',
        'track ' + (r.state === 'In house' ? 'occupied' : ''),
        r.id,
        'style="grid-area:' + y + '/' + (x + 2) + '/span 1/span ' + w + '" title="' + esc(r.name) + '"',
      );
    }
  }
  $('#panel').innerHTML =
    `<div class="tools between"><div class="row">${btn('week', '‹ Previous', '', '-7')}${btn('week', 'Today', '', '0')}${btn('week', 'Next ›', '', '7')}<strong>${fmt(a)} – ${fmt(a + 6)}</strong></div>${btn('new', icon('plus') + 'New Reservation', 'primary')}</div>
  <div class="foot row" style="flex-wrap:wrap">Unassigned (${unassigned.length}) ${unassigned.map((r) => btn('smart', esc(r.name), 'link', r.id)).join('')}</div>
  <div class="scroll"><div class="timeline">${s}</div></div>`;
}

// ----------------------------------------------------------------------------
// Financials / End of Day & Activity Log
// ----------------------------------------------------------------------------
function financials() {
  const all = h.stays.flatMap((r) => r.lines).filter((l) => l.day === h.today);
  const sum = (list) => money(list.reduce((t, l) => t + l.amount, 0));
  const stats = {
    'Occupied rooms': inside().length + ' / ' + Object.keys(h.rooms).length,
    'Charges today': sum(all.filter((x) => x.amount > 0 && !x.kind)),
    'Net payments today': sum(
      all.filter((x) => x.amount < 0 || x.kind === 'refund').map((l) => ({ amount: -l.amount })),
    ),
    'Open balance': sum(inside().flatMap((r) => r.lines)),
  };
  $('#panel').innerHTML =
    tabbar({ Overview: null, 'Activity log': null }) +
    (tab === 'Overview'
      ? `<div class="space stack"><div class="stats">${Object.entries(stats)
          .map(([k, v]) => '<div class="stat"><small>' + k + '</small><b>' + v + '</b></div>')
          .join('')}</div>
    <h2>End of Day</h2><p>${due().length} outstanding departures · ${arr().length} unresolved arrivals · ${inside().length - due().length} overnight stays</p>
    ${note('Complete all departures first. The night audit marks remaining arrivals as no-shows, posts accommodation and training tax, then advances the business date.')}
    <div class="row">${btn('depart', 'Review departures')}${btn('audit', 'Manage End of Day', 'primary')}</div></div>`
      : table(
          ['Business date', 'Guest', 'Confirmation', 'Activity'],
          h.log
            .map(
              (x) =>
                '<tr><td>' +
                date(x.day) +
                '</td><td>' +
                esc(x.name || '—') +
                '</td><td>' +
                (x.id || '—') +
                '</td><td>' +
                esc(x.message) +
                '</td></tr>',
            )
            .join(''),
        ));
}

// ----------------------------------------------------------------------------
// Reservation Overview, Edit, Check-In, Assign, Move & Billing Folio Modals
// ----------------------------------------------------------------------------
function summary(r) {
  return `<div class="between"><h2>${esc(r.name)}</h2>${pill(r)}</div>
  <div class="grid"><div>Confirmation <b>${r.id}</b></div><div>${r.type} · ${r.room ? 'Room ' + r.room : 'Unassigned'}</div>
  <div>${date(r.arrive)} → ${date(r.depart)}</div><div>${r.adults} adult(s) · ${r.children} child(ren)</div>
  <div>${esc(r.rateCode)} · ${money(r.rate)} / night · ${esc(r.extra)}</div><div>${esc(r.market)} · ${esc(r.source)}${r.block ? ' · Block ' + r.block : ''}</div></div>
  ${r.locked ? note('Do Not Move · Room ' + r.room) : ''}${r.notes ? note(esc(r.notes)) : ''}`;
}

function detail(r, smart = false) {
  const b = (a, t, c = '') => btn(a, t, c, r.id),
    booked = r.state === 'Booked',
    live = r.state === 'In house';
  const actions = smart
    ? b('detail', 'Manage reservation', 'primary') +
      (live ? b('folio', 'Billing') : booked ? b('assign', 'Assign space') : '')
    : booked
      ? (r.arrive === h.today
          ? b('checkin', 'Check In', 'primary') + b('queue', r.queue ? 'Remove from queue' : 'Place on queue')
          : '') +
        b('assign', r.room ? 'Change room' : 'Assign room') +
        b('edit', 'Edit reservation') +
        b('cancel', 'Cancel reservation', 'danger')
      : live || r.state === 'Checked out'
        ? b('folio', live ? 'Billing' : 'View folio', 'primary') +
          (live ? (r.depart === h.today ? b('folio', 'Check Out') : b('move', 'Move room')) : '')
        : '';
  modal(
    smart ? 'Smart detail' : page === 'Timeline' ? 'Manage reservation' : 'Reservation overview',
    (page === 'Timeline' && !smart ? manage(r) : summary(r)) +
      (live ? '<div class="between"><b>Balance</b>' + money(H.balance(r)) + '</div>' : '') +
      '<div class="grid">' +
      actions +
      (!smart ? guestActions(r) : '') +
      '</div>',
  );
}

// Opens reservation editor modal (uses optional chaining so creating a new
// reservation without an existing `r` never throws a TypeError).
function reservation(r) {
  const a = r?.arrive ?? h.today,
    b = r?.depart ?? a + 1;
  modal(
    r ? 'Edit reservation' : 'New Reservation',
    note('Use fictional guest details only. All rates include 10% simulated tax.') +
      `<div class="grid"><div class="full">${field('Guest name', 'name', r?.name, 'text', 'required maxlength="70" minlength="2"')}</div>
    ${field('Arrival', 'arrive', date(a), 'date', 'required min="' + date(h.today) + '"')}${field('Departure', 'depart', date(b), 'date', 'required min="' + date(a + 1) + '"')}
    ${select('Room type', 'type', types, r?.type)}${field('Nightly rate (€)', 'rate', ((r?.rate ?? H.types[types[0]]) / 100).toFixed(2), 'number', 'min="0.01" max="10000" step=".01" required')}
    ${field('Arrival time', 'eta', r?.eta || '15:00', 'time', 'required')}${select('Adults', 'adults', ['1', '2'], String(r?.adults || 1))}
    ${select('Children', 'children', [0, 1, 2], r?.children ?? 0)}${select('Nightly package', 'extra', Object.keys(H.packages), r?.extra)}
    ${select('Rate code', 'rateCode', Object.keys(H.plans), r?.rateCode)}${select('Payment method', 'method', methods, r?.method)}
    <label class="full">Stay notes<textarea name="notes" maxlength="300" rows="2">${esc(r?.notes)}</textarea></label></div>
    <div id="estimate" class="notice"></div>`,
    submit('Save reservation'),
    'reserve',
    r?.id,
  );
  const form = $('#task'),
    f = form.elements;
  function estimate() {
    const a = H.number(f.arrive.value),
      b = H.number(f.depart.value);
    $('#estimate').textContent =
      !Number.isInteger(b - a) || b <= a || b - a > 90
        ? 'Select a stay of 1–90 nights.'
        : (H.free(h, f.type.value, a, b, r?.id) ? 'Available' : 'Sold out') +
          ' · ' +
          (b - a) +
          ' nights · ' +
          money((Math.round(f.rate.value * 100) + H.packages[f.extra.value]) * (b - a));
  }
  form.oninput = (e) => {
    if (e.target === f.type || e.target === f.rateCode)
      f.rate.value = (H.price(f.type.value, f.rateCode.value) / 100).toFixed(2);
    if (e.target === f.arrive && f.arrive.value) {
      f.depart.min = date(H.number(f.arrive.value) + 1);
      if (f.depart.value <= f.arrive.value) f.depart.value = f.depart.min;
    }
    estimate();
  };
  estimate();
}

// Formats Check-In / Check-Out / Reservation alert banners.
function alertBanners(r, area) {
  return (r.alerts || [])
    .filter((a) => a.area === area || a.area === 'Reservation')
    .map(
      (a) =>
        `<div class="notice alert-banner"><strong>Alert · ${esc(a.area)}</strong> — ${esc(a.text)}</div>`,
    )
    .join('');
}

function choose(r, mode) {
  const check = mode === 'checkin',
    move = mode === 'move',
    assign = mode === 'assign';
  const list = Object.entries(h.rooms)
    .filter(([, q]) => q.type === r.type)
    .map(([n, q]) => {
      const ref = move ? { ...r, arrive: h.today } : r;
      const valid = (!r.locked || n === r.room) && (assign ? H.available(h, ref, n) : H.ready(h, ref, n));
      const reason =
        q.status === 'Out of order'
          ? q.status
          : H.live(h, n)
            ? 'Occupied'
            : !H.available(h, ref, n)
              ? 'Reserved'
              : q.status;
      return `<option value="${n}" ${valid ? '' : 'disabled'} ${valid && n === r.room ? 'selected' : ''}>Room ${n} · ${reason}</option>`;
    })
    .join('');
  const suggestions = Object.keys(h.rooms)
    .filter((n) => H.ready(h, r, n) && (!r.locked || n === r.room))
    .sort((a, b) => Number(h.rooms[b].status === 'Inspected') - Number(h.rooms[a].status === 'Inspected'))
    .slice(0, 10);
  modal(
    check ? 'Check In Reservation' : move ? 'Move room' : 'Room assignment',
    (check ? alertBanners(r, 'Check-In') : '') +
      (check
        ? '<div class="between">' +
          btn('guest-view', esc(r.name), 'link', r.guest) +
          btn('detail', 'I Want To…', 'more', r.id) +
          '</div><details open><summary>Reservation Overview</summary><div class="stack lesson">' +
          summary(r) +
          '</div></details>'
        : summary(r)) +
      (check
        ? r.messages
            .filter((m) => !m.delivered)
            .map((m) => note('Guest message · ' + esc(m.text)))
            .join('')
        : '') +
      `<h3>${check ? '1. ' : ''}Room Selection</h3><label>Choose a ${r.type}<select name="room" ${assign ? '' : 'required'}><option value="">${assign ? 'Unassigned' : 'Select room'}</option>${list}</select></label>
    <small>${assign ? 'Preassignment allows dirty rooms. Check availability again at arrival.' : 'Only vacant, clean or inspected rooms can be used.'}</small>` +
      (check
        ? `<div class="row">Suggested rooms ${suggestions.map((n) => btn('suggest', n, 'link', n)).join('') || 'None ready'}</div>
        <label class="check"><input type="checkbox" name="locked" ${r.locked ? 'checked disabled' : ''}>Mark as Do Not Move Room</label>
        <h3>2. Verify Payment</h3><div class="grid">${select('Simulated method', 'method', ['Choose a method', ...methods], r.method)}
        <div>Estimated stay total <b>${money(H.estimate(r))}</b><br>Deposit held <b>${money(-H.balance(r))}</b></div></div>
        <h3>3. Identification and Privacy</h3><div class="grid">${select('Practice document', 'verification', ['Simulated passport', 'Simulated ID card'])}${select('Marketing preference', 'privacy', ['No marketing', 'Opt in'])}</div>
      <label class="check"><input type="checkbox" required name="verified">I verified the fictional guest’s identity, dates and payment method.</label>`
        : ''),
    (check
      ? btn('registration', 'Registration Card', '', r.id) +
        btn('queue', r.queue ? 'Remove from queue' : 'Place on queue', '', r.id)
      : '') + submit(check ? 'Complete Check In' : move ? 'Move guest' : 'Save assignment'),
    mode,
    r.id,
  );
}

// Opens the 8-window Billing Folio modal with alerts, adjustments, transfers, and checkout.
function folio(r, w = 1) {
  currentWindow = w;
  const amount = H.balance(r, w),
    closed = r.state === 'Checked out',
    lines = r.lines.filter((l) => (l.window || 1) === w);
  const links = H.windows
    .map((n) =>
      btn('window', 'W' + n + (H.balance(r, n) ? ' •' : ''), w === n ? 'primary' : '', r.id + '-' + n),
    )
    .join('');
  const settled = H.windows.every((n) => !H.balance(r, n));
  const payeeName = guestById(r.payees[w] || r.guest)?.name || r.name;
  const rows = lines
    .map(
      (l) =>
        '<tr><td>' + date(l.day) + '</td><td>' + esc(l.label) + '</td><td>' + money(l.amount) + '</td></tr>',
    )
    .join('');
  modal(
    'Billing · Guest folio',
    (closed ? '' : alertBanners(r, 'Check-Out')) +
      summary(r) +
      (r.authAmount > 0 ? note('Card pre-authorization hold: <b>' + money(r.authAmount) + '</b>') : '') +
      (r.roomRouting
        ? note(
            'Cross-room routing active → #' +
              r.roomRouting.targetStayId +
              ' (' +
              esc(H.find(h, r.roomRouting.targetStayId)?.name || 'Unknown') +
              ')',
          )
        : '') +
      '<div class="between"><b>Payee · ' +
      esc(payeeName) +
      '</b>' +
      (closed ? '' : btn('routing', 'Routing Instructions', 'link', r.id)) +
      '</div>' +
      '<div class="row">' +
      links +
      '</div>' +
      table(
        ['Date', 'Transaction', 'Amount'],
        rows || '<tr><td class="empty" colspan="3">No transactions in this window</td></tr>',
      ) +
      '<div class="between"><b>Window ' +
      w +
      ' · ' +
      money(amount) +
      '</b><h3>All windows · ' +
      money(H.balance(r)) +
      '</h3></div>' +
      note(
        closed
          ? 'Closed folio'
          : r.depart !== h.today
            ? 'Accommodation posts at End of Day. Checkout is available on the departure date.'
            : settled
              ? 'All windows settled.'
              : 'Settle each window before checkout. A dot marks an outstanding balance.',
      ),
    btn('print', 'Print', 'plain') +
      (closed
        ? r.depart === h.today
          ? btn('reinstateCheckout', 'Reinstate Checked Out', 'primary', r.id)
          : ''
        : (lines.some((l) => l.amount > 0 && !l.kind) ? btn('transfer', 'Transfer', '', r.id) : '') +
          (lines.some((l) => l.amount > 1 && !l.kind) ? btn('split-charge', 'Split', '', r.id) : '') +
          btn('charge', 'Post charge', '', r.id) +
          (amount > 0 ? btn('adjust', 'Adjust / Rebate', '', r.id) : '') +
          (amount > 0 ? btn('direct-bill', 'Direct Bill', '', r.id) : '') +
          (amount < 0 && w === 1 ? btn('returnCredit', 'Return credit', '', r.id) : '') +
          (amount > 0 ? btn('payment', 'Post payment', 'primary', r.id) : '') +
          (r.depart === h.today
            ? btn('checkout', 'Check Out', 'primary', r.id, settled ? '' : 'disabled')
            : '')),
  );
}

// ----------------------------------------------------------------------------
// Primary Click Action Dispatcher
// ----------------------------------------------------------------------------
function openAction(a, id) {
  const r = H.find(h, id),
    back = () => btn('detail', 'Back', 'plain', id);
  switch (a) {
    case 'close':
      return dialog.close();
    case 'overview':
      return dashboard(id);
    case 'page':
      if (id === 'Operations dashboard') return dashboard();
      if (id === 'Find reservation') return lookup();
      return navigate(id);
    case 'tab':
      return navigate(page, id);
    case 'clear':
      filter = {};
      return render();
    case 'guide':
      return modal(
        'Practice guide',
        `<p>Complete these exercises in order. Progress is saved for Trainee ${profile}. Use the trainee menu to restart the shift.</p>` +
          tasks()
            .map(
              ([title, desc, done], i) =>
                `<div class="lesson"><div class="between"><h3>${i + 1}. ${title}</h3>${done ? badge('Completed', 'green') : ''}</div><p>${desc}</p>${btn('lesson', 'Open workspace ' + icon('arrow'), 'link', i)}</div>`,
            )
            .join('') +
          '<h3>Advanced workflows</h3>' +
          advancedTasks()
            .map(
              ([title, desc, done], i) =>
                `<div class="lesson-adv"><div class="between"><h3>${title}</h3>${done ? badge('Completed', 'green') : ''}</div><p>${desc}</p>${btn('lesson-adv', 'Open workspace ' + icon('arrow'), 'link', i)}</div>`,
            )
            .join(''),
      );
    case 'lesson':
      dialog.close();
      return navigate(...tasks()[id].slice(3));
    case 'lesson-adv':
      dialog.close();
      return navigate(advancedTasks()[id][3]);
    case 'profile':
      return modal(
        'Training profiles',
        note(
          'Each profile has its own hotel, activity log and progress on this computer. Profiles are practice slots, with no password protection.',
        ) +
          '<div class="grid">' +
          Array.from({ length: 8 }, (_, i) =>
            btn('switch', 'Trainee ' + (i + 1), profile === i + 1 ? 'primary' : '', i + 1),
          ).join('') +
          '</div>' +
          btn('calendar', 'Room calendar') +
          btn('reset', 'Reset Trainee ' + profile + '’s hotel', 'danger') +
          '<p class="muted">Haven PMS · Training Edition 1.0.0<br>Independent simulation. No live hotel, payment or key systems are connected. Use fictional information only.</p>',
      );
    case 'switch':
      return openProfile(Number(id));
    case 'reset':
      return modal(
        'Restart this training shift?',
        note(
          'This replaces all records and exercise progress for Trainee ' +
            profile +
            ' with the original practice hotel. Other profiles are unaffected.',
        ),
        submit('Reset hotel'),
        'reset',
      );
    case 'week':
      offset = Number(id) ? offset + Number(id) : -1;
      if (page === 'Channel Inventory') {
        offset = Math.max(-1, offset);
        return channelInventory();
      }
      return page === 'Property Availability' ? availability() : timeline();
    case 'depart':
      return navigate('Front Desk', 'Departures');
    case 'audit':
      return modal(
        'Manage End of Day',
        note(
          due().length
            ? 'Check out all ' + due().length + ' departing guests before running the audit.'
            : 'Advance to ' +
                date(h.today + 1) +
                ' and post one night of room and tax to ' +
                inside().length +
                ' guests.',
        ) +
          '<p>' +
          arr().length +
          ' unresolved arrivals will be recorded as no-shows. This action cannot be undone.</p>',
        submit('Run night audit', !!due().length),
        'audit',
      );
    case 'new':
      return look();
    case 'edit':
      return reservation(r);
    case 'smart':
    case 'detail':
      return detail(r, a === 'smart');
    case 'checkin':
    case 'assign':
    case 'move':
      return choose(r, a);
    case 'bulk-clean':
      return bulkCleanModal();
    case 'bulk-dirty':
      document.querySelectorAll('#bulk-rooms input[type=checkbox]').forEach((cb) => {
        cb.checked = cb.closest('label').dataset.status === 'Dirty';
      });
      return;
    case 'bulk-clear':
      document.querySelectorAll('#bulk-rooms input[type=checkbox]').forEach((cb) => {
        cb.checked = false;
      });
      return;
    case 'clean': {
      const q = h.rooms[id];
      modal(
        'Room ' + id + ' · Housekeeping',
        select('Room status', 'status', H.conditions, q.status) +
          '<div id="ooo-fields" class="grid">' +
          field('Out of order reason', 'oooReason', q.oooReason || '', 'text', 'maxlength="120" placeholder="e.g. Plumbing repair"') +
          field(
            'Expected return date',
            'oooReturn',
            q.oooReturn !== null && q.oooReturn !== undefined ? date(q.oooReturn) : '',
            'date',
            'min="' + date(h.today) + '" max="' + date(h.today + 730) + '"',
          ) +
          '</div>' +
          note(
            'Mark a room clean only after simulated service. Out-of-order rooms are removed from available inventory.',
          ),
        submit('Save status'),
        a,
        id,
      );
      const statusSel = $('#task').elements.status;
      const oooBox = $('#ooo-fields');
      const toggleOoo = () => {
        const show = statusSel.value === 'Out of order' || statusSel.value === 'Out of service';
        oooBox.style.display = show ? 'grid' : 'none';
      };
      statusSel.onchange = toggleOoo;
      toggleOoo();
      return;
    }
    case 'folio':
      return folio(r);
    case 'adjust':
      return modal(
        'Adjust / Rebate',
        summary(r) +
          select('Adjustment reason', 'reason', H.adjustmentReasons) +
          field(
            'Adjustment amount (€)',
            'amount',
            '',
            'number',
            'required step=".01" min=".01" max="' + (H.balance(r, currentWindow) / 100).toFixed(2) + '"',
          ) +
          note(
            'Current balance · ' +
              money(H.balance(r, currentWindow)) +
              ' · Window ' +
              currentWindow +
              ' · Reduces open balance without tender.',
          ),
        btn('window', 'Back', 'plain', id + '-' + currentWindow) +
          '<button class="primary">Post adjustment</button>',
        'adjust',
        id,
      );
    case 'charge':
    case 'payment': {
      const pay = a === 'payment';
      return modal(
        pay ? 'Post payment' : 'Post charge',
        summary(r) +
          select(
            pay ? 'Simulated tender' : 'Charge type',
            'label',
            pay ? methods : H.chargeCodes,
            pay ? r.method : '',
          ) +
          field(
            'Amount (€)',
            'amount',
            pay ? (H.balance(r, currentWindow) / 100).toFixed(2) : '',
            'number',
            'required step=".01" min=".01"',
          ) +
          note(
            'Current balance · ' +
              money(H.balance(r, currentWindow)) +
              ' · Window ' +
              currentWindow +
              ' · Simulation only',
          ),
        btn('window', 'Back', 'plain', id + '-' + currentWindow) +
          '<button class="primary">' +
          (pay ? 'Post payment' : 'Post charge') +
          '</button>',
        a,
        id,
      );
    }
    case 'queue':
    case 'cancel':
    case 'checkout': {
      const title =
        a === 'queue'
          ? r.queue
            ? 'Remove from queue'
            : 'Place on queue'
          : a === 'cancel'
            ? 'Cancel reservation'
            : 'Check Out';
      return modal(
        title,
        summary(r) +
          (a === 'cancel'
            ? select('Cancellation reason', 'reason', [
                'Guest request',
                'Change of dates',
                'Duplicate booking',
                'Travel disruption',
              ])
            : '') +
          (a === 'checkout'
            ? note('Balance settled. The room will be marked dirty and released to housekeeping.')
            : ''),
        back() + '<button class="primary">Confirm · ' + title + '</button>',
        a,
        id,
      );
    }
    default:
      return extraAction(a, id, r);
  }
}

function failure(err) {
  if (dialog.open) {
    $('.error').textContent = err.message;
    $('.error').scrollIntoView({ block: 'nearest' });
  } else toast(err.message);
}

// ----------------------------------------------------------------------------
// Global Event Listeners
// ----------------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-action]');
  if (!b || busy) return;
  try {
    busy = true;
    await openAction(b.dataset.action, b.dataset.id);
  } catch (err) {
    failure(err);
  } finally {
    busy = false;
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'report') {
    tab = e.target.value;
    reports();
    return;
  }
  if (e.target.id === 'sort') {
    order = e.target.value;
    render();
  }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const form = e.target,
    p = Object.fromEntries(new FormData(form));
  if (form.id === 'rate-query') return showRates(p);
  if (form.id === 'room-search') return searchRooms(p);
  if (form.id === 'filters') {
    filter = p;
    render();
    return;
  }
  const a = form.dataset.task,
    id = form.dataset.id;
  if (!a) return;
  if (a === 'clean') {
    p.room = id;
    p.oooReturn = p.oooReturn ? H.number(p.oooReturn) : null;
  } else if (id) p.id = Number(id);
  if (a === 'bulkClean') p.rooms = new FormData(form).getAll('rooms');
  if (a === 'addTrace') p.day = H.number(p.day);
  if (a === 'addShare')
    Object.assign(p, {
      arrive: H.number(p.arrive),
      depart: H.number(p.depart),
      adults: Number(p.adults),
      rate: Math.round(Number(p.rate) * 100),
      checkinNow: !!p.checkinNow,
    });
  if (a === 'upgrade') p.keepRate = !!p.keepRate;
  if (a === 'setRoomRouting') p.codes = new FormData(form).getAll('codes');
  if (a === 'closeCashier')
    Object.assign(p, {
      actualCash: Math.round(Number(p.actualCash) * 100),
      actualCard: Math.round(Number(p.actualCard) * 100),
      nextFloat: Math.round(Number(p.nextFloat) * 100),
    });
  if (a === 'assignTask') p.credits = Number(p.credits);
  if (a === 'reserve')
    Object.assign(p, {
      arrive: H.number(p.arrive),
      depart: H.number(p.depart),
      adults: Number(p.adults),
      rate: Math.round(Number(p.rate) * 100),
    });
  if (a === 'payment' || a === 'charge' || a === 'adjust') p.window = currentWindow;
  if (a === 'routing') {
    const data = new FormData(form);
    const stay = H.find(h, id);
    const entire = p.range === 'Entire Stay';
    Object.assign(p, {
      days: data.getAll('days').map(Number),
      codes: data.getAll('codes'),
      entire,
      begin: entire ? stay.arrive : H.number(p.begin),
      end: entire ? stay.depart : H.number(p.end),
      target: +p.target,
      payee: +p.payee,
      value: p.mode === 'None' ? 0 : p.mode === 'Amount' ? Math.round(p.value * 100) : Number(p.value),
    });
  }
  if (a === 'wake') p.day = H.number(p.day);
  if (a === 'extend') p.depart = H.number(p.depart);
  if (a === 'limit') {
    p.end = H.number(p.end);
    p.days = new FormData(form).getAll('days').map(Number);
    p.day = H.number(p.day);
    if (p.limit !== '') p.limit = Number(p.limit);
  }
  if (a === 'block')
    Object.assign(p, {
      arrive: H.number(p.arrive),
      depart: H.number(p.depart),
      rooms: +p.rooms,
      rate: Math.round(p.rate * 100),
    });
  if (p.amount) p.amount = Math.round(Number(p.amount) * 100);

  try {
    busy = true;
    let action = a;
    if (a === 'pickup') {
      const block = h.blocks.find((b) => b.key === +p.block);
      Object.assign(p, {
        type: block.type,
        arrive: block.arrive,
        depart: block.depart,
        rate: block.rate,
        adults: +p.adults,
        market: 'Group',
        eta: '15:00',
        rateCode: 'CORP',
      });
      action = 'reserve';
    }
    if (a === 'deposits') action = p.operation === 'Refund' ? 'refund' : 'deposit';
    if (a === 'sale-guest') action = 'guest';
    const postingStart = a === 'charge' ? H.find(h, id).lines.length : 0;
    const next = a === 'book' ? bookRooms(p) : a === 'reset' ? H.seed() : H.apply(h, action, p);
    await persist(next);

    dialog.close();
    if (a === 'block') {
      navigate('Manage Blocks');
      return;
    }
    if (a === 'limit') {
      navigate('Channel Inventory', p.channel);
      offset = p.day - h.today - 1;
      channelInventory();
      return;
    }
    if (a === 'sale-guest') {
      sale.guest = h.nextGuest - 1;
      return saleDetails();
    }
    if (a === 'book') {
      const ids = Array.from({ length: sale.rooms }, (_, i) => h.next - sale.rooms + i);
      navigate('Reservations');
      return modal(
        'Reservation confirmed',
        note('Confirmation number(s) · ' + ids.join(', ')) +
          ids.map((key) => btn('detail', 'Open reservation ' + key, 'choice', key)).join(''),
        btn('close', 'Done', 'primary'),
      );
    }
    if (a === 'guest') {
      navigate('Manage Profiles');
      return guestCard(guestById(p.guest || h.nextGuest - 1));
    }
    if (a === 'reset' || a === 'audit') navigate('Front Desk');
    else render();

    if (a === 'message') return messages(H.find(h, id));
    if (a === 'addAlert') return alertsModal(H.find(h, id));
    if (a === 'addTrace') return tracesModal(H.find(h, id));
    if (a === 'addFixedCharge') return fixedChargesModal(H.find(h, id));
    if (a === 'routing' || a === 'removeRouting') return routingList(H.find(h, id));
    if (a === 'charge') {
      const stay = H.find(h, id);
      const routed = stay.lines.slice(postingStart).find((line) => line.routed);
      if (routed) return folio(stay, routed.window);
    }
    if (a === 'cancel')
      return modal('Cancellation confirmed', note(esc(h.log[0].message)), btn('close', 'Done', 'primary'));
    if (a === 'early' || a === 'returnCredit') return folio(H.find(h, id));
    if (
      a === 'deposits' ||
      a === 'reinstateCheckout' ||
      a === 'upgrade' ||
      a === 'addShare' ||
      a === 'authorizeCard' ||
      a === 'setRoomRouting'
    )
      return detail(H.find(h, id));
    if (
      a === 'charge' ||
      a === 'payment' ||
      a === 'adjust' ||
      a === 'transfer' ||
      a === 'splitCharge' ||
      a === 'directBill'
    )
      return folio(H.find(h, id), a === 'transfer' ? Number(p.target) : currentWindow);
    if (a === 'reserve' || a === 'pickup') return detail(H.find(h, id || h.next - 1));
    toast(a === 'reset' ? 'Hotel reset' : h.log[0].message);
  } catch (err) {
    failure(err);
  } finally {
    busy = false;
  }
});

// Bootstraps IndexedDB and opens the last active trainee slot (1–8).
async function start() {
  db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('HavenTraining', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('hotels');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const last = Number(localStorage.getItem('trainee'));
  await openProfile(Number.isInteger(last) && last >= 1 && last <= 8 ? last : 1);
}
start().catch((e) => {
  $('#main').textContent = 'Unable to open local training data. ' + e.message;
});
