'use strict';
// ============================================================================
// Haven PMS Original Vector Icons & Streetscape Artwork (src/visual.js)
// ============================================================================
// Zero external images or icon fonts — everything works 100% offline inside
// WebView2. Icons share a 24×24 viewBox with consistent stroke weight.
// ============================================================================

const paths = {
  bell: 'M2 19h20M4 16h16a8 8 0 0 0-16 0ZM12 8V5M10 5h4M7 14a5 5 0 0 1 4-4',
  hotel: 'M3 21h18M5 21V3h14v18M9 21v-5h6v5M9 7h1m4 0h1m-6 4h1m4 0h1',
  front: 'M3 20h18v-6H3zM8 14V9h8v5M12 9V6M10 6h4M5 4h14',
  cal: 'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4M7 14h2m3 0h1m3 0h1M7 17h2m3 0h1',
  bed: 'M2 19V5m0 11h20v3m0-3v-4q0-3-3-3h-7v7M9 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  card: 'M2 5h20v14H2zM2 10h20M6 15h4',
  chart: 'M4 3v18h17M9 16v-6m5 6V5m5 11v-4',
  book: 'M2 6l10-4 10 4-10 5zM6 9v6q6 5 12 0V9m4-3v9',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18L18 6',
  plus: 'M5 12h14M12 5v14',
  search: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  timeline: 'M4 3v18M8 5h11v3H8zM12 12h9v3h-9zM8 19h7',
  sort: 'M8 20V4L4 8M16 4v16l4-4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21q0-7 8-7t8 7',
};

// Returns an inline SVG element for the requested icon key.
function icon(k) {
  return (
    '<svg class="icon-' +
    k +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[k] +
    '"/></svg>'
  );
}

// Original Madrid-inspired streetscape SVG rendered behind the hero heading.
// Assembled procedurally from repeating arched windows, balconies, and towers.
function skyline() {
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  function facade(x, y, cols, levels, tower = false) {
    const w = cols * 17 + 10;
    return `<g transform="translate(${x} ${y})">
    ${
      tower
        ? `<path fill="#79ada9" d="M4 0Q5-20 ${w / 2}-24Q${w - 5}-20 ${w - 4} 0ZM${w / 2}-24v-10"/><path d="M${w / 2 - 9} 0q1-19 9-24 8 6 9 24" fill="none"/>`
        : `<path fill="#9bbfba" d="M0 0l6-12h${w - 12}l6 12Z"/>${repeat(cols, (i) => `<path d="M${10 + i * 17} -1v-6l3-3 3 3v6" fill="#e2ece1"/>`)}`
    }
    <path d="M0 0h${w}v120H0z" fill="#e6eee2"/><path d="M${w - 5} 0h5v108h-5z" fill="#bbd6cf" stroke="none"/>
    <path d="M-3 -1h${w + 6}v3H-3z" fill="#dbe8de"/>
    ${repeat(levels, (j) => `<g transform="translate(0 ${j * 19 + 5})">${repeat(cols, (i) => `<g transform="translate(${i * 17 + 9} 0)"><path d="M0 12V4a4 4 0 0 1 8 0v8Z" fill="#9abfb8"/><path d="M4 1v11M0 5h8" stroke="#f4efe1"/><path d="M-2 9h12v4H-2zM0 9v4m3-4v4m3-4v4m2-4v4" fill="none"/></g>`)}<path d="M0 15h${w}"/></g>`)}
    </g>`;
  }
  return `<svg viewBox="0 0 730 122" aria-hidden="true" fill="none"><circle cx="385" cy="74" r="52" fill="#f3d9ac"/>
  <g stroke="#86aea8" stroke-width="1.2"><path d="M245 42q6-1 9 4 3-6 11-7m8-15q5 0 7 3 3-5 9-4m-70 40q4-1 7 2 2-4 7-4M580 18q6-1 10 4 3-5 10-6"/></g>
  <g fill="#a2c6c1" opacity=".58">${repeat(27, (i) => `<rect x="${i * 26 + 62}" y="${113 - ((i * 13) % 37)}" width="29" height="55"/>`)}
  <path d="M284 120V76h4q0-11 7-13l3-20 3 20q7 2 7 13h4v44Z"/></g>
  <g stroke="#538c89" stroke-width=".93">${facade(316, 91, 5, 2)}${facade(630, 80, 7, 3)}${facade(415, 58, 10, 4)}${facade(392, 42, 2, 5, true)}${facade(577, 42, 2, 5, true)}${facade(486, 50, 3, 4)}
  <path fill="#d4e5da" d="M480 50l36-18 36 18z"/><circle cx="516" cy="43" r="3" fill="#6a9992"/>
  <path d="M516 32V9l18 4-18 6" fill="#528c84"/><path d="M482 107h69l9 12h-87z" fill="#689e96"/>
  ${[130, 178, 225, 314, 347, 375, 448, 587, 631, 659, 708, 737].map((x, i) => `<g transform="translate(${x} 125) scale(${0.55 + (i % 5) * 0.15})"><path d="M0-6c-25 0-25-24-15-28 0-25 26-28 29-8 17 10 11 35-14 36" fill="${i % 2 ? '#80b3a5' : '#9bc7b6'}"/><path d="M0 0v-39M0-17l10-12M0-24l-9-9"/></g>`).join('')}</g></svg>`;
}
