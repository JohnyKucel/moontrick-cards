// The Cartographer: bids from the real strength of his hand and plays each
// trick with intent — win as cheaply as possible, duck tricks he does not
// need, hoard trump and specials for the moment they flip his bid. He gets
// sharper every round: less bid noise, fewer careless plays.
import { effectiveCard, isSpecial, legalCards, trickWinner } from './cards.js';

// Expected tricks from a hand: trump length and honours, side Aces/Kings,
// specials, and short suits he can trump into.
export function handStrength(hand, trump) {
  let score = 0;
  const bySuit = {};
  for (const card of hand) {
    if (card.kind === 'wild') score += 1.0;
    else if (card.kind === 'mirror') score += 0.75;
    else if (card.kind === 'eclipse') score += card.newTrump === trump ? 0.25 : 0.7;
    else if (card.kind === 'anchor') score += 0.05;
    else {
      (bySuit[card.suit] ??= []).push(card.value);
      if (card.suit === trump) score += card.value >= 12 ? 0.95 : card.value >= 9 ? 0.62 : 0.34;
      else if (card.value === 14) score += 0.88;
      else if (card.value === 13) score += 0.55;
      else if (card.value === 12) score += 0.3;
    }
  }
  const trumpCount = (bySuit[trump] ?? []).length;
  for (const [suit, values] of Object.entries(bySuit)) {
    if (suit !== trump && values.length <= 1 && trumpCount >= 2) score += 0.35; // ruffing shape
    if (suit === trump && values.length >= 4) score += 0.4;
  }
  return score;
}

export function aiBid(hand, trump, round, rng) {
  const expected = handStrength(hand, trump);
  const noise = Math.max(0, 1.15 - round * 0.18); // early rounds he misreads his chart
  const jitter = (rng() * 2 - 1) * noise;
  return Math.max(0, Math.min(hand.length, Math.round(expected + jitter)));
}

// view: { hand, trump, ledCard, bid, tricksWon, tricksLeft, round, rng }
export function aiChooseCard(view) {
  const { hand, trump, ledCard, bid, tricksWon, tricksLeft, round, rng } = view;
  const legal = legalCards(hand, ledCard, trump);
  const need = bid - tricksWon;                 // tricks still required for the exact bid
  const mustWinOut = need >= tricksLeft;        // every remaining trick matters
  const alreadyMade = need <= 0;                // bid secured: extra tricks now hurt
  const careless = round <= 2 && rng() < 0.22;  // early-round sloppiness he grows out of
  if (careless) return legal[Math.floor(rng() * legal.length)];

  const cost = (card) => {
    // What playing this card spends: trump and specials are precious,
    // low side cards are pocket change.
    if (card.kind === 'wild') return 100;
    if (card.kind === 'eclipse') return card.newTrump === trump ? 30 : 78;
    if (card.kind === 'mirror') return 70;
    if (card.kind === 'anchor') return 1;
    if (card.suit === trump) return 40 + card.value;
    return card.value;
  };
  const cheapest = (cards) => cards.slice().sort((a, b) => cost(a) - cost(b))[0];
  const priciest = (cards) => cards.slice().sort((a, b) => cost(b) - cost(a))[0];

  if (!ledCard) {
    // Leading. With the bid already made, shed the card most likely to lose;
    // an Anchor is perfect for that. Needing tricks, lead strength: a side
    // Ace, then high trump to draw the player's, then from his longest suit.
    if (alreadyMade) {
      const anchor = legal.find((c) => c.kind === 'anchor');
      if (anchor) return anchor;
      return cheapest(legal.filter((c) => c.kind === 'suit')) ?? cheapest(legal);
    }
    const sideAce = legal.find((c) => c.kind === 'suit' && c.suit !== trump && c.value === 14);
    if (sideAce && (mustWinOut || need >= 2)) return sideAce;
    const trumps = legal.filter((c) => c.kind === 'suit' && c.suit === trump)
      .sort((a, b) => b.value - a.value);
    if (trumps.length >= 3 && need >= 2) return trumps[0];
    const suits = {};
    for (const c of legal) if (c.kind === 'suit' && c.suit !== trump) (suits[c.suit] ??= []).push(c);
    const longest = Object.values(suits).sort((a, b) => b.length - a.length)[0];
    if (longest) return longest.slice().sort((a, b) => a.value - b.value)[0];
    return cheapest(legal);
  }

  // Following: split legal cards into those that take the trick and those
  // that duck it, then decide from the bid arithmetic.
  const winners = legal.filter((c) => trickWinner(ledCard, c, trump).winner === 'follower');
  const losers = legal.filter((c) => !winners.includes(c));
  const eclipseSteal = winners.find((c) => c.kind === 'eclipse' && c.newTrump !== trump);
  if (alreadyMade) {
    // Duck with the cheapest loser; if forced to win, win with the card
    // whose loss hurts least later (never burn a Wild to overshoot).
    if (losers.length) return cheapest(losers);
    return cheapest(winners);
  }
  if (need > 0 && winners.length) {
    const plainWinners = winners.filter((c) => !isSpecial(c));
    // An Eclipse that rewrites trump is worth it when the led card is a
    // trump honour he cannot otherwise beat, or when he must win out.
    if (eclipseSteal && (mustWinOut || !plainWinners.length)) return eclipseSteal;
    if (plainWinners.length) return cheapest(plainWinners);
    // Only specials win it: spend one when the bid demands it.
    if (mustWinOut || need >= tricksLeft - 1) return cheapest(winners);
    if (losers.length) return cheapest(losers);
    return cheapest(winners);
  }
  if (losers.length) {
    // Duck, but keep trump: throw the highest worthless side card first so
    // low cards stay for later ducks — unless it is an Anchor, which pays.
    const anchor = losers.find((c) => c.kind === 'anchor');
    if (anchor) return anchor;
    const sideLosers = losers.filter((c) => c.kind === 'suit' && c.suit !== trump);
    if (sideLosers.length) return priciest(sideLosers);
    return cheapest(losers);
  }
  return cheapest(winners.length ? winners : legal);
}

// A one-line read of his plan, shown under his portrait so the player can
// feel the mind across the table.
export function aiIntentLine(bid, tricksWon, tricksLeft) {
  const need = bid - tricksWon;
  if (need <= 0) return 'his bid is made — now he ducks every trick he can';
  if (need >= tricksLeft) return 'he needs every trick left. Expect trump and specials.';
  return `he still needs ${need} of the last ${tricksLeft} tricks`;
}
export { effectiveCard };
