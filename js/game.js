/* Nova Streak — game engine.
 * Pure rules + async turn flow. All presentation goes through `ui` (see ui.js);
 * every UI call is awaited so animations and player choices pace the game. */
(function () {
  'use strict';
  const NS = (globalThis.NS = globalThis.NS || {});

  const ABORT = { aborted: true };
  NS.ABORT = ABORT;

  NS.BONUS_POINTS = 15;
  NS.STREAK_LENGTH = 7;

  NS.CARD_INFO = {
    stasis: {
      name: 'Stasis',
      short: 'Stasis',
      desc: 'Pick any active player (you included). They bank their points now and are out of the round.',
    },
    meteor: {
      name: 'Meteor Shower',
      short: 'Meteor',
      desc: 'Pick any active player (you included). They must flip 3 cards in a row.',
    },
    shield: {
      name: 'Shield',
      short: 'Shield',
      desc: 'Keep it. It absorbs one duplicate number instead of busting.',
    },
  };

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  NS.shuffle = shuffle;

  /** 79 number cards (one 0, then n copies of n for 1–12), 6 modifiers, 9 actions = 94 cards. */
  NS.buildDeck = function () {
    const cards = [];
    let id = 0;
    const add = (type, value) => cards.push({ id: id++, type, value });
    add('num', 0);
    for (let n = 1; n <= 12; n++) for (let k = 0; k < n; k++) add('num', n);
    [2, 4, 6, 8, 10].forEach((v) => add('plus', v));
    add('mult', 2);
    for (let k = 0; k < 3; k++) {
      add('action', 'stasis');
      add('action', 'meteor');
      add('action', 'shield');
    }
    return cards;
  };

  NS.scoreBreakdown = function (p) {
    const numSum = p.nums.reduce((s, c) => s + c.value, 0);
    const hasMult = p.mods.some((c) => c.type === 'mult');
    const plus = p.mods.filter((c) => c.type === 'plus').reduce((s, c) => s + c.value, 0);
    const bonus = p.nums.length >= NS.STREAK_LENGTH ? NS.BONUS_POINTS : 0;
    const bust = p.status === 'bust';
    const total = bust ? 0 : numSum * (hasMult ? 2 : 1) + plus + bonus;
    return { numSum, hasMult, plus, bonus, bust, total };
  };

  class Game {
    constructor(cfg, ui) {
      this.ui = ui;
      this.target = cfg.target;
      this.players = cfg.players.map((pc, i) => ({
        id: i,
        name: pc.name,
        isBot: pc.isBot,
        color: pc.color,
        // Bots get a slight personality: >1 likes risk, <1 plays safe.
        personality: 0.8 + Math.random() * 0.4,
        total: 0,
        nums: [],
        mods: [],
        shield: null,
        pending: [],
        bustCard: null,
        bonus: false,
        status: 'active',
      }));
      this.deck = shuffle(NS.buildDeck());
      this.discard = [];
      this.dealer = Math.floor(Math.random() * this.players.length);
      this.round = 0;
      this.roundOver = false;
      this.current = null;
      this.aborted = false;
      this.over = false;
    }

    /** Every UI interaction goes through here so a quit can unwind the async flow. */
    async io(name, ...args) {
      if (this.aborted) throw ABORT;
      const fn = this.ui[name];
      const r = fn ? await fn.call(this.ui, this, ...args) : undefined;
      if (this.aborted) throw ABORT;
      return r;
    }

    abort() {
      this.aborted = true;
    }

    activePlayers() {
      return this.players.filter((p) => p.status === 'active');
    }

    /** Seat order starting to the dealer's left. */
    turnOrder() {
      const n = this.players.length;
      const out = [];
      for (let i = 1; i <= n; i++) out.push(this.players[(this.dealer + i) % n]);
      return out;
    }

    tableCards(p) {
      return [...p.nums, ...p.mods, ...(p.shield ? [p.shield] : []), ...p.pending, ...(p.bustCard ? [p.bustCard] : [])];
    }

    async run() {
      try {
        await this.io('start');
        for (;;) {
          await this.playRound();
          const max = Math.max(...this.players.map((p) => p.total));
          if (max >= this.target) {
            const leaders = this.players.filter((p) => p.total === max);
            if (leaders.length === 1) {
              this.over = true;
              await this.io('gameOver', leaders[0]);
              return;
            }
            await this.io('log', `Tie at ${max}! Another round decides it.`, 'gold');
          }
          this.dealer = (this.dealer + 1) % this.players.length;
        }
      } catch (e) {
        if (e !== ABORT) throw e;
      }
    }

    async playRound() {
      // Clear the table from the previous round.
      if (this.players.some((p) => this.tableCards(p).length)) {
        await this.io('sweep');
        for (const p of this.players) this.discard.push(...this.tableCards(p));
      }
      this.round++;
      this.roundOver = false;
      for (const p of this.players) {
        Object.assign(p, { nums: [], mods: [], shield: null, pending: [], bustCard: null, bonus: false, status: 'active' });
      }
      await this.io('roundStart');

      const order = this.turnOrder();

      // Opening deal: one card each, actions resolve immediately.
      for (const p of order) {
        if (this.roundOver) break;
        if (p.status !== 'active') continue;
        this.current = p;
        await this.io('setTurn', p, true);
        await this.dealTo(p);
      }

      // Turns.
      while (!this.roundOver && this.activePlayers().length) {
        for (const p of order) {
          if (this.roundOver) break;
          if (p.status !== 'active') continue;
          this.current = p;
          await this.io('setTurn', p, false);
          const choice = p.isBot
            ? await this.io('botThink', p, NS.AI.decide(this, p))
            : await this.io('askHitStay', p);
          if (choice === 'stay') await this.bank(p, 'stayed');
          else await this.dealTo(p);
        }
      }
      this.current = null;

      const results = this.players.map((p) => {
        const sb = NS.scoreBreakdown(p);
        const before = p.total;
        p.total += sb.total;
        return Object.assign({ player: p, before, after: p.total }, sb);
      });
      await this.io('roundEnd', results);
    }

    async drawCard() {
      if (!this.deck.length) {
        if (!this.discard.length) return null;
        this.deck = shuffle(this.discard);
        this.discard = [];
        await this.io('reshuffle');
      }
      return this.deck.pop();
    }

    async bank(p, status) {
      p.status = status;
      await this.io('bank', p, status);
    }

    async chooseTarget(p, card, candidates) {
      if (p.isBot) {
        const t = NS.AI.chooseTarget(this, p, card, candidates);
        await this.io('botTarget', p, t, card);
        return t;
      }
      return this.io('askTarget', p, card, candidates);
    }

    /**
     * Flip one card to player p and resolve it.
     * @param deferred when set (during a Meteor Shower), Stasis/Meteor cards are collected
     *                 here and resolved after the three flips instead of immediately.
     */
    async dealTo(p, deferred) {
      const card = await this.drawCard();
      if (!card) {
        await this.io('log', 'The deck is completely empty — forced to stay.', 'muted');
        await this.bank(p, 'stayed');
        return;
      }
      await this.io('dealCard', p, card);

      if (card.type === 'num') {
        if (p.nums.some((c) => c.value === card.value)) {
          if (p.shield) {
            const sh = p.shield;
            p.shield = null;
            this.discard.push(card, sh);
            await this.io('shieldSave', p, card, sh);
          } else {
            p.status = 'bust';
            p.bustCard = card;
            await this.io('bust', p, card);
          }
        } else {
          p.nums.push(card);
          await this.io('update', p);
          if (p.nums.length >= NS.STREAK_LENGTH) {
            p.bonus = true;
            p.status = 'stayed';
            this.roundOver = true;
            await this.io('bonus', p);
          }
        }
        return;
      }

      if (card.type === 'plus' || card.type === 'mult') {
        p.mods.push(card);
        await this.io('update', p);
        return;
      }

      // Action cards.
      if (card.value === 'shield') {
        if (!p.shield) {
          p.shield = card;
          await this.io('update', p);
          await this.io('pickShield', p);
          return;
        }
        const cands = this.activePlayers().filter((q) => q !== p && !q.shield);
        p.pending.push(card);
        await this.io('update', p);
        if (cands.length) {
          const t = await this.chooseTarget(p, card, cands);
          p.pending = p.pending.filter((c) => c !== card);
          await this.io('giveCard', p, t, card);
          t.shield = card;
          await this.io('update', p);
          await this.io('update', t);
        } else {
          p.pending = p.pending.filter((c) => c !== card);
          this.discard.push(card);
          await this.io('discardCard', p, card, 'Nobody can take the extra Shield — discarded.');
          await this.io('update', p);
        }
        return;
      }

      // Stasis / Meteor Shower
      p.pending.push(card);
      await this.io('update', p);
      if (deferred) {
        deferred.push(card);
        return;
      }
      await this.playAction(p, card);
    }

    async playAction(p, card) {
      const cands = this.activePlayers();
      const t = cands.length === 1 ? cands[0] : await this.chooseTarget(p, card, cands);
      p.pending = p.pending.filter((c) => c !== card);
      this.discard.push(card);
      await this.io('playAction', p, t, card);
      await this.io('update', p);
      if (card.value === 'stasis') await this.bank(t, 'frozen');
      else await this.meteorShower(t);
    }

    async meteorShower(t) {
      const deferred = [];
      for (let i = 1; i <= 3; i++) {
        if (this.roundOver || t.status !== 'active') break;
        await this.io('meteorCount', t, i);
        await this.dealTo(t, deferred);
      }
      await this.io('meteorCount', t, 0);
      for (const c of deferred) {
        if (!this.roundOver && t.status === 'active') {
          await this.playAction(t, c);
        } else {
          t.pending = t.pending.filter((x) => x !== c);
          this.discard.push(c);
          await this.io('discardCard', t, c, `${NS.CARD_INFO[c.value].name} fizzles out.`);
          await this.io('update', t);
        }
      }
    }
  }

  NS.Game = Game;
})();
