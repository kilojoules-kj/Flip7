/* Nova Streak — rendering, animation and player input.
 * Every method that the engine calls receives the Game as its first argument. */
(function () {
  'use strict';
  const NS = (window.NS = window.NS || {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const NUM_COLORS = [
    '#64748b', '#8b5cf6', '#6366f1', '#3b82f6', '#0ea5e9', '#14b8a6', '#10b981',
    '#65a30d', '#ca8a04', '#ea7a0c', '#ea580c', '#dc2626', '#db2777',
  ];

  const ICONS = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.6 7.1.7-5.4 4.8 1.6 7L12 17.4 5.8 21.1l1.6-7L2 9.3l7.1-.7z"/></svg>',
    stasis:
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2v20M4.2 6.5l15.6 9M4.2 17.5l15.6-9"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3 9.8l3.4.9-.9 3.4M21 14.2l-3.4-.9.9-3.4M3 14.2l3.4-.9-.9-3.4M21 9.8l-3.4.9.9 3.4"/></svg>',
    meteor:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l9 6.5-1.5 1M5 2.5l9.5 5.5-1 1.2M2.5 6l7 6.8-1.4.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="15.5" cy="15.5" r="6"/><circle cx="13.6" cy="14" r="1.3" fill="#00000040"/><circle cx="17.5" cy="17" r="1.8" fill="#00000040"/></svg>',
    shield:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3.2v6.2c0 5-3.4 9.1-8 10.6-4.6-1.5-8-5.6-8-10.6V5.2z"/><path d="M12 7.2l1.5 3.2 3.5.4-2.6 2.3.8 3.4-3.2-1.9-3.2 1.9.8-3.4L7 10.8l3.5-.4z" fill="#ffffffcc"/></svg>',
    soundOn:
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></svg>',
    soundOff:
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
    trophy:
      '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 8h28v14c0 9-6 16-14 16s-14-7-14-16z" fill="#ffd166"/><path d="M18 12H8c0 9 4 14 11 15M46 12h10c0 9-4 14-11 15" fill="none" stroke="#ffd166" stroke-width="4"/><rect x="28" y="37" width="8" height="10" fill="#e9b949"/><rect x="18" y="47" width="28" height="7" rx="2" fill="#ffd166"/><path d="M32 14l2.4 5 5.4.5-4.1 3.6 1.2 5.3L32 25.6l-4.9 2.8 1.2-5.3-4.1-3.6 5.4-.5z" fill="#fff8"/></svg>',
  };
  NS.ICONS = ICONS;

  function cardHTML(c, extra = '') {
    const cls = extra ? ' ' + extra : '';
    if (c.type === 'num') {
      return `<div class="card face num${cls}" data-cid="${c.id}" style="--c:${NUM_COLORS[c.value]}" title="${c.value}"><span class="corner tl">${c.value}</span><span class="big">${c.value}</span><span class="corner br">${c.value}</span></div>`;
    }
    if (c.type === 'plus') {
      return `<div class="card face mod${cls}" data-cid="${c.id}" title="+${c.value} points"><span class="big">+${c.value}</span><span class="cap">points</span></div>`;
    }
    if (c.type === 'mult') {
      return `<div class="card face mod mult${cls}" data-cid="${c.id}" title="Doubles your number cards"><span class="big">×2</span><span class="cap">double</span></div>`;
    }
    const info = NS.CARD_INFO[c.value];
    return `<div class="card face action act-${c.value}${cls}" data-cid="${c.id}" title="${info.name}: ${info.desc}"><span class="icon">${ICONS[c.value]}</span><span class="cap">${info.short}</span></div>`;
  }
  function backHTML() {
    return `<div class="card back"><span class="emblem">${ICONS.star}</span></div>`;
  }
  NS.cardHTML = cardHTML;

  const UI = {
    speed: 1,
    showOdds: true,
    g: null,
    mode: null, // 'hitstay' | 'target' | null
    resolver: null,
    modalResolver: null,

    init() {
      this.layer = $('#fly-layer');
      $('#btn-hit').addEventListener('click', () => this.answerHitStay('hit'));
      $('#btn-stay').addEventListener('click', () => this.answerHitStay('stay'));
      $('#players').addEventListener('click', (e) => {
        const panel = e.target.closest('.player-panel.targetable');
        if (panel && this.mode === 'target' && this.g) {
          NS.Sound.click();
          this.answer(this.g.players[+panel.dataset.pid]);
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.target.closest('input, textarea')) return;
        if (!$('#rules').hidden) {
          if (e.key === 'Escape') this.closeRules();
          return;
        }
        if (!$('#modal').hidden) {
          if (e.key === 'Enter' || e.key === ' ') {
            const b = $('#modal-box .btn.primary');
            if (b) {
              e.preventDefault();
              b.click();
            }
          }
          return;
        }
        if (this.mode === 'hitstay') {
          const k = e.key.toLowerCase();
          if (k === 'h' || k === ' ') {
            e.preventDefault();
            this.answerHitStay('hit');
          } else if (k === 's') {
            e.preventDefault();
            this.answerHitStay('stay');
          }
        } else if (this.mode === 'target' && /^[1-5]$/.test(e.key)) {
          const panel = $(`.player-panel.targetable[data-pid="${+e.key - 1}"]`);
          if (panel) panel.click();
        }
      });
      $('#modal').addEventListener('click', (e) => {
        const b = e.target.closest('[data-net]');
        if (!b) return;
        NS.Sound.click();
        const a = b.dataset.net;
        if (a === 'leave') NS.Net.leave();
        else NS.Net.host(a);
      });
      $('#rules').addEventListener('click', (e) => {
        if (e.target.id === 'rules' || e.target.closest('[data-close-rules]')) this.closeRules();
      });
    },

    // ---------- helpers ----------
    wait(ms) {
      return new Promise((r) => setTimeout(r, ms * this.speed));
    },
    answer(v) {
      if (this.resolver) {
        const r = this.resolver;
        this.resolver = null;
        this.mode = null;
        r(v);
      }
    },
    answerHitStay(v) {
      if (this.mode !== 'hitstay') return;
      NS.Sound.click();
      this.setControls(false);
      this.answer(v);
    },
    panel(p) {
      return $(`.player-panel[data-pid="${p.id}"]`);
    },
    zone(p, which) {
      return $(`.pp-zone.${which}`, this.panel(p));
    },
    cardEl(p, card) {
      return $(`[data-cid="${card.id}"]`, this.panel(p));
    },
    setBanner(main, sub) {
      if (main !== undefined) $('#banner').innerHTML = main || '&nbsp;';
      if (sub !== undefined) $('#subbanner').innerHTML = sub || '&nbsp;';
    },
    setControls(on) {
      $('#btn-hit').disabled = !on;
      $('#btn-stay').disabled = !on;
      $('.controls').classList.toggle('live', on);
    },
    who(p) {
      return `<span class="who" style="--pc:${p.color}">${esc(p.name)}</span>`;
    },
    log(g, html, kind = '') {
      const ol = $('#log');
      const li = document.createElement('li');
      if (kind) li.className = kind;
      li.innerHTML = html;
      ol.prepend(li);
      while (ol.children.length > 40) ol.lastChild.remove();
    },
    floatText(el, text, kind = '') {
      const r = el.getBoundingClientRect();
      const f = document.createElement('div');
      f.className = 'float-text ' + kind;
      f.textContent = text;
      f.style.left = r.left + r.width / 2 + 'px';
      f.style.top = r.top + r.height * 0.35 + 'px';
      this.layer.appendChild(f);
      f.animate(
        [
          { transform: 'translate(-50%, 0) scale(.6)', opacity: 0 },
          { transform: 'translate(-50%, -18px) scale(1.08)', opacity: 1, offset: 0.2 },
          { transform: 'translate(-50%, -30px) scale(1)', opacity: 1, offset: 0.75 },
          { transform: 'translate(-50%, -60px) scale(.95)', opacity: 0 },
        ],
        { duration: Math.max(900, 1500 * this.speed), easing: 'ease-out' }
      ).finished.then(() => f.remove(), () => f.remove());
    },

    /** Fly a card from a rect to a target element/rect. Optionally flips it face up mid-flight. */
    fly(card, fromRect, toEl, o = {}) {
      const { flip = false, duration = 520, arc = 50, toRect = null, onLand = null, keep = false } = o;
      const to = toRect || toEl.getBoundingClientRect();
      const f = document.createElement('div');
      f.className = 'flyer';
      f.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px;--cw:${to.width}px`;
      f.innerHTML = `<div class="flip-inner"><div class="flip-face flip-front">${card ? cardHTML(card) : backHTML()}</div><div class="flip-face flip-back">${backHTML()}</div></div>`;
      this.layer.appendChild(f);
      const s = fromRect.width / to.width;
      const dx = fromRect.left - to.left;
      const dy = fromRect.top - to.top;
      const d = Math.max(60, duration * this.speed);
      const anim = f.animate(
        [
          { transform: `translate(${dx}px,${dy}px) scale(${s})` },
          { transform: `translate(${dx * 0.45}px,${dy * 0.45 - arc}px) scale(${((s + 1) / 2) * 1.12}) rotate(-4deg)`, offset: 0.55 },
          { transform: 'translate(0,0) scale(1)' },
        ],
        { duration: d, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' }
      );
      const inner = f.firstChild;
      if (flip) {
        inner.animate(
          [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.2 }, { transform: 'rotateY(0deg)' }],
          { duration: d, easing: 'ease-in-out', fill: 'forwards' }
        );
      }
      return anim.finished.then(
        () => {
          if (onLand) onLand();
          if (keep) return f;
          f.remove();
          return null;
        },
        () => {
          f.remove();
          return null;
        }
      );
    },

    deckRect() {
      const c = $('#deck .card') || $('#deck');
      return c.getBoundingClientRect();
    },

    async toDiscard(card, fromElOrRect, delay = 0, duration = 420) {
      if (delay) await this.wait(delay);
      let rect;
      if (fromElOrRect instanceof Element) {
        rect = fromElOrRect.getBoundingClientRect();
        fromElOrRect.style.visibility = 'hidden';
      } else rect = fromElOrRect;
      await this.fly(card, rect, $('#discard'), { duration, arc: 30, onLand: () => this.setDiscardTop(card) });
    },

    setDiscardTop(card) {
      $('#discard').innerHTML = card ? cardHTML(card) : '<div class="pile-empty">empty</div>';
    },

    renderPiles(g) {
      const deck = $('#deck');
      const n = g.deck.length;
      deck.innerHTML = n ? backHTML() : '<div class="pile-empty">empty</div>';
      deck.style.setProperty('--depth', Math.min(6, Math.ceil(n / 12)));
      $('#deck-count').textContent = n;
      $('#discard-count').textContent = g.discard.length;
      this.setDiscardTop(g.discard[g.discard.length - 1]);
    },

    buildPanels(g) {
      $('#players').innerHTML = g.players
        .map(
          (p) => `
        <article class="player-panel" data-pid="${p.id}" style="--pc:${p.color}">
          <div class="pp-head">
            <div class="avatar">${esc(p.name.slice(0, 1).toUpperCase())}</div>
            <div class="pp-name">
              <span class="nm">${esc(p.name)}</span>
              <span class="tags">${p.isBot ? '<span class="tag bot">BOT</span>' : ''}${NS.Net.active && p.id === NS.Net.mySeat ? '<span class="tag you">YOU</span>' : ''}<span class="tag away">AWAY</span><span class="tag dealer" title="Dealer">DEALER</span></span>
            </div>
            <div class="pp-total"><b>0</b><small>/${g.target}</small></div>
          </div>
          <div class="pp-progress"><i></i></div>
          <div class="pp-zone nums"></div>
          <div class="pp-zone extras"></div>
          <div class="pp-foot">
            <span class="pips">${'<i class="pip"></i>'.repeat(NS.STREAK_LENGTH)}</span>
            <span class="pp-status"></span>
            <span class="pp-round"></span>
          </div>
          <div class="pp-stamp"></div>
          <div class="pp-target-hint">Click to target <kbd>${p.id + 1}</kbd></div>
        </article>`
        )
        .join('');
      $('#players').dataset.count = g.players.length;
      g.players.forEach((p) => this.renderPanel(g, p));
    },

    renderPanel(g, p) {
      if (g !== this.g) return;
      const el = this.panel(p);
      if (!el) return;
      const sb = NS.scoreBreakdown(p);
      const dupVal = p.bustCard ? p.bustCard.value : null;
      $('.nums', el).innerHTML =
        p.nums.map((c) => cardHTML(c, c.value === dupVal ? 'dup' : '')).join('') + (p.bustCard ? cardHTML(p.bustCard, 'dup') : '');
      const extras = [...p.mods, ...(p.shield ? [p.shield] : []), ...p.pending];
      $('.extras', el).innerHTML = extras.map((c) => cardHTML(c, p.pending.includes(c) ? 'pending' : '')).join('');
      $('.pp-total b', el).textContent = p.total;
      $('.pp-progress i', el).style.width = Math.min(100, (p.total / g.target) * 100) + '%';
      $$('.pip', el).forEach((pip, i) => pip.classList.toggle('lit', i < p.nums.length));

      const statusText = { active: 'In play', stayed: 'Banked', frozen: 'Stasis', bust: 'Bust' }[p.status];
      $('.pp-status', el).textContent = p.bonus ? 'Seven-star streak!' : statusText;
      $('.pp-round', el).innerHTML = p.status === 'bust' ? 'Round <b>0</b>' : `Round <b>${sb.total}</b>`;

      el.classList.toggle('is-bust', p.status === 'bust');
      el.classList.toggle('is-stayed', p.status === 'stayed');
      el.classList.toggle('is-frozen', p.status === 'frozen');
      el.classList.toggle('is-bonus', !!p.bonus);
      el.classList.toggle('is-dealer', g.dealer === p.id);

      const want = p.bonus ? 'bonus' : p.status === 'bust' ? 'bust' : p.status === 'frozen' ? 'frozen' : p.status === 'stayed' ? 'stayed' : '';
      if (el.dataset.stamp !== want) {
        el.dataset.stamp = want;
        const stamp = $('.pp-stamp', el);
        stamp.className = 'pp-stamp ' + want + (want ? ' show' : '');
        stamp.textContent = { bonus: '★ Streak +15', bust: 'Bust', frozen: 'Stasis', stayed: 'Banked', '': '' }[want];
      }
    },

    clearTurn() {
      $$('.player-panel.turn').forEach((e) => e.classList.remove('turn'));
    },

    // =====================================================================
    //  Engine hooks
    // =====================================================================
    start(g, opts = {}) {
      this.closeModal(null);
      this.g = g;
      this.mode = null;
      this.resolver = null;
      $('#log').innerHTML = '';
      this.layer.innerHTML = '';
      $('#hud-target').textContent = `Goal ${g.target}`;
      this.buildPanels(g);
      this.renderPiles(g);
      this.setControls(false);
      NS.Main.showScreen('game');
      $('#hud-round').textContent = `Round ${Math.max(1, g.round)}`;
      if (opts.resync) this.log(g, 'Connected to the table — caught up.', 'muted');
      else this.log(g, `Game on! First to <b>${g.target}</b> wins.`, 'gold');
      if (NS.Net.active && NS.Net.lobby) this.markOnline(NS.Net.lobby.seats);
    },

    // ---------- network-mode helpers ----------
    cancelPrompt() {
      this.setControls(false);
      this.answer(null);
      $$('.player-panel.targetable').forEach((e) => e.classList.remove('targetable'));
    },

    waitFor(g, p, what) {
      this.setBanner(`Waiting for ${this.who(p)}<span class="dots"><i>.</i><i>.</i><i>.</i></span>`, `${esc(p.name)} is deciding ${what}.`);
    },

    markOnline(seats) {
      if (!this.g || !seats) return;
      for (const s of seats) {
        const el = $(`.player-panel[data-pid="${s.id}"]`);
        if (!el) continue;
        el.classList.toggle('offline', !s.online);
        const bot = $('.tag.bot', el);
        if (s.isBot && !bot) $('.tags', el).insertAdjacentHTML('afterbegin', '<span class="tag bot">BOT</span>');
      }
    },

    async sweep(g) {
      this.clearTurn();
      const flights = [];
      let i = 0;
      for (const p of g.players) {
        for (const c of g.tableCards(p)) {
          const el = this.cardEl(p, c);
          if (el) flights.push(this.toDiscard(c, el, i++ * 25, 380));
        }
      }
      if (flights.length) NS.Sound.shuffle();
      await Promise.all(flights);
    },

    async roundStart(g) {
      $('#hud-round').textContent = `Round ${g.round}`;
      g.players.forEach((p) => this.renderPanel(g, p));
      this.renderPiles(g);
      const dealer = g.players[g.dealer];
      this.setBanner(`Round ${g.round}`, `${this.who(dealer)} deals one card to everyone.`);
      this.log(g, `<b>Round ${g.round}</b> — ${this.who(dealer)} deals.`, 'round');
      await this.wait(700);
    },

    async setTurn(g, p, initial) {
      this.clearTurn();
      this.panel(p).classList.add('turn');
      this.renderPiles(g);
      if (initial) this.setBanner(`Dealing to ${this.who(p)}`, '&nbsp;');
      else this.setBanner(`${this.who(p)}'s turn`, '&nbsp;');
      if (window.innerWidth < 760) this.panel(p).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },

    oddsLine(g, p) {
      const odds = NS.AI.bustOdds(g, p);
      const sb = NS.scoreBreakdown(p);
      const pct = Math.round(odds * 100);
      const cls = pct >= 35 ? 'hot' : pct >= 18 ? 'warm' : 'cool';
      let s = `Round score <b>${sb.total}</b>`;
      if (this.showOdds) s += ` · Bust chance <b class="odds ${cls}">${pct}%</b>`;
      if (p.shield) s += ' · <span class="shielded">Shielded</span>';
      return s;
    },

    askHitStay(g, p) {
      this.setBanner(`${this.who(p)}, hit or stay?`, this.oddsLine(g, p));
      this.setControls(true);
      this.mode = 'hitstay';
      return new Promise((res) => {
        this.resolver = res;
      });
    },

    async botThink(g, p, choice) {
      this.setBanner(`${this.who(p)} is thinking<span class="dots"><i>.</i><i>.</i><i>.</i></span>`, '&nbsp;');
      await this.wait(550 + Math.random() * 450);
      if (choice === 'hit') this.setBanner(`${this.who(p)} hits!`, '&nbsp;');
      return choice;
    },

    async dealCard(g, p, card) {
      NS.Sound.deal();
      const zone = this.zone(p, card.type === 'num' ? 'nums' : 'extras');
      const ph = document.createElement('div');
      ph.className = 'card placeholder';
      ph.dataset.cid = card.id;
      zone.appendChild(ph);
      this.renderPiles(g);
      const from = this.deckRect();
      await this.fly(card, from, ph, {
        flip: true,
        onLand: () => {
          if (ph.isConnected) ph.outerHTML = cardHTML(card, 'landed');
        },
      });
      NS.Sound.flip();
      await this.wait(140);
    },

    pickShield(g, p) {
      NS.Sound.shield();
      this.log(g, `${this.who(p)} picks up a Shield.`, 'violet');
    },

    update(g, p) {
      this.renderPanel(g, p);
      this.renderPiles(g);
    },

    async bust(g, p, card) {
      this.renderPanel(g, p);
      NS.Sound.bust();
      const el = this.panel(p);
      el.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-10px) rotate(-1deg)' },
          { transform: 'translateX(9px) rotate(1deg)' },
          { transform: 'translateX(-6px)' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 500 }
      );
      NS.FX.burstAt($('.nums', el), { colors: ['#ef4444', '#f97316', '#fde047', '#ffffff'], count: 55, speed: 7, shape: 'circle' });
      this.floatText(el, `Duplicate ${card.value}!`, 'bad');
      this.setBanner(`${this.who(p)} busts!`, `A second <b>${card.value}</b> — no points this round.`);
      this.log(g, `${this.who(p)} flipped a second <b>${card.value}</b> and <b class="bad">busted</b>.`, 'bad');
      await this.wait(1000);
    },

    async shieldSave(g, p, card, shield) {
      const el = this.panel(p);
      const dupEl = this.cardEl(p, card);
      const shEl = this.cardEl(p, shield);
      const match = p.nums.find((c) => c.value === card.value);
      const matchEl = match && this.cardEl(p, match);
      if (dupEl) dupEl.classList.add('dup');
      if (matchEl) matchEl.classList.add('dup');
      if (shEl) shEl.classList.add('glow');
      NS.Sound.shield();
      NS.FX.burstAt(shEl || el, { colors: ['#c084fc', '#e9d5ff', '#ffffff'], count: 40, shape: 'circle' });
      this.floatText(el, 'Shield absorbs it!', 'good');
      this.setBanner(`${this.who(p)}'s Shield holds!`, `The duplicate <b>${card.value}</b> and the Shield are discarded.`);
      this.log(g, `${this.who(p)}'s Shield blocked a duplicate <b>${card.value}</b>.`, 'violet');
      await this.wait(750);
      await Promise.all([dupEl && this.toDiscard(card, dupEl), shEl && this.toDiscard(shield, shEl, 90)]);
      if (matchEl) matchEl.classList.remove('dup');
      this.renderPanel(g, p);
      this.renderPiles(g);
    },

    async bonus(g, p) {
      this.renderPanel(g, p);
      NS.Sound.bonus();
      const el = this.panel(p);
      NS.FX.burstAt(el, { colors: ['#ffd166', '#fff3c4', '#ffffff', '#f472b6'], count: 110, speed: 10, size: 9, gravity: 0.08, life: 100 });
      NS.FX.confetti(90);
      this.floatText(el, `Seven-star streak! +${NS.BONUS_POINTS}`, 'gold');
      this.setBanner(`${this.who(p)} completes a seven-star streak!`, `+${NS.BONUS_POINTS} bonus · the round ends for everyone`);
      this.log(g, `${this.who(p)} collected <b>7 different stars</b> — +${NS.BONUS_POINTS} and the round ends!`, 'gold');
      await this.wait(1700);
    },

    async bank(g, p, status) {
      this.renderPanel(g, p);
      const el = this.panel(p);
      const pts = NS.scoreBreakdown(p).total;
      if (status === 'frozen') {
        NS.FX.burstAt(el, { colors: ['#7dd3fc', '#e0f2fe', '#ffffff'], count: 45, speed: 5, gravity: 0.02, shape: 'star' });
        this.floatText(el, `Frozen · +${pts}`, 'ice');
        this.log(g, `${this.who(p)} is locked in <b>Stasis</b> with ${pts} points.`, 'ice');
      } else {
        NS.Sound.stay();
        NS.FX.burstAt($('.pp-round', el), { colors: ['#4ade80', '#bbf7d0', '#ffffff'], count: 18, speed: 4, gravity: 0.05 });
        this.floatText(el, `Banked +${pts}`, 'good');
        this.setBanner(`${this.who(p)} stays`, `Banks <b>${pts}</b> points this round.`);
        this.log(g, `${this.who(p)} stays and banks <b>${pts}</b>.`, 'good');
      }
      await this.wait(650);
    },

    askTarget(g, p, card, cands) {
      const info = NS.CARD_INFO[card.value];
      const verb = card.value === 'shield' ? 'Give the spare Shield to' : `Play ${info.name} on`;
      this.setBanner(`${this.who(p)}: ${verb}…`, `<span class="hint">${info.desc}</span> Click a glowing player.`);
      cands.forEach((c) => this.panel(c).classList.add('targetable'));
      this.mode = 'target';
      return new Promise((res) => {
        this.resolver = (v) => {
          $$('.player-panel.targetable').forEach((e) => e.classList.remove('targetable'));
          res(v);
        };
      });
    },

    async botTarget(g, p, t, card) {
      const info = NS.CARD_INFO[card.value];
      const verb = card.value === 'shield' ? 'hands the spare Shield to' : `aims ${info.name} at`;
      this.setBanner(`${this.who(p)} ${verb} ${t === p ? 'themself' : this.who(t)}`, '&nbsp;');
      const el = this.panel(t);
      el.classList.add('aimed');
      await this.wait(750);
      el.classList.remove('aimed');
    },

    async playAction(g, p, t, card) {
      const info = NS.CARD_INFO[card.value];
      const src = this.cardEl(p, card);
      const fromRect = src ? src.getBoundingClientRect() : this.deckRect();
      if (src) src.style.visibility = 'hidden';
      const tEl = this.panel(t);
      const tr = tEl.getBoundingClientRect();
      const W = Math.min(96, tr.width * 0.3);
      const toRect = { left: tr.left + tr.width / 2 - W / 2, top: tr.top + tr.height / 2 - W * 0.7, width: W, height: W * 1.4 };
      const flyer = await this.fly(card, fromRect, null, { toRect, duration: 600, arc: 70, keep: true });

      if (card.value === 'stasis') {
        NS.Sound.stasis();
        NS.FX.burst(toRect.left + W / 2, toRect.top + W * 0.7, { colors: ['#7dd3fc', '#bae6fd', '#ffffff'], count: 70, speed: 8, gravity: 0, life: 60 });
        this.setBanner(`${info.name}!`, `${this.who(t)} banks their points and is out of the round.`);
      } else {
        NS.Sound.meteor();
        NS.FX.burst(toRect.left + W / 2, toRect.top - 20, {
          colors: ['#fb923c', '#fde047', '#ef4444', '#ffffff'],
          count: 60,
          speed: 9,
          angle: Math.PI / 2,
          spread: 1.2,
          shape: 'circle',
          gravity: 0.2,
        });
        this.setBanner(`${info.name}!`, `${this.who(t)} must flip three cards.`);
      }
      this.log(g, `${this.who(p)} plays <b>${info.name}</b> on ${t === p ? 'themself' : this.who(t)}.`, card.value === 'stasis' ? 'ice' : 'warm');
      if (flyer) {
        flyer.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 380 });
        await this.wait(650);
        const r = flyer.getBoundingClientRect();
        flyer.remove();
        await this.toDiscard(card, r);
      }
    },

    async meteorCount(g, t, i) {
      const el = this.panel(t);
      if (!el) return;
      el.classList.toggle('meteor', i > 0);
      if (i > 0) {
        this.setBanner(`Meteor Shower on ${this.who(t)}`, `Forced flip <b>${i}</b> of 3`);
        await this.wait(250);
      }
    },

    async giveCard(g, from, to, card) {
      const src = this.cardEl(from, card);
      const rect = src ? src.getBoundingClientRect() : this.deckRect();
      if (src) src.style.visibility = 'hidden';
      const ph = document.createElement('div');
      ph.className = 'card placeholder';
      this.zone(to, 'extras').appendChild(ph);
      NS.Sound.shield();
      await this.fly(card, rect, ph, { duration: 600, arc: 60 });
      ph.remove();
      this.log(g, `${this.who(from)} passes a spare Shield to ${this.who(to)}.`, 'violet');
    },

    async discardCard(g, p, card, msg) {
      const el = this.cardEl(p, card);
      if (msg) this.setBanner(undefined, msg);
      if (msg) this.log(g, msg, 'muted');
      await this.wait(400);
      if (el) await this.toDiscard(card, el);
      this.renderPiles(g);
    },

    async reshuffle(g) {
      NS.Sound.shuffle();
      this.log(g, 'Deck empty — the discard pile is shuffled into a new deck.', 'muted');
      this.setBanner(undefined, 'Reshuffling the discard pile…');
      const from = $('#discard').getBoundingClientRect();
      const flights = [];
      for (let i = 0; i < 6; i++) {
        flights.push(this.wait(i * 60).then(() => this.fly(null, from, $('#deck'), { duration: 380, arc: 40 })));
      }
      this.setDiscardTop(null);
      await Promise.all(flights);
      this.renderPiles(g);
    },

    async roundEnd(g, results) {
      this.clearTurn();
      this.setControls(false);
      $$('.player-panel.meteor').forEach((e) => e.classList.remove('meteor'));
      this.setBanner(`Round ${g.round} complete`, '&nbsp;');
      g.players.forEach((p) => this.renderPanel(g, p));
      await this.wait(900);

      const bonusP = results.find((r) => r.bonus);
      const leaderTotal = Math.max(...results.map((r) => r.after));
      const rows = results
        .map((r) => {
          const p = r.player;
          let detail;
          if (r.bust) detail = '<span class="chip bad">Bust</span>';
          else {
            const bits = [`<span class="chip">Stars ${r.numSum}</span>`];
            if (r.hasMult) bits.push('<span class="chip gold">×2</span>');
            if (r.plus) bits.push(`<span class="chip gold">+${r.plus}</span>`);
            if (r.bonus) bits.push(`<span class="chip gold">Streak +${r.bonus}</span>`);
            detail = bits.join('');
          }
          return `<div class="sb-row ${r.after === leaderTotal ? 'leader' : ''}" style="--pc:${p.color}">
            <div class="avatar sm">${esc(p.name.slice(0, 1).toUpperCase())}</div>
            <div class="sb-name">${esc(p.name)}<div class="sb-detail">${detail}</div></div>
            <div class="sb-gain ${r.total ? '' : 'zero'}">+${r.total}</div>
            <div class="sb-total"><b data-from="${r.before}" data-to="${r.after}">${r.before}</b>
              <div class="sb-bar"><i style="width:${Math.min(100, (r.before / g.target) * 100)}%" data-w="${Math.min(100, (r.after / g.target) * 100)}"></i></div>
            </div>
          </div>`;
        })
        .join('');

      const willEnd = leaderTotal >= g.target && results.filter((r) => r.after === leaderTotal).length === 1;
      const net = NS.Net.active;
      const seated = net && NS.Net.mySeat >= 0;
      if (net && NS.Net.queue.length) return; // already moved on
      const label = willEnd ? 'See the winner ★' : `${net ? 'Ready for' : 'Start'} round ${g.round + 1} →`;
      const html = `
        <h2>Round ${g.round} results</h2>
        <p class="modal-sub">${bonusP ? `${this.who(bonusP.player)} ended the round with a seven-star streak!` : 'Every player has banked or busted.'}</p>
        <div class="scoreboard">${rows}</div>
        ${net ? '<p class="ready-status" id="ready-status"></p>' : ''}
        <div class="modal-actions">${!net || seated ? `<button class="btn primary" type="button" data-act="next">${label}</button>` : ''}</div>`;
      const p = this.showModal(html, { keepOpen: net });
      this.animateScores();
      if (net) {
        NS.Net.updateReady();
        if (!seated) return new Promise(() => {}); // spectators just wait for the next event
        const act = await p;
        if (act === 'next') {
          const b = $('#modal-box [data-act="next"]');
          if (b) {
            b.disabled = true;
            b.textContent = 'Waiting for others…';
          }
          NS.Net.sendReady();
        }
        return;
      }
      await p;
    },

    animateScores() {
      const box = $('#modal-box');
      requestAnimationFrame(() => {
        $$('.sb-bar i', box).forEach((i) => (i.style.width = i.dataset.w + '%'));
      });
      $$('.sb-total b', box).forEach((b) => {
        const from = +b.dataset.from;
        const to = +b.dataset.to;
        if (from === to) return;
        const t0 = performance.now();
        const dur = 900;
        const step = (t) => {
          const k = Math.min(1, (t - t0) / dur);
          b.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },

    async gameOver(g, winner) {
      NS.Sound.win();
      NS.FX.confetti(220);
      setTimeout(() => NS.FX.confetti(120), 900);
      this.setBanner(`${this.who(winner)} wins!`, '&nbsp;');
      this.log(g, `${this.who(winner)} wins with <b>${winner.total}</b> points!`, 'gold');
      const ranked = [...g.players].sort((a, b) => b.total - a.total);
      const rows = ranked
        .map(
          (p, i) => `<div class="sb-row ${i === 0 ? 'leader' : ''}" style="--pc:${p.color}">
            <div class="rank">${i + 1}</div>
            <div class="avatar sm">${esc(p.name.slice(0, 1).toUpperCase())}</div>
            <div class="sb-name">${esc(p.name)}${p.isBot ? ' <span class="tag bot">BOT</span>' : ''}</div>
            <div class="sb-total"><b>${p.total}</b></div>
          </div>`
        )
        .join('');
      const html = `
        <div class="trophy">${ICONS.trophy}</div>
        <h2 class="win-title">${esc(winner.name)} wins!</h2>
        <p class="modal-sub">${winner.total} points after ${g.round} round${g.round === 1 ? '' : 's'}.</p>
        <div class="scoreboard final">${rows}</div>
        <div class="modal-actions" id="gameover-actions">${this.gameOverButtons()}</div>`;
      if (NS.Net.active) {
        this.showModal(html, { keepOpen: true });
        return;
      }
      const act = await this.showModal(html);
      if (act === 'rematch') NS.Main.rematch();
      else if (act === 'setup') NS.Main.toSetup();
    },

    gameOverButtons() {
      if (!NS.Net.active) {
        return `<button class="btn ghost" type="button" data-act="setup">New setup</button>
          <button class="btn primary" type="button" data-act="rematch">Rematch ★</button>`;
      }
      if (NS.Net.isHost) {
        return `<button class="btn ghost" type="button" data-net="lobby">Back to lobby</button>
          <button class="btn primary" type="button" data-net="rematch">Rematch ★</button>`;
      }
      return `<span class="ready-status">Waiting for the host to start a rematch…</span>
        <button class="btn ghost" type="button" data-net="leave">Leave table</button>`;
    },

    refreshGameOverButtons() {
      const el = $('#gameover-actions');
      if (el) el.innerHTML = this.gameOverButtons();
    },

    // ---------- modals ----------
    showModal(html, o = {}) {
      const m = $('#modal');
      if (this.modalResolver) this.closeModal(null);
      $('#modal-box').innerHTML = html;
      m.hidden = false;
      this.netModalOpen = !!o.keepOpen;
      return new Promise((res) => {
        this.modalResolver = res;
        $$('#modal-box [data-act]').forEach((b) =>
          b.addEventListener('click', () => {
            NS.Sound.click();
            if (o.keepOpen) {
              const r = this.modalResolver;
              this.modalResolver = null;
              if (r) r(b.dataset.act);
            } else this.closeModal(b.dataset.act);
          })
        );
        const primary = $('#modal-box .btn.primary');
        if (primary) primary.focus({ preventScroll: true });
      });
    },
    closeModal(v) {
      const m = $('#modal');
      this.netModalOpen = false;
      if (m.hidden) return;
      m.hidden = true;
      const r = this.modalResolver;
      this.modalResolver = null;
      if (r) r(v);
    },

    openRules() {
      $('#rules-box').innerHTML = NS.RULES_HTML;
      $('#rules').hidden = false;
      $('#rules-box .btn').focus({ preventScroll: true });
    },
    closeRules() {
      $('#rules').hidden = true;
    },

    /** Tear down the current game's UI hooks (used when quitting). */
    abort() {
      if (this.g) this.g.abort();
      this.answer(null);
      this.closeModal(null);
      this.mode = null;
      this.g = null;
      this.layer.innerHTML = '';
      NS.FX.clear();
      this.setControls(false);
    },
  };

  NS.UI = UI;
})();
