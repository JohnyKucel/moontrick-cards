// Moontrick card model: four night-market suits, the special cards, deck
// building, legal plays and trick comparison. Pure logic, no DOM.

export const SUITS = [
  { id: 'crescent', name: 'Crescent', color: '#c98a12' },
  { id: 'comet', name: 'Comet', color: '#d94f30' },
  { id: 'tide', name: 'Tide', color: '#14707e' },
  { id: 'bloom', name: 'Bloom', color: '#b83a6e' },
];
export const suitById = (id) => SUITS.find((s) => s.id === id);
export const TARGET_SCORE = 120;
export const FOCUS_MAX = 9;
export const FOCUS_COSTS = { peek: 2, swap: 2, double: 3 };

export const SPECIALS = {
  wild: { name: 'Wild Star', effect: 'Counts as trump 16. Beats every card.' },
  eclipse: { name: 'Eclipse', effect: 'Trump changes to the suit shown. Counts as trump 10.' },
  mirror: { name: 'Mirror', effect: 'Copies the led card, one higher. Leads as trump 8.' },
  anchor: { name: 'Anchor', effect: 'Loses on purpose: +3 Focus when it drops the trick.' },
};

// Deterministic RNG (mulberry32) so ?seed= staging and tests replay exactly.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 1;
export function suitCard(suit, value) {
  return { id: nextId++, kind: 'suit', suit, value };
}
export function specialCard(kind, newTrump = null) {
  return { id: nextId++, kind, suit: null, value: null, newTrump };
}

// 52 suit cards (2..14, 14 = Ace) plus specials. Later rounds deal more
// specials into the deck, so the table gets stranger as the race tightens.
export function buildDeck(rng, round) {
  const deck = [];
  for (const suit of SUITS) for (let v = 2; v <= 14; v++) deck.push(suitCard(suit.id, v));
  deck.push(specialCard('wild'), specialCard('wild'));
  deck.push(specialCard('mirror'), specialCard('mirror'));
  deck.push(specialCard('anchor'), specialCard('anchor'));
  for (const suit of SUITS) deck.push(specialCard('eclipse', suit.id));
  if (round >= 3) deck.push(specialCard('wild'), specialCard('mirror'));
  if (round >= 5) deck.push(specialCard('anchor'), specialCard('eclipse', SUITS[Math.floor(rng() * 4)].id));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const isSpecial = (card) => card.kind !== 'suit';
export const faceLabel = (value) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[value] ?? String(value));

export function cardName(card) {
  if (card.kind === 'suit') return `${faceLabel(card.value)} of ${suitById(card.suit).name}`;
  if (card.kind === 'eclipse') return `Eclipse (${suitById(card.newTrump).name} trump)`;
  return SPECIALS[card.kind].name;
}

// What a card counts as once it is on the table. leadSuit is the effective
// suit of the card led (null when an Anchor led); ledEffective is that
// card's effective form, which a Mirror copies.
export function effectiveCard(card, trump, leadSuit = null, ledEffective = null) {
  switch (card.kind) {
    case 'suit': return { suit: card.suit, value: card.value };
    case 'wild': return { suit: trump, value: 16 };
    case 'eclipse': return { suit: card.newTrump, value: 10 };
    case 'mirror':
      if (ledEffective) return { suit: ledEffective.suit, value: Math.min(15, ledEffective.value + 1) };
      return { suit: trump, value: 8 };
    case 'anchor': return { suit: null, value: 1 };
    default: return { suit: leadSuit, value: 0 };
  }
}

// The suit a follower must match, or null when anything may be played.
export function leadSuitOf(ledCard, trump) {
  if (!ledCard) return null;
  if (ledCard.kind === 'anchor') return null;
  return effectiveCard(ledCard, trump).suit;
}

// Specials may always be played; a suit card must follow the led suit when
// the hand holds any card of that suit.
export function legalCards(hand, ledCard, trump) {
  const lead = leadSuitOf(ledCard, trump);
  if (!ledCard || !lead) return hand.slice();
  const followers = hand.filter((c) => c.kind === 'suit' && c.suit === lead);
  if (followers.length === 0) return hand.slice();
  return hand.filter((c) => isSpecial(c) || c.suit === lead);
}
export const isLegal = (hand, card, ledCard, trump) =>
  legalCards(hand, ledCard, trump).some((c) => c.id === card.id);

// Winner of a two-card trick. An Eclipse rewrites trump before the trick is
// judged, which is exactly how it steals a trump Ace: the Ace stops being
// trump the moment the Eclipse lands.
export function trickWinner(leaderCard, followerCard, trump) {
  let judgedTrump = trump;
  if (leaderCard.kind === 'eclipse') judgedTrump = leaderCard.newTrump;
  if (followerCard.kind === 'eclipse') judgedTrump = followerCard.newTrump;
  const leadEff = effectiveCard(leaderCard, judgedTrump);
  const followEff = effectiveCard(followerCard, judgedTrump, leadEff.suit, leadEff);
  const rank = (eff) => {
    if (eff.suit === judgedTrump) return 200 + eff.value;
    if (eff.suit !== null && eff.suit === leadEff.suit) return 100 + eff.value;
    if (eff.suit === null) return eff.value; // an Anchor is built to lose: any real card beats it
    return eff.value;
  };
  return {
    winner: rank(followEff) > rank(leadEff) ? 'follower' : 'leader',
    trumpAfter: judgedTrump,
    leadEff, followEff,
  };
}

// Round scoring: 8 per trick taken, a fat bonus for calling your exact
// number, and a penalty that grows with how far the bid missed.
export function scoreRound(bid, tricksTaken) {
  const trickPoints = tricksTaken * 8;
  const exact = bid === tricksTaken;
  const bidPoints = exact ? 25 + bid * 4 : -6 * Math.abs(bid - tricksTaken);
  return { trickPoints, bidPoints, exact, total: trickPoints + bidPoints };
}

export const handSizeForRound = (round) => Math.min(9, 4 + round);
export const sortHand = (hand) => hand.slice().sort((a, b) => {
  const order = (c) => (c.kind === 'suit' ? SUITS.findIndex((s) => s.id === c.suit) * 20 + c.value : 200 + c.kind.length);
  return order(a) - order(b);
});
