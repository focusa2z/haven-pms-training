'use strict';
// ============================================================================
// Haven PMS Inventory, Blocks, Channels & House Status Views (src/inventory.js)
// ============================================================================
// Renders operational inventory screens:
// - House Status (real-time occupancy, arrivals/departures, housekeeping KPIs)
// - Floor Plan (4-floor schematic room grid with live status tiles)
// - Group Blocks (Room & Rate Grid, new block creation, pickup & release)
// - Channel Inventory & Sell Limits (nightly caps by channel & room type)
// - Available Room Search (multi-criteria unassigned room lookup)
// ============================================================================

// Renders the OPERA Cloud-style House Status summary (shortcut: Shift+F3).
// Shows physical capacity, OOO deductions, projected tonight occupancy,
// arrivals/departures progress, and housekeeping readiness at a glance.
function houseStatus() {
  const entries = Object.entries(h.rooms);
  const totalRooms = entries.length;
  const oooRooms = entries.filter(([, q]) => q.status === 'Out of order').length;
  const oosRooms = entries.filter(([, q]) => q.status === 'Out of service').length;
  const roomsToSell = Math.max(0, totalRooms - oooRooms);
  const checkedInToday = h.stays.filter((r) => r.state === 'In house' && r.arrive === h.today).length;
  const checkedOutToday = h.stays.filter((r) => r.state === 'Checked out' && r.depart === h.today).length;
  const stayovers = inside().filter((r) => r.depart > h.today).length;
  const expectedArrivals = arr().length;
  const remainingDepartures = due().length;
  const projectedOccupied = stayovers + checkedInToday + expectedArrivals;
  const projectedPct = Math.round((projectedOccupied / Math.max(1, roomsToSell)) * 100);
  const currentPct = Math.round((inside().length / Math.max(1, roomsToSell)) * 100);
  const vacantReady = entries.filter(
    ([n, q]) => !H.live(h, n) && ['Clean', 'Inspected'].includes(q.status),
  ).length;
  const hkRows = H.conditions
    .map(
      (status) =>
        `<div class="between stripe">${status}<b>${entries.filter(([, q]) => q.status === status).length}</b></div>`,
    )
    .join('');
  $('#panel').innerHTML =
    `<div class="space stack">
      <div class="between">
        <h2>House Status · ${fmt(h.today, true)}</h2>
        <div class="row">${btn('route', 'Property Availability', '', 'Property Availability')}${btn('route', 'Housekeeping Board', 'primary', 'Housekeeping Board')}</div>
      </div>
      <div class="stats">
        <div class="stat"><div class="between">${icon('hotel')}<small>Rooms to Sell</small></div><b>${roomsToSell}</b><small>${totalRooms} physical · ${oooRooms} OOO · ${oosRooms} OOS</small></div>
        <div class="stat"><div class="between">${icon('bed')}<small>Current Occupancy</small></div><b>${currentPct}%</b><small>${inside().length} in house right now</small></div>
        <div class="stat"><div class="between">${icon('chart')}<small>Projected Tonight</small></div><b>${projectedPct}%</b><small>${projectedOccupied} of ${roomsToSell} sellable rooms</small></div>
        <div class="stat"><div class="between">${icon('time')}<small>Vacant &amp; Ready</small></div><b>${vacantReady}</b><small>Clean or inspected &amp; vacant</small></div>
      </div>
      <div class="twoCol">
        <div class="lesson">
          <div class="between"><h3>Activity Summary</h3>${btn('route', 'Arrivals', 'link', 'Arrivals')}</div>
          <div class="between stripe">Arrivals expected (remaining)<b>${expectedArrivals}</b></div>
          <div class="between stripe">Arrivals checked in today<b>${checkedInToday}</b></div>
          <div class="between stripe">Departures due out (remaining)<b>${remainingDepartures}</b></div>
          <div class="between stripe">Departures checked out today<b>${checkedOutToday}</b></div>
          <div class="between stripe"><strong>Stayovers</strong><strong>${stayovers}</strong></div>
        </div>
        <div class="lesson">
          <div class="between"><h3>Housekeeping Summary</h3>${btn('route', 'Departures', 'link', 'Departures')}</div>
          ${hkRows}
          <div class="between stripe"><strong>Vacant and ready</strong><strong>${vacantReady}</strong></div>
        </div>
      </div>
      <p class="foot">Shortcut: press <b>Shift+F3</b> from any screen (when no dialog is open) to open House Status.</p>
    </div>`;
}

// Renders the 4-floor schematic Floor Plan view with status badges and room drilldowns.
function floorPlan() {
  const floors = [1, 2, 3, 4];
  $('#panel').innerHTML =
    tabbar(Object.fromEntries(floors.map((f) => ['Floor ' + f, null]))) +
    '<div class="space stack">' +
    floors
      .filter((f) => !tab || tab === 'Floor ' + f)
      .map((f) => {
        const tiles = Object.entries(h.rooms)
          .filter(([n]) => n.startsWith(f))
          .map(([n, q]) => {
            const current = H.live(h, n),
              arrival = arr().find((r) => r.room === n);
            return btn(
              'room-info',
              `<strong>${icon('bed')} ${n}</strong><span>${q.type}</span>
          ${badge(q.status, q.status === 'Dirty' ? 'amber' : q.status === 'Out of order' ? 'gray' : 'green')}<small>${current ? 'Occupied' : arrival ? 'Assigned · due in' : 'Vacant'}</small>`,
              'floor-room',
              n,
            );
          })
          .join('');
        return '<h3>Floor ' + f + '</h3><div class="stats">' + tiles + '</div>';
      })
      .join('') +
    '</div>';
}

// Opens a detail dialog for a single room, including OOO reason/return metadata if set.
function roomInfo(n) {
  const q = h.rooms[n],
    list = h.stays.filter((r) => r.room === n && H.active(r));
  const oooNote =
    q.status === 'Out of order' || q.status === 'Out of service'
      ? note(
          q.status +
            ' · ' +
            esc(q.oooReason || 'Maintenance') +
            (q.oooReturn !== null && q.oooReturn !== undefined
              ? ' · Expected return ' + date(q.oooReturn)
              : ''),
        )
      : '';
  const featNote = q.features?.length ? '<p><small>Features: ' + esc(q.features.join(', ')) + '</small></p>' : '';
  const discNote =
    q.discrepancy && q.discrepancy !== 'None'
      ? note('Room discrepancy: ' + esc(q.discrepancy))
      : '';
  modal(
    'Room ' + n,
    '<p>' +
      q.type +
      ' · ' +
      q.status +
      ' · ' +
      (H.live(h, n) ? 'Occupied' : 'Vacant') +
      '</p>' +
      featNote +
      oooNote +
      discNote +
      listStays(list),
    btn('clean', 'Update room status', 'primary', n),
  );
}

// Renders the Group Blocks Room & Rate Grid with pickup and release actions.
function blocks() {
  $('#panel').innerHTML =
    '<div class="tools between"><h2>Room &amp; Rate Grid</h2>' +
    btn('route', 'New Block', 'primary', 'New Block') +
    '</div>' +
    table(
      ['Block', 'Group', 'Dates', 'Room type', 'Rate', 'Picked up', 'Held', 'Actions'],
      h.blocks
        .map((b) => {
          const used = h.stays.filter(
            (r) => r.block === b.key && r.state !== 'Cancelled' && r.state !== 'No show',
          ).length;
          const held = b.released ? 0 : b.rooms - used;
          return `<tr><td>${b.key}</td><td>${esc(b.name)}</td><td>${fmt(b.arrive)} – ${fmt(b.depart)}</td><td>${b.type}</td><td>${money(b.rate)}</td>
      <td>${used} / ${b.rooms}</td><td>${held}</td><td>${b.released ? 'Released' : (held ? btn('pickup', 'Pick up', 'more', b.key) : 'Full') + ' ' + btn('release', 'Release', 'link', b.key)}</td></tr>`;
        })
        .join(''),
    ) +
    '<div class="foot">Unpicked rooms are released at audit on the arrival date. A cancellation restores availability to an active block.</div>';
}

// Opens the New Block creation dialog (one room type and negotiated rate per block).
function blockForm() {
  modal(
    'New Block',
    field('Group name', 'name', '', 'text', 'required maxlength="70"') +
      `<div class="grid">${field('Start date', 'arrive', date(h.today), 'date', 'required min="' + date(h.today) + '"')}
    ${field('End date', 'depart', date(h.today + 1), 'date', 'required min="' + date(h.today + 1) + '"')}
    ${select('Room type', 'type', types)}${field('Rooms per night', 'rooms', 2, 'number', 'min="1" max="32" required')}
    ${field('Negotiated rate (€)', 'rate', '120.00', 'number', 'min=".01" max="10000" step=".01" required')}</div>` +
      note('This training block deducts the same number of rooms on each night.'),
    submit('Create block'),
    'block',
  );
}

// Opens the pickup dialog to create a named reservation inside an active group block.
function pickupForm(key) {
  const b = h.blocks.find((b) => b.key === +key);
  modal(
    'Pick up reservation',
    '<h3>' +
      esc(b.name) +
      '</h3>' +
      note(b.type + ' · ' + date(b.arrive) + ' → ' + date(b.depart) + ' · ' + money(b.rate) + ' per night') +
      '<input type="hidden" name="block" value="' +
      b.key +
      '">' +
      field('Guest name', 'name', '', 'text', 'required minlength="2" maxlength="70"') +
      select('Adults', 'adults', ['1', '2']) +
      select('Payment method', 'method', methods),
    submit('Book Now'),
    'pickup',
  );
}

// Renders the 7-day Channel Inventory & Sell Limit matrix per distribution source.
function channelInventory() {
  const channel = tab || H.channels[0],
    start = h.today + offset + 1;
  const days = Array.from({ length: 7 }, (_, i) => start + i);
  $('#panel').innerHTML =
    tabbar(Object.fromEntries(H.channels.map((c) => [c, null]))) +
    '<div class="tools between">' +
    btn('week', 'Previous week', '', '-7') +
    btn('week', 'Today', '', '0') +
    btn('week', 'Next week', '', '7') +
    btn('route', 'Manage Sell Limits', 'primary', 'Channel Sell Limits') +
    '</div>' +
    table(
      ['Room type', ...days.map((d) => fmt(d))],
      types
        .map(
          (type, i) =>
            '<tr><td>' +
            type +
            '</td>' +
            days
              .map((day) => {
                const left = Math.max(0, H.roomCount(h, type, day, day + 1, undefined, channel));
                const cap = h.limits[channel]?.[type]?.[day] ?? '—';
                return (
                  '<td>' +
                  btn(
                    'limit',
                    left + ' / ' + cap,
                    'link',
                    H.channels.indexOf(channel) + '-' + i + '-' + day,
                    'title="Edit sell limit"',
                  ) +
                  '</td>'
                );
              })
              .join('') +
            '</tr>',
        )
        .join(''),
    ) +
    '<p class="foot">Available / sell limit · Select a cell to update its cap. A dash means no channel cap. Existing reservations are preserved.</p>';
}

// Opens the Channel Sell Limits editor supporting date ranges and weekday checkboxes.
function limitForm(channel = 0, type = 0, day = h.today) {
  modal(
    'Channel Sell Limits',
    select('Channel', 'channel', H.channels, H.channels[channel]) +
      select('Room type', 'type', types, types[type]) +
      field(
        'Start date',
        'day',
        date(day),
        'date',
        'required min="' + date(h.today) + '" max="' + date(h.today + 730) + '"',
      ) +
      field(
        'End date',
        'end',
        date(day),
        'date',
        'required min="' + date(day) + '" max="' + date(h.today + 730) + '"',
      ) +
      '<div class="row">' +
      ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
        .map(
          (day, i) =>
            '<label class="check"><input type="checkbox" checked name="days" value="' +
            i +
            '">' +
            day +
            '</label>',
        )
        .join('') +
      '</div>' +
      field('Limit · blank removes the cap', 'limit', '', 'number', 'min="0" max="32"') +
      note('Set zero to stop new sales on this channel for the selected room type and night.'),
    submit('Save limit'),
    'limit',
  );
  const f = $('#task').elements;
  function refresh() {
    f.end.min = f.day.value;
    if (f.end.value < f.day.value) f.end.value = f.day.value;
    f.limit.value = h.limits[f.channel.value]?.[f.type.value]?.[H.number(f.day.value)] ?? '';
  }
  for (const field of [f.channel, f.type, f.day]) field.onchange = refresh;
  refresh();
}

// Renders the Available Room Search filter bar and triggers an immediate lookup.
function availableRoomForm() {
  $('#panel').innerHTML =
    '<form class="filters" id="room-search">' +
    field(
      'Arrival',
      'arrive',
      date(h.today),
      'date',
      'required min="' + date(h.today) + '" max="' + date(h.today + 730) + '"',
    ) +
    field('Nights', 'nights', 1, 'number', 'min="1" max="90" required') +
    select('Room type', 'type', ['All types', ...types]) +
    select('Room status', 'condition', ['Any', 'Ready', 'Clean', 'Inspected', 'Dirty']) +
    select('Floor', 'floor', ['All', 1, 2, 3, 4]) +
    select('Feature', 'feature', ['Any feature', ...H.roomFeatures]) +
    '<button class="primary">Search</button></form><div id="room-list"></div>';
  searchRooms(Object.fromEntries(new FormData($('#room-search'))));
}

// Filters physical rooms against date conflicts, floor, room type, and housekeeping condition.
function searchRooms(p) {
  const arrive = H.number(p.arrive),
    depart = arrive + Number(p.nights);
  const rows = Object.entries(h.rooms).filter(([n, q]) => {
    if (p.floor !== 'All' && !n.startsWith(p.floor)) return false;
    if (p.type !== 'All types' && p.type !== q.type) return false;
    if (p.feature && p.feature !== 'Any feature' && !(q.features || []).includes(p.feature)) return false;
    if (
      p.condition === 'Ready'
        ? !['Clean', 'Inspected'].includes(q.status)
        : p.condition !== 'Any' && q.status !== p.condition
    )
      return false;
    if (arrive === h.today && H.live(h, n)) return false;
    return H.available(h, { arrive, depart, type: q.type }, n);
  });
  $('#room-list').innerHTML =
    '<p class="foot">' +
    rows.length +
    ' unassigned rooms · ' +
    date(arrive) +
    ' → ' +
    date(depart) +
    '. Current housekeeping condition is shown. Unassigned bookings and group allocations also reduce sellable inventory.</p>' +
    table(
      ['Room', 'Floor', 'Room type', 'Features', 'Housekeeping today', 'Sellable by type'],
      rows
        .map(
          ([n, q]) =>
            '<tr><td>' +
            btn('room-info', n, 'link', n) +
            '</td><td>' +
            n[0] +
            '</td><td>' +
            q.type +
            '</td><td>' +
            esc((q.features || []).join(', ') || '—') +
            '</td><td>' +
            q.status +
            '</td><td>' +
            H.roomCount(h, q.type, arrive, depart) +
            '</td></tr>',
        )
        .join(''),
    );
}
