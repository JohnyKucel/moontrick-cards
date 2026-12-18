// Moontrick — bid, trump, outwit the Cartographer.
// A trick-taking duel at a moonlit night market: call exactly how many
// tricks you will take, follow suit, spend Focus on Peek / Swap / Double,
// and race the Cartographer to 120. Hands grow and he sharpens each round.
import {
  FOCUS_COSTS, FOCUS_MAX, SPECIALS, TARGET_SCORE, buildDeck, cardName,
  handSizeForRound, isLegal, leadSuitOf, legalCards, makeRng, scoreRound, sortHand,
  specialCard, suitById, suitCard, trickWinner,
} from './cards.js';
import { aiBid, aiChooseCard, aiIntentLine } from './ai.js';
import { isMuted, setMuted, sounds } from './audio.js';
import { bidPillHtml, cardElement, cartographerPortrait, paintSky, scoreRowsHtml, suitIcon } from './render.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 2147483647);

const S = {
  phase: 'title', // title | tutorial | bid | play | roundEnd | matchEnd
  rng: makeRng(seed),
  round: 1, trump: 'crescent', deck: [], discard: [],
  playerHand: [], aiHand: [], peekedId: null,
  playerBid: null, aiBidValue: null, playerTricks: 0, aiTricks: 0,
  leader: 'player', turn: 'player', trick: { player: null, ai: null },
  playerScore: 0, aiScore: 0, focus: 3, doubleArmed: false, swapMode: false,
  selected: -1, history: [], paused: false, helpOpen: false, busy: false,
  tutorialStep: 0, seenTutorial: false, log: [], hint: '', bannerTimer: null,
  anim: {}, matchToken: 0, winner: null,
};

const handSize = () => handSizeForRound(S.round);
const tricksPlayed = () => S.playerTricks + S.aiTricks;
const tricksLeft = () => handSize() - tricksPlayed();
const other = (who) => (who === 'player' ? 'ai' : 'player');
const wait = async (ms) => {
  let left = ms;
  while (left > 0) {
    await new Promise((r) => setTimeout(r, Math.min(60, left)));
    if (!S.paused && !S.helpOpen) left -= 60;
  }
};

function logLine(html) {
  S.log = [html, ...S.log].slice(0, 3);
}
function showBanner(text, ms = 1900) {
  const banner = $('banner');
  banner.textContent = text;
  banner.classList.add('show');
  clearTimeout(S.bannerTimer);
  S.bannerTimer = setTimeout(() => banner.classList.remove('show'), ms);
}
function floater(text, x, y, cls = '') {
  const node = document.createElement('div');
  node.className = `floater ${cls}`;
  node.textContent = text;
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  $('floaters').appendChild(node);
  setTimeout(() => node.remove(), 1600);
}

/* ---------------- match flow ---------------- */

function newMatch() {
  S.matchToken++;
  S.round = 1;
  S.playerScore = 0;
  S.aiScore = 0;
  S.focus = 3;
  S.history = [];
  S.winner = null;
  S.log = [];
  startRound();
  if (!S.seenTutorial) {
    S.phase = 'tutorial';
    S.tutorialStep = 0;
  }
  render();
}

function startRound() {
  S.deck = buildDeck(S.rng, S.round);
  const n = handSize();
  S.playerHand = sortHand(S.deck.splice(0, n));
  S.aiHand = S.deck.splice(0, n);
  // Trump is the suit of the first suit card turned up from the deck.
  let trumpCard = S.deck.find((c) => c.kind === 'suit');
  S.trump = trumpCard.suit;
  S.deck.splice(S.deck.indexOf(trumpCard), 1);
  S.discard = [trumpCard];
  S.peekedId = null;
  S.playerBid = null;
  S.aiBidValue = aiBid(S.aiHand, S.trump, S.round, S.rng);
  S.playerTricks = 0;
  S.aiTricks = 0;
  S.trick = { player: null, ai: null };
  S.leader = S.round % 2 === 1 ? 'player' : 'ai';
  S.turn = S.leader;
  S.doubleArmed = false;
  S.swapMode = false;
  S.selected = -1;
  S.busy = false;
  S.phase = 'bid';
  S.anim = { deal: true };
  S.hint = `${suitById(S.trump).name} is trump. Call exactly how many tricks you will take.`;
  logLine(`Round ${S.round}: <b>${suitById(S.trump).name}</b> trump, ${n} cards each. ${S.leader === 'player' ? 'You lead.' : 'He leads.'}`);
  sounds.deal();
}

async function placeBid(bid) {
  if (S.phase !== 'bid') return;
  S.playerBid = bid;
  S.phase = 'play';
  sounds.bid();
  logLine(`You bid <b>${bid}</b>. The Cartographer bid <b>${S.aiBidValue}</b>.`);
  showBanner(`Bids locked — you ${bid} · him ${S.aiBidValue}`, 1600);
  render();
  const token = S.matchToken;
  await wait(650);
  if (token !== S.matchToken) return;
  if (S.turn === 'ai') aiTurn();
  else updateHint();
  render();
}

function updateHint() {
  if (S.phase !== 'play') return;
  if (S.swapMode) { S.hint = 'Swap: click one of your cards to trade it with the deck.'; return; }
  if (S.turn === 'ai') { S.hint = 'The Cartographer is charting his card…'; return; }
  const led = S.trick.ai;
  if (led) {
    const legal = legalCards(S.playerHand, led, S.trump);
    S.hint = legal.length < S.playerHand.length
      ? `He led ${cardName(led)}. Follow suit if you can — specials are always legal.`
      : `He led ${cardName(led)}. You cannot follow, so trump or a special can steal it.`;
  } else {
    S.hint = `Your lead. You need ${Math.max(0, S.playerBid - S.playerTricks)} more trick${S.playerBid - S.playerTricks === 1 ? '' : 's'} for your bid.`;
  }
}

async function aiTurn() {
  if (S.phase !== 'play' || S.turn !== 'ai' || S.busy) return;
  S.busy = true;
  updateHint();
  render();
  const token = S.matchToken;
  await wait(780);
  if (token !== S.matchToken || S.phase !== 'play') { S.busy = false; return; }
  const card = aiChooseCard({
    hand: S.aiHand, trump: S.trump, ledCard: S.trick.player,
    bid: S.aiBidValue, tricksWon: S.aiTricks, tricksLeft: tricksLeft(),
    round: S.round, rng: S.rng,
  });
  S.busy = false;
  playCard('ai', card);
}

function playCard(who, card) {
  const hand = who === 'player' ? S.playerHand : S.aiHand;
  hand.splice(hand.findIndex((c) => c.id === card.id), 1);
  if (S.peekedId === card.id) S.peekedId = null;
  S.trick[who] = card;
  S.selected = -1;
  S.anim = { [`play-${who}`]: card.id };
  sounds.play();
  if (card.kind === 'eclipse') {
    S.trump = card.newTrump;
    sounds.eclipse();
    showBanner(`ECLIPSE — trump is now ${suitById(S.trump).name}`);
    logLine(`${who === 'player' ? 'You play' : 'He plays'} <b>Eclipse</b>: trump becomes <b>${suitById(S.trump).name}</b>.`);
  } else if (card.kind === 'wild') {
    sounds.wild();
    showBanner('WILD STAR — trump 16');
    logLine(`${who === 'player' ? 'You play' : 'He plays'} the <b>Wild Star</b>.`);
  } else {
    logLine(`${who === 'player' ? 'You play' : 'He plays'} <b>${cardName(card)}</b>.`);
  }
  render();
  if (S.trick.player && S.trick.ai) resolveTrick();
  else {
    S.turn = other(who);
    updateHint();
    render();
    if (S.turn === 'ai') aiTurn();
  }
}

async function resolveTrick() {
  S.busy = true;
  const token = S.matchToken;
  const leaderCard = S.trick[S.leader];
  const followerCard = S.trick[other(S.leader)];
  const { winner } = trickWinner(leaderCard, followerCard, S.trump);
  const trickWinnerWho = winner === 'leader' ? S.leader : other(S.leader);
  await wait(620);
  if (token !== S.matchToken) return;
  S.anim = { winning: S.trick[trickWinnerWho].id };
  render();
  await wait(780);
  if (token !== S.matchToken) return;

  if (trickWinnerWho === 'player') S.playerTricks++; else S.aiTricks++;
  const winCard = S.trick[trickWinnerWho];
  const loseCard = S.trick[other(trickWinnerWho)];
  if (trickWinnerWho === 'player') {
    sounds.trickWin();
    if (winCard.kind === 'suit' && winCard.value <= 7 && S.focus < FOCUS_MAX) {
      S.focus++;
      floater('+1 Focus', 470, 120, 'good');
      logLine('Won it cheap — <b>+1 Focus</b>.');
    }
  } else sounds.trickLose();
  if (loseCard.kind === 'anchor' && trickWinnerWho === 'ai') {
    S.focus = Math.min(FOCUS_MAX, S.focus + 3);
    floater('+3 Focus', 470, 150, 'good');
    logLine('Your <b>Anchor</b> dropped the trick on purpose: <b>+3 Focus</b>.');
  }
  if (S.doubleArmed) {
    S.doubleArmed = false;
    if (trickWinnerWho === 'player') { S.playerScore += 10; floater('+10 doubled', 440, 90); }
    else { S.aiScore += 10; floater('He takes +10', 440, 90, 'bad'); }
    logLine(`Doubled trick: <b>${trickWinnerWho === 'player' ? 'you take' : 'he takes'} +10</b>.`);
  }
  floater(trickWinnerWho === 'player' ? 'Your trick' : 'His trick', 452, 128,
    trickWinnerWho === 'player' ? 'good' : 'bad');
  S.discard.push(S.trick.player, S.trick.ai);
  S.anim = { collect: trickWinnerWho };
  render();
  await wait(560);
  if (token !== S.matchToken) return;
  S.trick = { player: null, ai: null };
  S.anim = {};
  S.busy = false;
  if (S.playerHand.length === 0) { endRound(); return; }
  S.leader = trickWinnerWho;
  S.turn = trickWinnerWho;
  updateHint();
  render();
  if (S.turn === 'ai') aiTurn();
}

function endRound() {
  const mine = scoreRound(S.playerBid, S.playerTricks);
  const his = scoreRound(S.aiBidValue, S.aiTricks);
  S.playerScore += mine.total;
  S.aiScore += his.total;
  if (mine.exact) S.focus = Math.min(FOCUS_MAX, S.focus + 2);
  S.history.push({
    round: S.round, playerBid: S.playerBid, playerTricks: S.playerTricks,
    aiBid: S.aiBidValue, aiTricks: S.aiTricks,
    playerPoints: mine.total, aiPoints: his.total,
    playerScore: S.playerScore, aiScore: S.aiScore,
  });
  S.phase = 'roundEnd';
  S.roundResult = { mine, his };
  sounds.roundEnd();
  logLine(`Round ${S.round}: you <b>${mine.total >= 0 ? '+' : ''}${mine.total}</b>, him <b>${his.total >= 0 ? '+' : ''}${his.total}</b>.`);
  render();
}

function nextRoundOrEnd() {
  const decided = (S.playerScore >= TARGET_SCORE || S.aiScore >= TARGET_SCORE)
    && S.playerScore !== S.aiScore;
  if (decided) {
    S.phase = 'matchEnd';
    S.winner = S.playerScore > S.aiScore ? 'player' : 'ai';
    if (S.winner === 'player') sounds.win(); else sounds.lose();
    render();
    return;
  }
  S.round++;
  startRound();
  render();
}

/* ---------------- player actions ---------------- */

function playerClickCard(card, node) {
  if (S.swapMode && (S.phase === 'bid' || (S.phase === 'play' && S.turn === 'player' && !S.busy))) {
    if (S.focus < FOCUS_COSTS.swap || S.deck.length === 0) return;
    S.focus -= FOCUS_COSTS.swap;
    S.swapMode = false;
    const idx = S.playerHand.findIndex((c) => c.id === card.id);
    S.discard.push(S.playerHand[idx]);
    S.playerHand[idx] = S.deck.shift();
    S.playerHand = sortHand(S.playerHand);
    sounds.focus();
    logLine(`Swapped <b>${cardName(card)}</b> with the deck.`);
    S.hint = 'Swap done. ' + (S.phase === 'bid' ? 'Now call your bid.' : 'Your move.');
    render();
    return;
  }
  if (S.phase !== 'play' || S.turn !== 'player' || S.busy || S.paused || S.trick.player) return;
  if (!isLegal(S.playerHand, card, S.trick.ai, S.trump)) {
    sounds.illegal();
    node.classList.remove('shake');
    void node.offsetWidth;
    node.classList.add('shake');
    S.hint = `You must follow ${suitById(leadSuitOf(S.trick.ai, S.trump)).name} — or play a special.`;
    renderHintOnly();
    return;
  }
  playCard('player', card);
}

function focusUsable(cost) {
  return S.focus >= cost && !S.paused
    && (S.phase === 'bid' || (S.phase === 'play' && S.turn === 'player' && !S.busy));
}
function doPeek() {
  if (!focusUsable(FOCUS_COSTS.peek)) return;
  const hidden = S.aiHand.filter((c) => c.id !== S.peekedId);
  if (!hidden.length) return;
  S.focus -= FOCUS_COSTS.peek;
  const seen = hidden[Math.floor(S.rng() * hidden.length)];
  S.peekedId = seen.id;
  sounds.focus();
  logLine(`Peek: he is holding <b>${cardName(seen)}</b>.`);
  S.hint = `Peeked: he holds ${cardName(seen)}.`;
  render();
}
function doSwapToggle() {
  if (!focusUsable(FOCUS_COSTS.swap)) return;
  S.swapMode = !S.swapMode;
  sounds.select();
  updateHint();
  if (S.phase === 'bid') S.hint = S.swapMode ? 'Swap: click one of your cards to trade it with the deck.' : 'Call exactly how many tricks you will take.';
  render();
}
function doDouble() {
  if (!focusUsable(FOCUS_COSTS.double) || S.doubleArmed) return;
  S.focus -= FOCUS_COSTS.double;
  S.doubleArmed = true;
  sounds.focus();
  logLine('<b>Double</b> armed: the next trick pays its winner +10.');
  S.hint = 'Double armed — win the next trick for +10 (lose it and he takes the +10).';
  render();
}

/* ---------------- rendering ---------------- */

function renderHintOnly() { $('hint-line').textContent = S.hint; }

function render() {
  const trump = suitById(S.trump);
  $('round-chip').textContent = `Round ${S.round} · ${handSize()} cards · first to ${TARGET_SCORE}`;
  $('trump-chip').innerHTML = `${suitIcon(S.trump)} Trump <b>${trump.name}</b>${S.doubleArmed ? ' · <b>DOUBLE armed</b>' : ''}`;
  $('btn-mute').classList.toggle('off', isMuted());

  const mood = S.aiScore > S.playerScore + 14 ? 'winning' : S.playerScore > S.aiScore + 14 ? 'losing' : 'calm';
  $('ai-portrait').innerHTML = cartographerPortrait(mood);
  $('ai-line').textContent = S.phase === 'play' && S.aiBidValue !== null
    ? aiIntentLine(S.aiBidValue, S.aiTricks, Math.max(1, tricksLeft()))
    : 'charts every trick before it is played';
  $('ai-bid').innerHTML = S.phase === 'bid'
    ? 'His bid is charted… call yours first'
    : bidPillHtml('His', S.aiBidValue, S.aiTricks, handSize());
  $('player-bid').innerHTML = bidPillHtml('Your', S.playerBid, S.playerTricks, handSize());
  renderHintOnly();

  // Opponent hand: backs in a fan, one face-up when peeked.
  const aiHandEl = $('ai-hand');
  aiHandEl.innerHTML = '';
  S.aiHand.forEach((card, i) => {
    const peeked = card.id === S.peekedId;
    const node = cardElement(card, { back: !peeked, peeked, trump: S.trump });
    const mid = (S.aiHand.length - 1) / 2;
    node.style.transform = `rotate(${((i - mid) * 4).toFixed(1)}deg) translateY(${Math.abs(i - mid) * 3}px)`;
    node.style.zIndex = peeked ? 8 : i;
    if (S.anim.deal) { node.classList.add('deal-in'); node.style.animationDelay = `${i * 70}ms`; }
    aiHandEl.appendChild(node);
  });

  // Deck and discard piles.
  $('deck-pile').innerHTML = '';
  if (S.deck.length) $('deck-pile').appendChild(cardElement(null, { back: true, mini: true }));
  $('deck-label').textContent = `Deck · ${S.deck.length}`;
  $('discard-pile').innerHTML = '';
  const topDiscard = S.discard[S.discard.length - 1];
  if (topDiscard) $('discard-pile').appendChild(cardElement(topDiscard, { mini: true, trump: S.trump }));
  $('discard-label').textContent = `Discard · ${S.discard.length}`;

  // The trick in the middle.
  for (const who of ['ai', 'player']) {
    const slot = $(`trick-${who}`);
    slot.innerHTML = '';
    const card = S.trick[who];
    if (!card) {
      slot.innerHTML = `<div class="slot-ghost">${who === 'ai' ? 'his card' : 'your card'}</div>`;
    } else {
      const node = cardElement(card, { trick: true, trump: S.trump });
      if (S.anim[`play-${who}`] === card.id) node.classList.add(`play-in-${who}`);
      if (S.anim.winning === card.id) node.classList.add('winning');
      if (S.anim.collect) node.classList.add(`collect-${S.anim.collect}`);
      slot.appendChild(node);
    }
  }
  $('trick-vs').textContent = S.trick.player || S.trick.ai ? 'vs' : '✦';

  // Side panel: race, Focus, log.
  $('score-rows').innerHTML = scoreRowsHtml(S.playerScore, S.aiScore, TARGET_SCORE);
  $('focus-pips').textContent = '●'.repeat(S.focus) + '○'.repeat(Math.max(0, FOCUS_MAX - S.focus));
  $('btn-peek').disabled = !focusUsable(FOCUS_COSTS.peek);
  $('btn-swap').disabled = !focusUsable(FOCUS_COSTS.swap);
  $('btn-swap').classList.toggle('armed', S.swapMode);
  $('btn-double').disabled = !focusUsable(FOCUS_COSTS.double) || S.doubleArmed;
  $('btn-double').classList.toggle('armed', S.doubleArmed);
  $('log').innerHTML = S.log.join('<br>');

  // Player hand.
  const handEl = $('player-hand');
  handEl.innerHTML = '';
  const legal = S.phase === 'play' && S.turn === 'player' && !S.busy && !S.trick.player
    ? legalCards(S.playerHand, S.trick.ai, S.trump) : S.playerHand;
  S.playerHand.forEach((card, i) => {
    const node = cardElement(card, { trump: S.trump });
    const mid = (S.playerHand.length - 1) / 2;
    node.style.transform = `rotate(${((i - mid) * 2.6).toFixed(1)}deg) translateY(${Math.abs(i - mid) * 4}px)`;
    node.style.zIndex = i;
    if (S.anim.deal) { node.classList.add('deal-in'); node.style.animationDelay = `${120 + i * 70}ms`; }
    if (S.swapMode) node.classList.add('swap-target');
    else if (S.phase === 'play' && S.turn === 'player' && !S.busy && !S.trick.player) {
      node.classList.add(legal.some((c) => c.id === card.id) ? 'playable' : 'illegal');
    }
    if (i === S.selected) node.classList.add('selected');
    node.addEventListener('click', () => playerClickCard(card, node));
    handEl.appendChild(node);
  });
  if (S.anim.deal) S.anim = {};

  renderPanels();
  $('sr-status').textContent = S.hint;
}

function renderPanels() {
  const bidPanel = $('bid-panel');
  const roundPanel = $('round-panel');
  const title = $('title-screen');
  const end = $('end-screen');
  const help = $('help-panel');
  const pause = $('pause-screen');
  bidPanel.classList.add('hidden');
  roundPanel.classList.add('hidden');
  title.classList.add('hidden');
  end.classList.add('hidden');
  help.classList.toggle('hidden', !S.helpOpen);
  pause.classList.toggle('hidden', !S.paused);
  if (S.helpOpen) help.innerHTML = helpHtml();
  if (S.paused) pause.innerHTML = pauseHtml();

  if (S.phase === 'title') {
    title.classList.remove('hidden');
    title.innerHTML = titleHtml();
    $('btn-start').addEventListener('click', () => { sounds.bid(); newMatch(); });
    $('btn-title-help').addEventListener('click', () => { S.helpOpen = true; render(); });
  } else if (S.phase === 'tutorial') {
    roundPanel.classList.remove('hidden');
    roundPanel.innerHTML = tutorialHtml();
    $('btn-tut-next').addEventListener('click', () => {
      if (S.tutorialStep < 2) { S.tutorialStep++; render(); }
      else { S.seenTutorial = true; S.phase = 'bid'; render(); }
    });
    $('btn-tut-skip').addEventListener('click', () => {
      S.seenTutorial = true; S.phase = 'bid'; render();
    });
  } else if (S.phase === 'bid') {
    bidPanel.classList.remove('hidden');
    bidPanel.innerHTML = bidHtml();
    bidPanel.querySelectorAll('.bid-btn').forEach((btn) =>
      btn.addEventListener('click', () => placeBid(Number(btn.dataset.bid))));
  } else if (S.phase === 'roundEnd') {
    roundPanel.classList.remove('hidden');
    roundPanel.innerHTML = roundEndHtml();
    $('btn-next-round').addEventListener('click', nextRoundOrEnd);
  } else if (S.phase === 'matchEnd') {
    end.classList.remove('hidden');
    end.innerHTML = endHtml();
    $('btn-again').addEventListener('click', () => { sounds.bid(); newMatch(); });
  }
  const closeHelp = $('btn-close-help');
  if (closeHelp) closeHelp.addEventListener('click', () => { S.helpOpen = false; render(); });
  const resume = $('btn-resume');
  if (resume) resume.addEventListener('click', () => { S.paused = false; render(); });
  const pauseRestart = $('btn-pause-restart');
  if (pauseRestart) pauseRestart.addEventListener('click', () => { S.paused = false; newMatch(); });
}

function titleHtml() {
  const samples = [suitCard('crescent', 14), suitCard('comet', 12), specialCard('eclipse', 'tide'), specialCard('wild')];
  return `
    <h1>Moon<span class="gold">trick</span></h1>
    <div class="tagline">bid, trump, outwit the Cartographer</div>
    <div class="title-cards">${samples.map((c) => cardElement(c, { trump: 'crescent' }).outerHTML).join('')}</div>
    <p class="lede">At the night market, the Cartographer charts every trick before it is played.
      Each round, <b>call exactly how many tricks you will take</b> — an exact bid pays a fat bonus,
      a missed one stings. Follow suit, hoard your trump, spend <b>Focus</b> to peek, swap and double,
      and race him to <b>120</b>. Hands grow every round. So does his cunning.</p>
    <div class="how-strip">
      <div class="how-step"><div class="hs-title">Call your number</div><p>Trump is turned up, then you bid 0 to your whole hand. Exact bid: +25 plus 4 per trick. Miss: −6 per trick off.</p></div>
      <div class="how-step"><div class="hs-title">Win tricks, cheaply</div><p>Highest card of the led suit takes the trick; trump beats everything. Winning with a 7 or lower earns Focus.</p></div>
      <div class="how-step"><div class="hs-title">Bend the chart</div><p>Eclipse rewrites trump mid-trick. Wild Star is trump 16. Mirror copies the lead, one higher. Anchor loses for +3 Focus.</p></div>
    </div>
    <div><button id="btn-start" class="big-btn">Sit at the table</button>
    <button id="btn-title-help" class="ghost-btn">How to play</button></div>
    <div class="controls-line"><b>Click</b> a card to play it · <b>1–9</b> select · <b>Enter</b> play · <b>P</b> pause · <b>M</b> mute · <b>R</b> restart · <b>H</b> help</div>`;
}

function tutorialHtml() {
  const steps = [
    ['First, the bid', `Trump this round is <b>${suitById(S.trump).name}</b> — those cards beat every other suit. Look at your hand below and call exactly how many of the ${handSize()} tricks you will win. Aces, trump and specials are near-certain tricks; low cards are not.`],
    ['Then, the tricks', 'The leader plays a card; the other must <b>follow that suit</b> if they hold it. Highest led-suit card wins, unless a trump or special steals it. The winner leads the next trick. Winning cheaply (a 7 or lower) earns <b>Focus</b>.'],
    ['Spend Focus, bend fate', '<b>Peek</b> (2) reveals one of his cards, <b>Swap</b> (2) trades a card with the deck, <b>Double</b> (3) makes the next trick pay +10. Exact bid pays +25 and 4 per trick; first to <b>120</b> wins the night.'],
  ];
  const [head, body] = steps[S.tutorialStep];
  return `<h2>${head}</h2><p>${body}</p>
    <div><button id="btn-tut-next" class="big-btn">${S.tutorialStep < 2 ? 'Next' : 'Call my bid'}</button>
    <button id="btn-tut-skip" class="ghost-btn">Skip</button></div>`;
}

function bidHtml() {
  const buttons = Array.from({ length: handSize() + 1 }, (_, i) =>
    `<button class="bid-btn" data-bid="${i}" title="Bid ${i} tricks">${i}</button>`).join('');
  return `<h2>How many tricks will you take?</h2>
    <p>Trump is <b>${suitById(S.trump).name}</b> · ${handSize()} tricks this round · ${S.leader === 'player' ? 'you lead' : 'he leads'}.
    Exact bid pays <b>+25 and 4 per trick</b>; every trick you miss by costs 6. Tricks themselves pay 8 each.
    You may <b>Peek</b> or <b>Swap</b> with Focus before you call.</p>
    <div class="bid-buttons">${buttons}</div>`;
}

function roundEndHtml() {
  const { mine, his } = S.roundResult;
  const row = (label, a, b) => `<tr><td>${label}</td><td>${a}</td><td>${b}</td></tr>`;
  const decided = (S.playerScore >= TARGET_SCORE || S.aiScore >= TARGET_SCORE) && S.playerScore !== S.aiScore;
  return `<h2>Round ${S.round} settled</h2>
    <table class="round-table">
      <tr><th></th><th>You</th><th>Cartographer</th></tr>
      ${row('Bid → tricks', `${S.playerBid} → ${S.playerTricks}${mine.exact ? ' exact!' : ''}`, `${S.aiBidValue} → ${S.aiTricks}${his.exact ? ' exact!' : ''}`)}
      ${row('Trick points', mine.trickPoints, his.trickPoints)}
      ${row('Bid points', mine.bidPoints, his.bidPoints)}
      <tr class="total"><td>Score</td><td>${S.playerScore}</td><td>${S.aiScore}</td></tr>
    </table>
    <p>${mine.exact ? 'Your number landed exactly — <b>+2 Focus</b> for the next round.' : 'Your bid missed; the chart punishes a wrong number.'}
    ${decided ? '' : `Next round deals <b>${handSizeForRound(S.round + 1)} cards</b> and he reads his chart more carefully.`}</p>
    <div><button id="btn-next-round" class="big-btn">${decided ? 'See the result' : `Deal round ${S.round + 1}`}</button></div>`;
}

function endHtml() {
  const won = S.winner === 'player';
  const history = S.history.map((h) =>
    `Round ${h.round}: you bid ${h.playerBid}, took ${h.playerTricks} (${h.playerPoints >= 0 ? '+' : ''}${h.playerPoints}) · he bid ${h.aiBid}, took ${h.aiTricks} (${h.aiPoints >= 0 ? '+' : ''}${h.aiPoints})`).join('<br>');
  return `
    <h1>${won ? 'The night is <span class="gold">yours</span>' : 'Out-charted'}</h1>
    <div class="tagline">${won
      ? 'The Cartographer folds his chart. The market lanterns bow to you.'
      : 'The Cartographer inks the last trick into his atlas and smiles.'}</div>
    <div class="end-score">You ${S.playerScore} — ${S.aiScore} The Cartographer</div>
    <div class="title-cards" style="margin:20px 0 0">${(won
      ? [suitCard('tide', 14), specialCard('eclipse', 'bloom'), specialCard('wild')]
      : [specialCard('anchor'), suitCard('comet', 9), specialCard('mirror')])
      .map((c) => cardElement(c, { trump: 'tide' }).outerHTML).join('')}</div>
    <div class="end-history">${history}</div>
    <div><button id="btn-again" class="big-btn">Play another night</button></div>
    <div class="controls-line"><b>R</b> restart · <b>M</b> mute · <b>H</b> how to play</div>`;
}

function helpHtml() {
  const specials = Object.entries(SPECIALS).map(([kind, s]) => `<li><b>${s.name}</b> — ${s.effect}</li>`).join('');
  return `<h1 style="font-size:52px">How to play</h1>
    <div class="help-cols">
      <div class="help-col"><h3>The round</h3>
        <p>Trump is turned up from the deck. Both players are dealt a hand — 5 cards in round 1, one more each round up to 9 — and each secretly bids how many tricks they will take. Your bid is called first; his is then revealed.</p>
        <p>The leader plays a card. The other <b>must follow that suit</b> if they hold it; specials may always be played. Highest card of the led suit wins the trick, trump beats any plain suit, and the winner leads next.</p></div>
      <div class="help-col"><h3>Scoring the race to 120</h3>
        <ul><li>Each trick taken: <b>8 points</b></li>
        <li>Exact bid: <b>+25, plus 4 per trick</b> bid</li>
        <li>Missed bid: <b>−6 per trick</b> you were off</li>
        <li>First to <b>120</b> at a round's end wins the night</li></ul>
        <p style="margin-top:8px">Taking tricks past your bid is as costly as falling short — sometimes the winning move is to duck.</p></div>
      <div class="help-col"><h3>Focus &amp; specials</h3>
        <p>Win a trick with a 7 or lower, land an exact bid, or drop an Anchor to earn Focus. Spend it on <b>Peek</b> (2), <b>Swap</b> (2) and <b>Double</b> (3, next trick pays its winner +10).</p>
        <ul>${specials}</ul></div>
    </div>
    <div><button id="btn-close-help" class="big-btn">Back to the table</button></div>
    <div class="controls-line"><b>Click</b> play a card · <b>1–9</b> select · <b>Enter</b> play selected · <b>P</b> pause · <b>M</b> mute · <b>R</b> restart</div>`;
}

function pauseHtml() {
  return `<h1 style="font-size:64px">Paused</h1>
    <div class="tagline">the lanterns hold their breath</div>
    <div><button id="btn-resume" class="big-btn">Resume</button>
    <button id="btn-pause-restart" class="ghost-btn">Restart match</button></div>
    <div class="controls-line"><b>P</b> resume · <b>R</b> restart · <b>M</b> mute</div>`;
}

/* ---------------- input & staging ---------------- */

function fitStage() {
  const scale = Math.min(innerWidth / 1280, innerHeight / 720);
  $('stage').style.transform = `translate(-50%,-50%) scale(${scale})`;
}
addEventListener('resize', fitStage);

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { setMuted(!isMuted()); render(); return; }
  if (key === 'h') { S.helpOpen = !S.helpOpen; render(); return; }
  if (key === 'p' || key === 'escape') {
    if (S.helpOpen) { S.helpOpen = false; render(); return; }
    if (S.phase !== 'title') { S.paused = !S.paused; render(); }
    return;
  }
  if (S.paused || S.helpOpen) return;
  if (key === 'r' && S.phase !== 'title') { newMatch(); return; }
  if (S.phase === 'title' && (key === 'enter' || key === ' ')) { sounds.bid(); newMatch(); return; }
  if (S.phase === 'bid' && /^[0-9]$/.test(key) && Number(key) <= handSize()) { placeBid(Number(key)); return; }
  if (S.phase === 'play' && S.turn === 'player' && !S.busy) {
    if (/^[1-9]$/.test(key)) {
      const idx = Number(key) - 1;
      if (idx < S.playerHand.length) { S.selected = idx; sounds.select(); render(); }
    } else if (key === 'enter' && S.selected >= 0 && S.playerHand[S.selected]) {
      const card = S.playerHand[S.selected];
      if (isLegal(S.playerHand, card, S.trick.ai, S.trump)) playCard('player', card);
      else { sounds.illegal(); S.hint = 'That card cannot follow suit — pick a legal one.'; renderHintOnly(); }
    }
  }
});

$('btn-help').addEventListener('click', () => { S.helpOpen = true; render(); });
$('btn-pause').addEventListener('click', () => { if (S.phase !== 'title') { S.paused = !S.paused; render(); } });
$('btn-mute').addEventListener('click', () => { setMuted(!isMuted()); render(); });
$('btn-restart').addEventListener('click', () => { if (S.phase !== 'title') newMatch(); });
$('btn-peek').addEventListener('click', doPeek);
$('btn-swap').addEventListener('click', doSwapToggle);
$('btn-double').addEventListener('click', doDouble);

// Deterministic staging for screenshots: ?shot=title|table|win|loss&seed=n
// renders real game states (an Eclipse trick mid-flight, finished races).
function stageShot(shot) {
  S.seenTutorial = true;
  if (shot === 'title') { S.phase = 'title'; render(); return; }
  if (shot === 'table') {
    S.round = 4;
    S.playerScore = 64; S.aiScore = 58; S.focus = 5;
    S.trump = 'tide';
    S.playerHand = sortHand([suitCard('crescent', 14), suitCard('tide', 12), suitCard('comet', 9), specialCard('wild'), suitCard('bloom', 6)]);
    S.aiHand = [suitCard('tide', 13), suitCard('bloom', 11), suitCard('crescent', 8), suitCard('comet', 5), specialCard('mirror')];
    S.peekedId = S.aiHand[0].id;
    S.deck = buildDeck(makeRng(seed + 7), 4).slice(0, 23);
    S.discard = [suitCard('bloom', 8), suitCard('comet', 4), suitCard('crescent', 10), suitCard('tide', 3)];
    S.playerBid = 4; S.aiBidValue = 3; S.playerTricks = 2; S.aiTricks = 1;
    S.leader = 'ai'; S.turn = 'player'; S.phase = 'play'; S.busy = false;
    S.trick = { ai: suitCard('comet', 14), player: specialCard('eclipse', 'tide') };
    S.anim = { winning: S.trick.player.id };
    S.hint = 'Eclipse rewrote trump — Tide now beats his Ace of Comet.';
    S.log = ['You play <b>Eclipse</b>: trump becomes <b>Tide</b>.', 'He led <b>A of Comet</b>.', 'Peek: he is holding <b>K of Tide</b>.'];
    render();
    showBanner('ECLIPSE — trump is now Tide', 60000);
    return;
  }
  // win / loss end screens with a finished race behind them
  const won = shot === 'win';
  S.phase = 'matchEnd';
  S.winner = won ? 'player' : 'ai';
  S.round = 3;
  S.playerScore = won ? 148 : 83;
  S.aiScore = won ? 83 : 148;
  S.playerHand = []; S.aiHand = [];
  S.playerBid = 4; S.aiBidValue = 5; S.playerTricks = 4; S.aiTricks = 3;
  S.history = won ? [
    { round: 1, playerBid: 2, playerTricks: 2, aiBid: 3, aiTricks: 3, playerPoints: 49, aiPoints: 61, playerScore: 49, aiScore: 61 },
    { round: 2, playerBid: 3, playerTricks: 4, aiBid: 3, aiTricks: 2, playerPoints: 26, aiPoints: 10, playerScore: 75, aiScore: 71 },
    { round: 3, playerBid: 4, playerTricks: 4, aiBid: 5, aiTricks: 3, playerPoints: 73, aiPoints: 12, playerScore: 148, aiScore: 83 },
  ] : [
    { round: 1, playerBid: 3, playerTricks: 3, aiBid: 2, aiTricks: 2, playerPoints: 61, aiPoints: 49, playerScore: 61, aiScore: 49 },
    { round: 2, playerBid: 3, playerTricks: 2, aiBid: 3, aiTricks: 4, playerPoints: 10, aiPoints: 26, playerScore: 71, aiScore: 75 },
    { round: 3, playerBid: 5, playerTricks: 3, aiBid: 4, aiTricks: 4, playerPoints: 12, aiPoints: 73, playerScore: 83, aiScore: 148 },
  ];
  render();
}

paintSky($('sky'), makeRng(seed + 99));
fitStage();
const shot = params.get('shot');
if (shot) stageShot(shot);
else {
  // A dealt table waits behind the title so the first frame is the market.
  S.round = 1;
  S.deck = buildDeck(S.rng, 1);
  S.playerHand = sortHand(S.deck.splice(0, 5));
  S.aiHand = S.deck.splice(0, 5);
  S.trump = 'crescent';
  S.discard = [suitCard('crescent', 9)];
  S.phase = 'title';
  render();
}

// Small handle for automated playtests; not used by the game itself.
window.__moontrick = {
  state: () => ({
    phase: S.phase, round: S.round, trump: S.trump, turn: S.turn, busy: S.busy,
    playerBid: S.playerBid, aiBid: S.aiBidValue,
    playerTricks: S.playerTricks, aiTricks: S.aiTricks,
    playerScore: S.playerScore, aiScore: S.aiScore, focus: S.focus,
    playerHand: S.playerHand.map(cardName), aiHandCount: S.aiHand.length,
    trick: { player: S.trick.player && cardName(S.trick.player), ai: S.trick.ai && cardName(S.trick.ai) },
    winner: S.winner, paused: S.paused, muted: isMuted(),
  }),
  legalIndexes: () => legalCards(S.playerHand, S.trick.ai, S.trump)
    .map((c) => S.playerHand.findIndex((h) => h.id === c.id)),
};
