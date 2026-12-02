/* Nova Streak — computer players.
 * Bots only use information a careful human could track: the remaining deck
 * is exactly "all cards minus the discard pile minus what's on the table". */
(function () {
  'use strict';
  const NS = (globalThis.NS = globalThis.NS || {});

  const pool = (g) => (g.deck.length ? g.deck : g.discard);

  function bustOdds(g, p) {
    const cards = pool(g);
    if (!cards.length) return 0;
    const have = new Set(p.nums.map((c) => c.value));
    let bad = 0;
    for (const c of cards) if (c.type === 'num' && have.has(c.value)) bad++;
    return bad / cards.length;
  }

  /** Expected change in round score from one more flip (one-step lookahead). */
  function hitEV(g, p) {
    const cards = pool(g);
    if (!cards.length) return -Infinity;
    const sb = NS.scoreBreakdown(p);
    const cur = sb.total;
    const have = new Set(p.nums.map((c) => c.value));
    let ev = 0;
    for (const c of cards) {
      if (c.type === 'num') {
        if (have.has(c.value)) ev += p.shield ? -1.5 : -cur;
        else {
          let gain = c.value * (sb.hasMult ? 2 : 1);
          if (have.size === NS.STREAK_LENGTH - 1) gain += NS.BONUS_POINTS;
          ev += gain;
        }
      } else if (c.type === 'plus') ev += c.value;
      else if (c.type === 'mult') ev += sb.hasMult ? 0 : sb.numSum;
      else if (c.value === 'shield') ev += p.shield ? 0 : 4;
      else ev -= 1; // other actions are roughly neutral, slightly disruptive
    }
    return ev / cards.length;
  }

  function decide(g, p) {
    if (!p.nums.length && !p.mods.length) return 'hit';
    const cur = NS.scoreBreakdown(p).total;
    let bias = (p.personality - 1) * 8 + 0.8; // small option-value bonus: future flips have upside too

    const others = g.players.filter((q) => q !== p);
    const bestOther = Math.max(...others.map((q) => q.total + (q.status === 'bust' ? 0 : NS.scoreBreakdown(q).total)));

    // Already enough to win this round with a clear lead? Lock it in.
    if (p.total + cur >= g.target && p.total + cur > bestOther) bias -= 6;
    // Someone is about to win and we can't catch them by playing safe: push harder.
    if (bestOther >= g.target * 0.85 && p.total + cur < bestOther) bias += 5;

    return hitEV(g, p) + bias > 0 ? 'hit' : 'stay';
  }

  function maxBy(arr, fn) {
    let best = arr[0];
    let bv = -Infinity;
    for (const x of arr) {
      const v = fn(x);
      if (v > bv) {
        bv = v;
        best = x;
      }
    }
    return best;
  }

  function chooseTarget(g, p, card, cands) {
    const score = (q) => NS.scoreBreakdown(q).total;

    if (card.value === 'shield') {
      // Give the spare shield to whoever is least threatening.
      return maxBy(cands, (q) => -q.total - score(q));
    }

    const others = cands.filter((q) => q !== p);
    if (!others.length) return p;

    if (card.value === 'stasis') {
      // Freeze ourselves if we're sitting on a decent hand that is getting risky.
      if (cands.includes(p) && !p.shield && bustOdds(g, p) > 0.28 && score(p) >= 18) return p;
      // Otherwise freeze the most dangerous rival while their round is still small.
      return maxBy(others, (q) => q.total * 0.6 + 30 - score(q) * 1.3);
    }

    // Meteor Shower: shove three cards onto the rival with the most to lose.
    return maxBy(others, (q) => bustOdds(g, q) * (score(q) + 10) + q.total * 0.05 - (q.shield ? 8 : 0));
  }

  NS.AI = { decide, chooseTarget, bustOdds, hitEV };
})();
