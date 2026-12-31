'use strict';
// ============================================================================
// Haven PMS Training Engine (src/engine.js) — Version 0.3.0
// ============================================================================
// Core pure-logic simulation module shared by the desktop WebView2 UI and the
// Node.js automated test suite.
//
// Design invariants:
// 1. Immutable state transitions: Hotel.apply(original, action, params) always
//    clones `original` with structuredClone before mutating. If any validation
//    fails and throws, the caller's hotel snapshot remains untouched.
// 2. Integer UTC business days: All dates are integer days since Unix epoch
//    (UTC midnight = 86,400,000 ms) to prevent timezone or DST drift.
// 3. Integer euro cents: All monetary amounts are whole euro cents (100 = €1.00)
//    so ledger balances, tax splits, and routing percentages stay exact.
// 4. Schema evolution: upgrade(h) is strictly idempotent so older saved trainee
//    profiles automatically gain new 0.3.0 fields without losing progress.
// ============================================================================
const Hotel = (() => {
  // --------------------------------------------------------------------------
  // Domain constants & lookup tables
  // --------------------------------------------------------------------------
  const day = 86400000;
  // Starting business date: 31 December 2026 so the first night audit rolls into 2027.
  const start = Date.UTC(2026, 11, 31) / day;

  // Room types mapped to their base Best Available Rate (BAR) in euro cents.
  const types = {
    'Classic Queen': 12500,
    'Deluxe King': 18500,
    'Superior Twin': 15500,
    'Junior Suite': 27000,
  };

  // Simulated settlement tenders, housekeeping statuses, and profile classifications.
  const methods = ['Training card', 'Cash'];
  const conditions = ['Clean', 'Inspected', 'Dirty', 'Out of order'];
  const profileKinds = ['Guest', 'Company', 'Travel Agent'];

  // Reservation alerts, departmental traces, and cashier adjustment reason codes.
  const alertAreas = ['Check-In', 'Check-Out', 'Reservation'];
  const traceDepartments = ['Front Office', 'Housekeeping', 'Concierge', 'Maintenance', 'F&B'];
  const adjustmentReasons = [
    'Service recovery',
    'Posting error',
    'Minibar dispute',
    'Rate adjustment',
    'Manager courtesy',
  ];

  // Rate plans multiply the room type's base BAR rate.
  const plans = { BAR: 1, CORP: 0.9, ADV: 0.85 };
  // Nightly add-on packages in euro cents per room per night.
  const packages = { None: 0, Breakfast: 1500, Parking: 2200 };
  // Transaction codes available for manual cashier posting and routing instructions.
  const chargeCodes = ['Breakfast', 'Minibar', 'Parking', 'Laundry', 'Restaurant'];
  const routeCodes = [
    'Accommodation',
    'Training tax · 10%',
    'Breakfast package',
    'Parking package',
    ...chargeCodes,
  ];
  // Simulated billing windows (Window 1 = guest primary, 2–8 = split/payee folios).
  const windows = Array.from({ length: 8 }, (_, i) => i + 1);
  // Distribution channels controlled by nightly sell limits.
  const channels = ['Website', 'Travel agent'];

  // --------------------------------------------------------------------------
  // Pure date, pricing, balance, and lookup helpers
  // --------------------------------------------------------------------------
  const active = (r) => r.state === 'Booked' || r.state === 'In house';
  const date = (d) => new Date(d * day).toISOString().slice(0, 10);
  const number = (s) => Date.parse(s + 'T00:00:00Z') / day;
  const price = (type, code) => Math.round(types[type] * plans[code]);
  const estimate = (r) => (r.rate + (packages[r.extra] || 0)) * (r.depart - r.arrive);

  // Sums folio lines for a single window (1–8), or across all windows when w is omitted.
  const balance = (r, w) =>
    r.lines.reduce((total, line) => total + (!w || (line.window || 1) === w ? line.amount : 0), 0);

  // Throws a readable validation error when an invariant fails.
  function requireThat(ok, message) {
    if (!ok) throw Error(message);
  }

  // Checks whether a routing rule applies to a specific UTC business day.
  const matchesDay = (rule, d) =>
    (rule.entire || (d >= rule.begin && d <= rule.end)) && rule.days.includes(new Date(d * day).getUTCDay());

  // --------------------------------------------------------------------------
  // Billing & routing engine
  // --------------------------------------------------------------------------
  // Posts a positive charge line into a reservation folio, automatically
  // applying any matching window-1 routing instruction (percent or cumulative
  // amount cap). Splits preserve the exact original cent total.
  function postCharge(r, line) {
    const rule = (r.routing || []).find((x) => x.codes.includes(line.label) && matchesDay(x, line.day));
    if (!rule || (line.window || 1) !== 1 || line.amount <= 0 || line.kind || line.rule) {
      r.lines.push(line);
      return;
    }
    let amount = line.amount;
    if (rule.mode === 'Percent') amount = Math.round((amount * rule.value) / 100);
    if (rule.mode === 'Amount') {
      const applied = r.lines
        .filter((l) => l.rule === rule.key && l.routed)
        .reduce((sum, l) => sum + l.amount, 0);
      amount = Math.max(0, Math.min(amount, rule.value - applied));
    }
    if (amount) r.lines.push({ ...line, amount, window: rule.target, rule: rule.key, routed: true });
    if (amount < line.amount)
      r.lines.push({ ...line, amount: line.amount - amount, rule: rule.key, window: 1 });
  }

  // Creates, edits, or deletes a routing instruction on an active reservation.
  // Rejects overlapping rules on the same code/day, competing payees on a
  // window, and refresh operations that would strand prior payments as credit.
  function changeRouting(h, r, p, remove) {
    const index = r.routing.findIndex((rule) => rule.key === +p.key);
    requireThat(!p.key || index >= 0, 'Routing instruction no longer exists.');
    const previousWindow = r.routing[index]?.target;

    // Removes an auto-assigned payee from a window when no rules or postings remain on it.
    function clearUnusedPayee() {
      if (
        previousWindow &&
        !r.routing.some((x) => x.target === previousWindow) &&
        !r.lines.some((l) => l.window === previousWindow)
      )
        delete r.payees[previousWindow];
    }

    if (remove) {
      requireThat(index >= 0, 'Choose an instruction.');
      r.routing.splice(index, 1);
      clearUnusedPayee();
      return 'Routing instruction deleted. Existing postings retained.';
    }

    const { target, payee, mode, value, days, codes, begin, end, entire } = p;
    requireThat(windows.includes(target) && target > 1, 'Choose window 2 through 8.');
    requireThat(
      h.guests.some((g) => g.key === payee),
      'Select a payee profile.',
    );
    requireThat(
      codes?.length && codes.every((x) => routeCodes.includes(x)),
      'Select at least one charge code.',
    );
    requireThat(
      days?.length && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      'Select at least one weekday.',
    );
    requireThat(
      entire ||
        (Number.isInteger(begin) &&
          Number.isInteger(end) &&
          begin >= r.arrive &&
          end >= begin &&
          end <= r.depart),
      'Choose dates within the stay.',
    );
    requireThat(
      mode === 'None' ||
        (Number.isInteger(value) &&
          value > 0 &&
          ((mode === 'Percent' && value <= 100) || (mode === 'Amount' && value <= 100000000))),
      'Enter a positive amount or a whole percentage up to 100.',
    );

    const key = +p.key || r.nextRule++;
    const rule = { key, target, payee, mode, value, days, codes, begin, end, entire };
    const others = r.routing.filter((x) => x.key !== key);
    requireThat(
      !others.some((x) => x.target === target && x.payee !== payee),
      'A billing window can only have one payee.',
    );
    const assigned = r.payees[target] || r.guest;
    requireThat(
      assigned === payee || !r.lines.some((l) => l.window === target),
      'Posted transactions already belong to a different payee.',
    );

    // Ensure the rule matches at least one day in the stay and has no code/day overlap.
    let used = false;
    for (let d = r.arrive; d <= r.depart; d++) {
      if (!matchesDay(rule, d)) continue;
      used = true;
      requireThat(
        !others.some((x) => matchesDay(x, d) && x.codes.some((code) => codes.includes(code))),
        'Overlapping rules for the same charge code are not permitted.',
      );
    }
    requireThat(used, 'No selected weekday falls within the date range.');

    r.payees[target] = payee;
    if (index >= 0) r.routing[index] = rule;
    else r.routing.push(rule);
    clearUnusedPayee();

    // Optional refresh re-evaluates only unallocated charges already posted in window 1.
    if (p.refresh) {
      requireThat(r.state === 'In house', 'Only in-house stays have posted charges to refresh.');
      const before = balance(r, 1);
      const pending = r.lines.filter(
        (l) =>
          !l.rule &&
          !l.kind &&
          l.amount > 0 &&
          (l.window || 1) === 1 &&
          rule.codes.includes(l.label) &&
          matchesDay(rule, l.day),
      );
      r.lines = r.lines.filter((l) => !pending.includes(l));
      for (const line of pending) postCharge(r, line);
      r.lines.sort((a, b) => a.day - b.day);
      requireThat(
        balance(r, 1) >= Math.min(0, before),
        'Refresh would move charges already covered by payments or deposits. Save without refreshing.',
      );
    }
    return 'Routing ' + key + ' saved · window ' + target;
  }

  // Posts one night of tax-inclusive accommodation (10% included VAT) plus any package.
  function night(r, d) {
    const net = Math.round((r.rate * 10) / 11);
    postCharge(r, { day: d, label: 'Accommodation', amount: net });
    postCharge(r, { day: d, label: 'Training tax · 10%', amount: r.rate - net });
    if (packages[r.extra]) postCharge(r, { day: d, label: r.extra + ' package', amount: packages[r.extra] });
  }

  // --------------------------------------------------------------------------
  // Inventory, room availability, and block helpers
  // --------------------------------------------------------------------------
  // Counts active reservations picked up against a group block.
  const pickup = (h, block, ignore) =>
    h.stays.filter((r) => r.block === block.key && active(r) && r.id !== ignore).length;

  // Calculates minimum remaining sellable rooms of `type` across every night in [a, b).
  // Accounts for physical out-of-order rooms, active stays, active group blocks,
  // and optional nightly channel sell limits.
  const roomCount = (h, type, a, b, id, channel) => {
    const capacity = Object.values(h.rooms).filter(
      (q) => q.type === type && q.status !== 'Out of order',
    ).length;
    const stays = h.stays.filter((r) => active(r) && r.type === type && r.id !== id);
    let remaining = capacity;
    for (let d = a; d < b; d++) {
      const occupied = stays.filter((r) => r.arrive <= d && d < r.depart);
      const held = h.blocks
        .filter((block) => !block.released && block.type === type && block.arrive <= d && d < block.depart)
        .reduce((sum, block) => sum + block.rooms - pickup(h, block, id), 0);
      remaining = Math.min(remaining, capacity - occupied.length - held);
      const limit = h.limits[channel]?.[type]?.[d];
      if (limit !== undefined)
        remaining = Math.min(remaining, limit - occupied.filter((r) => r.source === channel).length);
    }
    return remaining;
  };

  const find = (h, id) => h.stays.find((r) => r.id === Number(id));
  const live = (h, n) => h.stays.find((r) => r.room === n && r.state === 'In house');

  // Checks if room `n` matches the stay's type, is in service, and has no overlapping booking.
  const available = (h, r, n) =>
    h.rooms[n] &&
    h.rooms[n].type === r.type &&
    h.rooms[n].status !== 'Out of order' &&
    !h.stays.some(
      (o) => o.id !== r.id && active(o) && o.room === n && r.arrive < o.depart && r.depart > o.arrive,
    );

  // Ready for check-in / room move: available, vacant, and Clean or Inspected.
  const ready = (h, r, n) =>
    available(h, r, n) && ['Clean', 'Inspected'].includes(h.rooms[n].status) && !live(h, n);
  const free = (h, type, a, b, id) => roomCount(h, type, a, b, id) > 0;

  // --------------------------------------------------------------------------
  // Profile management & idempotent schema upgrades
  // --------------------------------------------------------------------------
  function addGuest(h, p) {
    const guest = { key: h.nextGuest++ };
    h.guests.push(guest);
    return setGuest(guest, p);
  }

  function setGuest(guest, p) {
    const name = String(p.name || '').trim();
    requireThat(name.length >= 2 && name.length <= 70, 'Enter a profile name of 2 to 70 characters.');
    const {
      email = '',
      phone = '',
      country = '',
      preferences = '',
      vip = 'None',
      kind = guest.kind || 'Guest',
    } = p;
    requireThat(profileKinds.includes(kind), 'Select a valid profile type.');
    requireThat(!email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Check the email address.');
    return Object.assign(guest, { name, email, phone, country, preferences, vip, kind });
  }

  // Ensures any hotel object saved by an earlier release has all 0.3.0 properties.
  // Calling upgrade(h) multiple times yields an identical object (idempotent).
  function upgrade(h) {
    h.blocks ??= [];
    h.limits ??= {};
    h.guests ??= [];
    h.nextGuest ??= 10001;
    for (const g of h.guests) {
      g.kind ??= 'Guest';
    }
    for (const q of Object.values(h.rooms || {})) {
      q.oooReason ??= '';
      q.oooReturn ??= null;
    }
    for (const r of h.stays) {
      if (!r.guest) r.guest = addGuest(h, r).key;
      r.messages ??= [];
      r.routing ??= [];
      r.nextRule ??= 1;
      r.payees ??= {};
      r.alerts ??= [];
      r.traces ??= [];
      r.nextAlert ??= 1;
      r.nextTrace ??= 1;
      r.rateCode ??= 'BAR';
      r.extra ??= 'None';
      r.source ??= 'Direct';
      r.market ??= 'Leisure';
      r.children ??= 0;
    }
    return h;
  }

  // --------------------------------------------------------------------------
  // Fictional training property seed (32 rooms, 21 stays, Hotel Alameda Madrid)
  // --------------------------------------------------------------------------
  function seed() {
    const h = { today: start, next: 740281, rooms: {}, stays: [], log: [] };
    // Create 4 floors × 8 rooms = 32 rooms with realistic starting housekeeping states.
    for (let f = 1; f <= 4; f++)
      for (let i = 1; i <= 8; i++) {
        const n = f * 100 + i;
        h.rooms[n] = {
          type: Object.keys(types)[[0, 0, 0, 1, 1, 2, 2, 3][i - 1]],
          status: [102, 203, 304, 406].includes(n)
            ? 'Dirty'
            : n === 408
              ? 'Out of order'
              : i % 2
                ? 'Inspected'
                : 'Clean',
        };
      }
    function add(name, n, a, b, eta, notes = '', assign = true, queue = false) {
      const type = h.rooms[n].type;
      const r = {
        id: h.next++,
        name,
        room: assign ? String(n) : '',
        arrive: start + a,
        depart: start + b,
        eta,
        type,
        rate: types[type],
        notes,
        state: a < 0 ? 'In house' : 'Booked',
        queue,
        adults: (h.next % 2) + 1,
        method: a < 0 ? methods[0] : '',
        lines: [],
      };
      // Pre-post room and tax charges for nights already stayed by in-house guests.
      for (let d = a; d < 0; d++) night(r, start + d);
      h.stays.push(r);
    }
    // 10 arrivals due today (740281–740290)
    add('Sofia Bennett', 204, 0, 2, '10:30', 'Prefers a room on the second floor.', false);
    add('Oliver Hayes', 102, 0, 3, '11:00', 'Waiting in the lobby. Call when the room is clean.', true, true);
    add('Amelia Chen', 308, 0, 2, '12:15', 'Celebrating an anniversary.');
    add('Luis Romero', 206, 0, 4, '13:00', 'Two separate beds.', false);
    add('Hannah Müller', 301, 0, 1, '14:00');
    add('Noah Wilson', 405, 0, 3, '14:30', 'High floor requested.');
    add('Yuki Tanaka', 207, 0, 2, '15:00', 'Late lunch booking.', false);
    add('Daniel Brooks', 303, 0, 5, '16:00');
    add('Elena Rossi', 208, 0, 3, '18:00', 'Airport transfer requested.', false);
    add('Arjun Patel', 201, 0, 1, '21:30');
    // 3 departures due today (740291–740293)
    add('Leon Martin', 101, -2, 0, '14:00', 'Review the minibar before checkout.');
    add('Emma Davis', 305, -1, 0, '16:00');
    add('Ava Wright', 107, -3, 0, '13:30');
    // 5 stayovers currently in house (740294–740298)
    add('Nora Clark', 103, -1, 1, '14:00');
    add('Maya Shah', 108, -3, 2, '15:00');
    add('Jacob Reed', 104, -2, 1, '11:00');
    add('Iris Costa', 306, -2, 3, '14:00');
    add('Sam Parker', 401, -1, 2, '14:00');
    // 3 future confirmed bookings (740299–740301)
    add('Ben Fischer', 101, 1, 4, '16:00');
    add('Aisha Noor', 205, 1, 3, '13:00');
    add('Luca Costa', 308, 2, 5, '16:00');
    return upgrade(h);
  }

  // --------------------------------------------------------------------------
  // State transition dispatcher (immutable)
  // --------------------------------------------------------------------------
  function apply(original, action, p = {}) {
    const h = upgrade(structuredClone(original)),
      d = h.today,
      n = String(p.room || '');
    let r = find(h, p.id),
      message;
    const booked = () => requireThat(r && r.state === 'Booked', 'Select a confirmed reservation.');
    const inside = () => requireThat(r && r.state === 'In house', 'Select an in-house guest.');

    switch (action) {
      // Configure nightly distribution sell limits for a channel & room type.
      case 'limit': {
        requireThat(
          channels.includes(p.channel) && Object.hasOwn(types, p.type),
          'Select the channel and room type.',
        );
        requireThat(
          Number.isInteger(p.day) && p.day >= d && p.day <= d + 730,
          'Select a valid business date.',
        );
        requireThat(
          p.limit === '' || (Number.isInteger(p.limit) && p.limit >= 0 && p.limit <= 32),
          'Enter a valid sell limit.',
        );
        h.limits[p.channel] ??= {};
        const limits = (h.limits[p.channel][p.type] ??= {});
        const end = p.end ?? p.day;
        requireThat(
          Number.isInteger(end) && end >= p.day && end <= d + 730,
          'Select an end date on or after the start.',
        );
        const days = p.days ?? [0, 1, 2, 3, 4, 5, 6];
        let changed = 0;
        for (let night = p.day; night <= end; night++) {
          if (!days.includes(new Date(night * day).getUTCDay())) continue;
          if (p.limit === '') delete limits[night];
          else limits[night] = p.limit;
          changed++;
        }
        requireThat(changed, 'Select at least one weekday within the date range.');
        message =
          p.channel +
          ' · ' +
          p.type +
          ' · ' +
          date(p.day) +
          ' · limit ' +
          (p.limit === '' ? 'removed' : p.limit) +
          ' · ' +
          changed +
          ' night(s)';
        break;
      }

      // Create a constant nightly group room block allocation.
      case 'block': {
        const { name, arrive, depart, type, rooms, rate } = p;
        requireThat(name?.trim() && name.length <= 70, 'Enter the group name.');
        requireThat(
          Number.isInteger(arrive) &&
            Number.isInteger(depart) &&
            arrive >= d &&
            arrive <= d + 730 &&
            depart > arrive &&
            depart - arrive <= 90,
          'Check the block dates.',
        );
        requireThat(Number.isInteger(rate) && rate > 0 && rate <= 1000000, 'Check the nightly rate.');
        requireThat(
          Object.hasOwn(types, type) &&
            Number.isInteger(rooms) &&
            rooms > 0 &&
            roomCount(h, type, arrive, depart) >= rooms,
          'Insufficient inventory for the block.',
        );
        const key = 5001 + h.blocks.length;
        h.blocks.push({ key, name: name.trim(), arrive, depart, type, rooms, rate });
        message = 'Block ' + key + ' created';
        break;
      }

      // Return unpicked rooms from a group block back to general inventory.
      case 'release': {
        const group = h.blocks.find((b) => b.key === Number(p.block));
        requireThat(group && !group.released, 'Choose an active block.');
        group.released = true;
        message = 'Remaining rooms released · ' + group.key;
        break;
      }

      // Create or update a Guest, Company, or Travel Agent profile.
      case 'guest': {
        const existing = h.guests.find((g) => g.key === Number(p.guest));
        requireThat(!p.guest || existing, 'Guest profile not found.');
        const g = existing ? setGuest(existing, p) : addGuest(h, p);
        for (const stay of h.stays) if (stay.guest === g.key && active(stay)) stay.name = g.name;
        message = g.kind + ' profile ' + g.key + ' saved';
        break;
      }

      // Create a new reservation or edit an existing confirmed reservation.
      case 'reserve': {
        if (p.id) booked();
        const { name, arrive, depart, type, eta, notes, adults, rate } = p;
        requireThat(
          typeof name === 'string' && name.trim().length >= 2 && name.length <= 70,
          'Enter a fictional guest name.',
        );
        requireThat(
          [arrive, depart].every(Number.isInteger) &&
            arrive >= d &&
            arrive <= d + 730 &&
            depart > arrive &&
            depart - arrive <= 90,
          'Choose 1–90 nights, arriving within two years.',
        );
        requireThat(
          types[type] && Number.isInteger(rate) && rate > 0 && rate <= 1000000,
          'Enter a valid type and a nightly rate up to €10,000.',
        );
        requireThat(
          [1, 2].includes(adults) && /^([01]\d|2[0-3]):[0-5]\d$/.test(eta),
          'Check the arrival time and guest count.',
        );
        const blockId = Number(r?.block || p.block || 0);
        const block = h.blocks.find((b) => b.key === blockId);
        if (blockId) {
          requireThat(
            block &&
              block.type === type &&
              block.arrive === arrive &&
              block.depart === depart &&
              block.rate === rate,
            'The room, dates and rate must match this block.',
          );
          requireThat(
            r?.block === blockId || (!block.released && pickup(h, block) < block.rooms),
            'No remaining rooms in this block.',
          );
        } else {
          requireThat(
            roomCount(h, type, arrive, depart, r?.id, p.source || r?.source) > 0,
            'This type is sold out for at least one night or a channel limit applies. Change your search.',
          );
        }
        const linked = h.guests.find((g) => g.key === Number(p.guest || r?.guest));
        requireThat(!p.guest || linked, 'Select a valid guest profile.');
        const guest = linked && linked.name === name.trim() ? linked : addGuest(h, { name });
        if (r && guest.key !== r.guest)
          requireThat(
            !balance(r) && !r.routing.length,
            'Resolve deposits and routing before changing guests.',
          );
        const children = Number(p.children ?? r?.children ?? 0);
        requireThat([0, 1, 2].includes(children), 'Select up to two children.');
        if (!r) {
          r = { id: h.next++, room: '', state: 'Booked', queue: false, method: '', lines: [] };
          h.stays.push(r);
        }
        Object.assign(r, {
          name: guest.name,
          block: blockId,
          guest: guest.key,
          children,
          rateCode: p.rateCode || r.rateCode || 'BAR',
          market: p.market || r.market || 'Leisure',
          source: p.source || r.source || 'Direct',
          extra: p.extra || r.extra || 'None',
          method: p.method || r.method || '',
          messages: r.messages || [],
          routing: r.routing || [],
          nextRule: r.nextRule || 1,
          payees: r.payees || {},
          alerts: r.alerts || [],
          traces: r.traces || [],
          nextAlert: r.nextAlert || 1,
          nextTrace: r.nextTrace || 1,
          arrive,
          depart,
          type,
          eta,
          notes: String(notes || '').slice(0, 300),
          adults,
          rate,
        });
        requireThat(
          Object.hasOwn(packages, r.extra) && Object.hasOwn(plans, r.rateCode),
          'Invalid package or rate code.',
        );
        requireThat(!r.method || methods.includes(r.method), 'Unknown payment method.');
        requireThat(estimate(r) >= -balance(r), 'Refund the excess deposit before reducing the stay.');
        if (r.arrive !== d) r.queue = false;
        if (!available(h, r, r.room)) {
          requireThat(!r.locked, 'Release Do Not Move before changing room availability.');
          r.room = '';
        }
        message = 'Reservation saved · ' + r.id;
        break;
      }

      // Cancel a confirmed reservation (requires zero deposit balance).
      case 'cancel':
        booked();
        requireThat(!balance(r), 'Refund the deposit before cancelling.');
        r.cancelReason = p.reason || 'Guest request';
        h.nextCancellation ??= 900001;
        r.cancellation = h.nextCancellation++;
        r.locked = false;
        r.state = 'Cancelled';
        r.room = '';
        r.queue = false;
        message = 'Cancellation ' + r.cancellation + ' · ' + r.cancelReason;
        break;

      // Reinstate a cancelled reservation or an overnight no-show.
      case 'reinstate':
        if (r?.state === 'No show') {
          requireThat(r.depart > d, 'No overnight stay remains. Day-use bookings are unavailable.');
          requireThat(!r.block, 'Group no-shows require a new allocation.');
          r.arrive = d;
          r.state = 'Cancelled';
          r.locked = false;
        }
        requireThat(
          r?.state === 'Cancelled' && r.arrive >= d,
          'Only a current or future cancellation can be reinstated.',
        );
        if (r.block) {
          const b = h.blocks.find((x) => x.key === r.block);
          requireThat(b && !b.released && pickup(h, b) < b.rooms, 'Block inventory is no longer available.');
        } else
          requireThat(
            roomCount(h, r.type, r.arrive, r.depart, undefined, r.source) > 0,
            'No availability for these nights.',
          );
        r.state = 'Booked';
        message = 'Reservation reinstated';
        break;

      // Same-day reinstatement of a checked-out stay back to In house.
      case 'reinstateCheckout':
        requireThat(
          r && r.state === 'Checked out' && r.depart === d,
          'Only a same-day checked-out reservation can be reinstated.',
        );
        requireThat(
          h.rooms[r.room] && h.rooms[r.room].status !== 'Out of order' && !live(h, r.room),
          'The previous room is occupied or out of order.',
        );
        r.state = 'In house';
        message = 'Checked-out stay reinstated · Room ' + r.room;
        break;

      // Reservation alerts surfaced automatically at Check-In and Billing/Check-Out.
      case 'addAlert': {
        requireThat(r && active(r), 'Select an active stay.');
        const text = String(p.text || '').trim();
        requireThat(alertAreas.includes(p.area), 'Select a valid alert area.');
        requireThat(text.length >= 1 && text.length <= 200, 'Enter an alert message (up to 200 characters).');
        r.alerts.push({ key: r.nextAlert++, area: p.area, text, day: d });
        message = 'Alert added · ' + p.area;
        break;
      }

      case 'removeAlert': {
        requireThat(r && active(r), 'Select an active stay.');
        const idx = r.alerts.findIndex((a) => a.key === Number(p.key));
        requireThat(idx >= 0, 'Alert no longer exists.');
        r.alerts.splice(idx, 1);
        message = 'Alert removed';
        break;
      }

      // Inter-departmental traces linked to a stay and target business date.
      case 'addTrace': {
        requireThat(r && active(r), 'Select an active stay.');
        const text = String(p.text || '').trim();
        const traceDay = Number(p.day);
        requireThat(traceDepartments.includes(p.department), 'Select a valid department.');
        requireThat(text.length >= 1 && text.length <= 240, 'Enter a trace note (up to 240 characters).');
        requireThat(
          Number.isInteger(traceDay) && traceDay >= d && traceDay <= r.depart,
          'Choose a trace date between today and departure.',
        );
        r.traces.push({ key: r.nextTrace++, department: p.department, day: traceDay, text, resolved: false });
        message = 'Trace added · ' + p.department;
        break;
      }

      case 'resolveTrace': {
        requireThat(r && active(r), 'Select an active stay.');
        const trace = r.traces.find((t) => t.key === Number(p.key));
        requireThat(trace && !trace.resolved, 'Choose an open trace.');
        trace.resolved = true;
        message = 'Trace resolved · ' + trace.department;
        break;
      }

      // Guest messages (record and mark delivered once).
      case 'message':
        requireThat(r && active(r), 'Select an active stay.');
        requireThat(p.text?.trim() && p.text.length <= 240, 'Enter a short message.');
        r.messages.push({ day: d, text: p.text.trim(), delivered: false });
        message = 'Guest message saved';
        break;

      case 'deliver':
        requireThat(r?.messages[p.index] && !r.messages[p.index].delivered, 'Choose an undelivered message.');
        r.messages[p.index].delivered = true;
        message = 'Message marked delivered';
        break;

      // Simulated wake-up call request (cleared when time is empty).
      case 'wake':
        inside();
        requireThat(!p.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time), 'Choose a valid time.');
        r.wake = p.time ? { day: p.day, time: p.time } : null;
        requireThat(
          !r.wake || (Number.isInteger(p.day) && p.day >= d && p.day <= r.depart),
          'Choose a date during the stay.',
        );
        message = r.wake ? 'Wake-up call set for ' + date(p.day) + ' ' + p.time : 'Wake-up call cleared';
        break;

      // Pre-arrival deposit collection and refunds.
      case 'deposit':
      case 'refund': {
        booked();
        const refund = action === 'refund';
        requireThat(
          methods.includes(p.label) && Number.isInteger(p.amount) && p.amount > 0,
          'Choose a tender and a positive amount.',
        );
        requireThat(
          p.amount <= (refund ? -balance(r) : estimate(r) + balance(r)),
          'Amount exceeds the refundable credit or the stay total.',
        );
        r.lines.push({
          day: d,
          label: (refund ? 'Deposit refund · ' : 'Deposit · ') + p.label,
          amount: refund ? p.amount : -p.amount,
          kind: action,
        });
        message = (refund ? 'Deposit refunded' : 'Deposit posted') + ' · ' + (p.amount / 100).toFixed(2);
        break;
      }

      // Folio routing instruction add/edit/delete.
      case 'routing':
      case 'removeRouting':
        requireThat(r && active(r), 'Select a current reservation.');
        message = changeRouting(h, r, p, action === 'removeRouting');
        break;

      // Manual transfer of a single unallocated charge between billing windows.
      case 'transfer': {
        inside();
        const line = r.lines[Number(p.index)],
          target = Number(p.target);
        requireThat(
          line && line.amount > 0 && !line.kind && windows.includes(target) && target !== (line.window || 1),
          'Select an eligible charge and a different window.',
        );
        requireThat(
          balance(r, line.window || 1) >= line.amount,
          'The source window has a payment or deposit against this charge.',
        );
        line.window = target;
        message = 'Transferred ' + line.label + ' to window ' + target;
        break;
      }

      // Toggle front-desk arrival queue status.
      case 'queue':
        booked();
        requireThat(r.arrive === d, 'Only today’s guests can join the queue.');
        r.queue = !r.queue;
        message = r.queue ? 'Added to queue' : 'Removed from queue';
        break;

      // Toggle Do Not Move room lock.
      case 'lock':
        requireThat(r && active(r) && r.room, 'Assign a room first.');
        r.locked = !r.locked;
        message = r.locked ? 'Do Not Move applied' : 'Do Not Move released';
        break;

      // Pre-assign (or unassign) a room number for a confirmed booking.
      case 'assign':
        booked();
        requireThat(!r.locked || n === r.room, 'Release Do Not Move before reassigning.');
        requireThat(!n || available(h, r, n), 'Select a matching room available for the full stay.');
        r.room = n;
        message = n ? 'Room ' + n + ' assigned' : 'Assignment removed';
        break;

      // Complete check-in on the arrival date into a ready, vacant room.
      case 'checkin':
        booked();
        requireThat(!r.locked || n === r.room, 'Release Do Not Move before changing rooms.');
        requireThat(d === r.arrive, 'Check-in is available on the arrival date.');
        requireThat(ready(h, r, n), 'Choose a vacant, clean or inspected room available for every night.');
        requireThat(methods.includes(p.method) && p.verified, 'Verify the guest and payment method.');
        r.room = n;
        r.method = p.method;
        r.locked = !!(p.locked || r.locked);
        r.privacy = p.privacy || 'No marketing';
        r.verification = p.verification || 'Simulated ID';
        r.state = 'In house';
        r.queue = false;
        message = 'Checked in · Room ' + n;
        break;

      // Reverse a same-day check-in before any charges are posted.
      case 'reverse':
        inside();
        requireThat(
          r.arrive === d && r.depart > d && !balance(r) && r.lines.every((line) => line.kind),
          'Only a same-day arrival without posted charges or transferred credit can be reversed.',
        );
        requireThat(
          ['Clean', 'Inspected', 'Dirty'].includes(p.status) &&
            ['Retain Room', 'Remove Room'].includes(p.option),
          'Choose room and status options.',
        );
        h.rooms[r.room].status = p.status;
        if (p.option === 'Remove Room') {
          r.room = '';
          r.locked = false;
        }
        r.state = 'Booked';
        r.wake = null;
        message = 'Check-in reversed · ' + p.option;
        break;

      // Convert an in-house stay to a same-day departure (no penalty in training).
      case 'early':
        inside();
        requireThat(r.depart > d, 'Guest is already due out.');
        requireThat(balance(r, 1) >= 0, 'Return the unused deposit credit in Billing first.');
        r.originalDeparture = r.depart;
        r.depart = d;
        r.wake = null;
        message = 'Early departure · now due out';
        break;

      // Refund unused deposit credit in window 1 before early departure.
      case 'returnCredit':
        inside();
        requireThat(balance(r, 1) < 0 && methods.includes(p.label), 'No refundable credit in window 1.');
        r.lines.push({
          day: d,
          label: 'Credit returned · ' + p.label,
          amount: -balance(r, 1),
          kind: 'refund',
        });
        message = 'Unused credit returned';
        break;

      // Extend an in-house guest's departure date if room and inventory allow.
      case 'extend': {
        inside();
        const depart = Number(p.depart);
        requireThat(
          Number.isInteger(depart) && depart > r.depart && depart - r.arrive <= 90,
          'Choose a later departure within 90 nights of arrival.',
        );
        requireThat(!r.block, 'This training hotel requires a separate booking after a block.');
        requireThat(
          available(h, { ...r, arrive: d, depart }, r.room) &&
            roomCount(h, r.type, r.depart, depart, r.id, r.source) > 0,
          'This room or rate inventory is unavailable for the extension.',
        );
        r.depart = depart;
        message = 'Departure extended to ' + date(depart);
        break;
      }

      // Move an in-house guest to another ready room of the same type.
      case 'move':
        inside();
        requireThat(r.depart > d, 'Extend the stay before moving a guest due out.');
        requireThat(!r.locked, 'Release Do Not Move before moving the guest.');
        requireThat(ready(h, { ...r, arrive: d }, n), 'Choose a different ready room.');
        h.rooms[r.room].status = 'Dirty';
        r.room = n;
        message = 'Guest moved to ' + n;
        break;

      // Post a manual folio charge (routed automatically) or partial/full payment.
      case 'charge':
      case 'payment': {
        inside();
        const w = Number(p.window || 1);
        requireThat(windows.includes(w), 'Choose a valid window.');
        const pay = action === 'payment';
        requireThat(
          Number.isInteger(p.amount) && p.amount > 0 && p.amount <= 100000000,
          'Enter an amount between €0.01 and €1,000,000.',
        );
        if (pay)
          requireThat(
            methods.includes(p.label) && p.amount <= balance(r, w),
            'Payment cannot exceed the open balance.',
          );
        else requireThat(chargeCodes.includes(p.label), 'Select a charge.');
        if (pay) r.lines.push({ day: d, label: p.label, amount: -p.amount, window: w });
        else postCharge(r, { day: d, label: p.label, amount: p.amount, window: w });
        message = p.label + ' · €' + (p.amount / 100).toFixed(2) + ' posted';
        break;
      }

      // Post a folio adjustment / rebate against an open balance in a specific window.
      case 'adjust': {
        inside();
        const w = Number(p.window || 1);
        requireThat(windows.includes(w), 'Choose a valid window.');
        requireThat(adjustmentReasons.includes(p.reason), 'Select an adjustment reason.');
        requireThat(
          Number.isInteger(p.amount) && p.amount > 0 && p.amount <= balance(r, w),
          'Adjustment must be positive and cannot exceed the open window balance.',
        );
        r.lines.push({
          day: d,
          label: 'Adjustment · ' + p.reason,
          amount: -p.amount,
          window: w,
          kind: 'adjustment',
        });
        message = 'Adjustment · ' + p.reason + ' · -€' + (p.amount / 100).toFixed(2);
        break;
      }

      // Complete checkout once all 8 billing windows are settled to €0.00.
      case 'checkout':
        inside();
        requireThat(r.depart === d, 'Use Departures to check out guests due today.');
        requireThat(
          windows.every((w) => balance(r, w) === 0),
          'Settle the full balance before checkout.',
        );
        r.state = 'Checked out';
        h.rooms[r.room].status = 'Dirty';
        message = 'Checked out · Room ' + r.room + ' marked dirty';
        break;

      // Update a single room's housekeeping status, including Out of order metadata.
      case 'clean':
        requireThat(h.rooms[n] && conditions.includes(p.status), 'Select a valid room and status.');
        if (p.status === 'Out of order') {
          requireThat(
            !h.stays.some((x) => x.room === n && active(x)),
            'Reassign the room before taking it out of order.',
          );
          const oooReason = String(p.oooReason || '').trim().slice(0, 120) || 'Maintenance';
          const oooReturn =
            p.oooReturn === undefined || p.oooReturn === null || p.oooReturn === ''
              ? null
              : Number(p.oooReturn);
          requireThat(
            oooReturn === null || (Number.isInteger(oooReturn) && oooReturn >= d && oooReturn <= d + 730),
            'Choose a valid expected return date on or after today.',
          );
          h.rooms[n].status = p.status;
          for (const b of h.blocks.filter((b) => !b.released && b.type === h.rooms[n].type && b.depart > d)) {
            requireThat(
              roomCount(h, b.type, Math.max(d, b.arrive), b.depart) >= 0,
              'This would oversell an allocated block.',
            );
          }
          for (const x of h.stays.filter((x) => active(x) && x.type === h.rooms[n].type))
            requireThat(
              roomCount(h, x.type, Math.max(d, x.arrive), x.depart) >= 0,
              'This would oversell an existing night.',
            );
          h.rooms[n].oooReason = oooReason;
          h.rooms[n].oooReturn = oooReturn;
          message =
            'Room ' +
            n +
            ' · Out of order (' +
            oooReason +
            (oooReturn !== null ? ' · return ' + date(oooReturn) : '') +
            ')';
        } else {
          h.rooms[n].status = p.status;
          h.rooms[n].oooReason = '';
          h.rooms[n].oooReturn = null;
          message = 'Room ' + n + ' · ' + p.status;
        }
        break;

      // Update housekeeping status across multiple in-service rooms at once.
      case 'bulkClean': {
        const roomList = Array.isArray(p.rooms) ? p.rooms.map(String) : [];
        requireThat(roomList.length > 0, 'Select at least one room to update.');
        requireThat(
          ['Clean', 'Inspected', 'Dirty'].includes(p.status),
          'Bulk update supports Clean, Inspected or Dirty status only.',
        );
        for (const room of roomList) {
          requireThat(
            h.rooms[room] && h.rooms[room].status !== 'Out of order',
            'Room ' + room + ' is Out of order and cannot be bulk-updated.',
          );
        }
        for (const room of roomList) {
          h.rooms[room].status = p.status;
          h.rooms[room].oooReason = '';
          h.rooms[room].oooReturn = null;
        }
        message = 'Bulk housekeeping · ' + roomList.length + ' room(s) → ' + p.status;
        break;
      }

      // Single-transaction Night Audit / End of Day procedure.
      case 'audit':
        requireThat(
          !h.stays.some((x) => x.state === 'In house' && x.depart <= d),
          'Complete all departures first.',
        );
        for (const x of h.stays) {
          if (x.state === 'In house') night(x, d);
          if (x.state === 'Booked' && x.arrive === d) {
            requireThat(!balance(x), 'Resolve deposits on unclaimed arrivals before audit.');
            x.state = 'No show';
            x.queue = false;
            x.room = '';
          }
        }
        for (const b of h.blocks) if (b.arrive <= d) b.released = true;
        h.today++;
        message = 'Night audit completed · ' + date(h.today);
        break;

      default:
        throw Error('Unknown action');
    }

    // Record every successful state mutation at the front of the local activity log.
    h.log.unshift({
      day: d,
      action,
      id: r?.id || 0,
      name: r?.name || '',
      room: n,
      status: p.status || '',
      message,
    });
    return h;
  }

  return {
    seed,
    channels,
    pickup,
    upgrade,
    roomCount,
    plans,
    price,
    packages,
    estimate,
    windows,
    routeCodes,
    chargeCodes,
    profileKinds,
    alertAreas,
    traceDepartments,
    adjustmentReasons,
    types,
    methods,
    conditions,
    apply,
    balance,
    find,
    available,
    ready,
    active,
    live,
    free,
    number,
    date,
    start,
  };
})();
if (typeof module !== 'undefined') module.exports = Hotel;
