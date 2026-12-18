// Moontrick rendering: hand-drawn SVG suit pips, parchment cards, the
// Cartographer's portrait and every panel's markup. All art is code.
import { SPECIALS, faceLabel, suitById } from './cards.js';

export function suitIcon(suitId, color = null) {
  const c = color ?? suitById(suitId).color;
  const paths = {
    crescent: `<path d="M62 8a42 42 0 1 0 30 72A34 34 0 0 1 62 8Z" fill="${c}"/><circle cx="74" cy="26" r="6" fill="${c}"/>`,
    comet: `<circle cx="62" cy="62" r="20" fill="${c}"/><path d="M48 48 8 14l34 6L18 8l40 28-14 2 18 14Z" fill="${c}" opacity=".8"/><circle cx="56" cy="56" r="7" fill="#fff3cf" opacity=".85"/>`,
    tide: `<path d="M6 38c14-16 28-16 42 0s28 16 42 0" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round"/><path d="M6 68c14-16 28-16 42 0s28 16 42 0" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round" opacity=".55"/>`,
    bloom: `<g fill="${c}"><ellipse cx="48" cy="24" rx="13" ry="20"/><ellipse cx="72" cy="42" rx="13" ry="20" transform="rotate(72 72 42)"/><ellipse cx="63" cy="70" rx="13" ry="20" transform="rotate(144 63 70)"/><ellipse cx="33" cy="70" rx="13" ry="20" transform="rotate(216 33 70)"/><ellipse cx="24" cy="42" rx="13" ry="20" transform="rotate(288 24 42)"/></g><circle cx="48" cy="48" r="10" fill="#eec25e"/>`,
  };
  return `<svg viewBox="0 0 96 96" aria-hidden="true">${paths[suitId]}</svg>`;
}

export function specialIcon(kind) {
  const gold = '#eec25e';
  const paths = {
    wild: `<path d="M48 4l10 30 32 2-25 20 8 32-25-18-25 18 8-32L6 36l32-2Z" fill="${gold}"/>`,
    eclipse: `<circle cx="48" cy="48" r="30" fill="none" stroke="${gold}" stroke-width="7"/><circle cx="62" cy="40" r="24" fill="#1c1844"/><circle cx="48" cy="48" r="30" fill="none" stroke="${gold}" stroke-width="3" opacity=".5"/>`,
    mirror: `<ellipse cx="48" cy="42" rx="26" ry="34" fill="#9fd8e8" stroke="${gold}" stroke-width="6"/><path d="M34 62 58 22" stroke="#ffffff" stroke-width="7" stroke-linecap="round" opacity=".8"/><path d="M48 76v14" stroke="${gold}" stroke-width="8" stroke-linecap="round"/>`,
    anchor: `<path d="M48 14v58M28 34h40M18 58c2 18 14 28 30 28s28-10 30-28M18 58l-6 12M18 58l13 4M78 58l6 12M78 58l-13 4" fill="none" stroke="${gold}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="14" r="8" fill="none" stroke="${gold}" stroke-width="6"/>`,
  };
  return `<svg viewBox="0 0 96 96" aria-hidden="true">${paths[kind]}</svg>`;
}

const el = (tag, className, html = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html) node.innerHTML = html;
  return node;
};

// One parchment card. opts: { trump, mini, trick, back, peeked }
export function cardElement(card, opts = {}) {
  if (opts.back) {
    const back = el('div', `card back${opts.mini ? ' mini' : ''}`, '<div class="back-moon"></div>');
    back.dataset.cardId = card?.id ?? '';
    return back;
  }
  const classes = ['card'];
  if (opts.mini) classes.push('mini');
  if (opts.trick) classes.push('trick-card');
  if (card.kind !== 'suit') classes.push('special');
  if (card.kind === 'suit' && card.suit === opts.trump) classes.push('trump-card');
  if (opts.peeked) classes.push('peeked');
  const node = el('div', classes.join(' '));
  node.dataset.cardId = card.id;
  if (card.kind === 'suit') {
    const suit = suitById(card.suit);
    const label = faceLabel(card.value);
    const corner = `<div class="val" style="color:${suit.color}">${label}</div>${suitIcon(card.suit)}`;
    node.innerHTML = `
      <div class="corner">${corner}</div>
      ${card.value >= 11
        ? `<div class="face-letter" style="color:${suit.color}">${label}</div><div class="pip" style="width:30px;height:30px;top:65%">${suitIcon(card.suit)}</div>`
        : `<div class="pip">${suitIcon(card.suit)}</div>`}
      <div class="suit-name" style="color:${suit.color}">${suit.name}${card.suit === opts.trump ? ' · trump' : ''}</div>
      <div class="corner br">${corner}</div>`;
    node.title = `${label} of ${suit.name}${card.suit === opts.trump ? ' (trump)' : ''}`;
  } else {
    const spec = SPECIALS[card.kind];
    const sub = card.kind === 'eclipse'
      ? `<div class="pip" style="width:22px;height:22px;top:49%">${suitIcon(card.newTrump, '#ffe9b0')}</div>`
      : '';
    node.innerHTML = `
      <div class="special-pip">${specialIcon(card.kind)}</div>${sub}
      <div class="effect">${card.kind === 'eclipse' ? `Trump becomes ${suitById(card.newTrump).name}. Counts as trump 10.` : spec.effect}</div>
      <div class="suit-name">${spec.name}</div>`;
    node.title = `${spec.name} — ${spec.effect}`;
  }
  if (opts.peeked) node.appendChild(el('div', 'peek-tag', 'PEEKED'));
  return node;
}

// The Cartographer: a compass-rose head over a chart-covered coat, drawn
// as inline SVG so he needs no image file.
export function cartographerPortrait(mood = 'calm') {
  const brow = mood === 'losing' ? 'M38 44l14 5M86 44L72 49' : 'M38 42h14M72 42h14';
  const mouth = mood === 'winning' ? 'M50 74q12 9 24 0' : mood === 'losing' ? 'M50 78q12-8 24 0' : 'M52 75h20';
  return `<svg viewBox="0 0 124 148" width="104" height="124" aria-hidden="true">
    <path d="M18 148c2-34 20-50 44-50s42 16 44 50Z" fill="#2e2a63"/>
    <path d="M18 148c2-34 20-50 44-50v50Z" fill="#38336f"/>
    <path d="M62 98l-16 50h32Z" fill="#f3e9d2"/>
    <path d="M62 104l-7 16 7 10 7-10Z" fill="#d94f30"/>
    <circle cx="62" cy="56" r="40" fill="#e8c39a"/>
    <path d="M22 52a40 40 0 0 1 80 0l-8-4a34 34 0 0 0-64 0Z" fill="#4a2f22"/>
    <path d="M14 44q48-30 96 0l-6 10q-42-22-84 0Z" fill="#1c1844" stroke="#eec25e" stroke-width="2.5"/>
    <circle cx="62" cy="22" r="7" fill="#eec25e"/>
    <path d="M62 15v14M55 22h14" stroke="#8a6410" stroke-width="2"/>
    <circle cx="45" cy="56" r="4.4" fill="#262140"/><circle cx="79" cy="56" r="4.4" fill="#262140"/>
    <path d="${brow}" stroke="#4a2f22" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M62 58v10" stroke="#c99a68" stroke-width="3" stroke-linecap="round"/>
    <path d="${mouth}" fill="none" stroke="#8a4b32" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M34 84q28 14 56 0l-4 12q-24 10-48 0Z" fill="#d8d2e8"/>
    <circle cx="96" cy="92" r="13" fill="none" stroke="#eec25e" stroke-width="3"/>
    <path d="M96 82v20M86 92h20M89 85l14 14M103 85L89 99" stroke="#eec25e" stroke-width="1.8"/>
  </svg>`;
}

// Stars, hanging lanterns and the market canopy over the table.
export function paintSky(skyEl, rng) {
  let html = '<div class="canopy"></div><div class="big-moon"></div>';
  for (let i = 0; i < 90; i++) {
    const s = 1 + rng() * 2.4;
    html += `<span class="star" style="left:${(rng() * 100).toFixed(1)}%;top:${(rng() * 62).toFixed(1)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;opacity:${(0.3 + rng() * 0.7).toFixed(2)}"></span>`;
  }
  const lanternSpots = [[70, 66], [210, 44], [1060, 120], [1180, 210], [46, 300], [1196, 430], [90, 560]];
  for (const [x, y] of lanternSpots) html += `<span class="lantern" style="left:${x}px;top:${y}px"></span>`;
  skyEl.innerHTML = html;
}

export function bidPillHtml(label, bid, tricksWon, tricksTotal) {
  if (bid === null || bid === undefined) return '';
  const state = tricksWon === bid ? 'exact' : tricksWon > bid ? 'over' : '';
  const note = tricksWon === bid ? ' · exact so far' : tricksWon > bid ? ' · over bid' : ` · needs ${bid - tricksWon} more`;
  return `${label} bid <b>${bid}</b> · tricks <span class="${state}">${tricksWon}/${tricksTotal}</span>${note}`;
}

export function scoreRowsHtml(playerScore, aiScore, target) {
  const row = (name, score, cls) => `
    <div class="score-row"><div class="sr-top"><span>${name}</span><span class="sr-num">${score}</span></div>
    <div class="score-bar"><div class="score-fill ${cls}" style="width:${Math.max(0, Math.min(100, (score / target) * 100))}%"></div></div></div>`;
  return row('You', playerScore, 'you') + row('The Cartographer', aiScore, 'him');
}
