/* Nova Streak — network table.
 * One room per server. The rules engine (js/game.js) runs here and is the
 * single source of truth; every engine→UI call becomes an event that is
 * streamed to all browsers (Server-Sent Events), each carrying a state
 * snapshot so clients can replay the exact same animations. */
'use strict';
globalThis.NS = globalThis.NS || {};
require('../js/game.js');
require('../js/ai.js');
const NS = globalThis.NS;

const COLORS = ['#f472b6', '#38bdf8', '#a3e635', '#fbbf24', '#c084fc'];
const BOT_NAMES = ['Orion', 'Vega', 'Lyra', 'Rigel', 'Sirius', 'Altair', 'Electra', 'Deneb'];
const MAX_SEATS = 5;
const AWAY_MS = Number(process.env.NOVA_AWAY_MS) || 60000; // a disconnected player's turn is autoplayed after this long
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);

class Room {
  constructor() {
    this.clients = new Map(); // token -> { conns:Set<res>, name }
    this.seats = []; // { name, isBot, token|null }
    this.hostToken = null;
    this.target = 200;
    this.phase = 'lobby'; // lobby | game | over
    this.game = null;
    this.gameId = 0;
    this.seq = 0;
    this.log = [];
    this.blocking = null; // event the engine is currently waiting on (ask / roundEnd / gameOver)
    this.pending = null; // { ev, seat, kind, cands, resolve, timer }
    this.ready = null; // { ev, set:Set<seat>, resolve }
    this.addressFn = () => [];
  }

  // ------------------------------------------------------------------ clients
  client(token) {
    if (!this.clients.has(token)) this.clients.set(token, { conns: new Set(), name: '' });
    return this.clients.get(token);
  }
  online(token) {
    const c = token && this.clients.get(token);
    return !!(c && c.conns.size);
  }
  seatOf(token) {
    return token ? this.seats.findIndex((s) => s.token === token) : -1;
  }

  connect(token, lastEventId, res) {
    const c = this.client(token);
    c.conns.add(res);
    this.write(res, 'hello', { token }, null, 'retry: 2000\n');
    // Seat info first, so the client knows which prompts are its own before any game events.
    this.write(res, 'lobby', this.lobbyFor(token));
    if (this.phase !== 'lobby' && this.game) {
      const m = /^(\d+):(\d+)$/.exec(lastEventId || '');
      const first = this.log.length ? this.log[0].seq : 1;
      if (m && +m[1] === this.gameId && +m[2] >= first - 1 && +m[2] <= this.seq) {
        for (const ev of this.log) if (ev.seq > +m[2]) this.sendEvent(res, ev);
      } else this.sendSync(res);
    }
    this.broadcastLobby();
    this.checkAway();
    this.checkReady();
    res.on('close', () => {
      c.conns.delete(res);
      this.broadcastLobby();
      this.checkAway();
      this.checkReady();
    });
  }

  write(res, event, data, id, extra = '') {
    let s = extra;
    if (id) s += `id: ${id}\n`;
    s += `event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
    try {
      res.write(s);
    } catch (e) {
      /* connection gone */
    }
  }
  sendEvent(res, ev) {
    this.write(res, 'game', ev.json, `${this.gameId}:${ev.seq}`);
  }
  eachConn(fn) {
    for (const [token, c] of this.clients) for (const res of c.conns) fn(res, token);
  }
  heartbeat() {
    this.eachConn((res) => {
      try {
        res.write(': ping\n\n');
      } catch (e) {
        /* ignore */
      }
    });
  }

  sendSync(res) {
    const data = {
      gameId: this.gameId,
      seq: this.seq,
      state: this.snapshot(),
      pending: this.blocking ? JSON.parse(this.blocking.json) : null,
    };
    this.write(res, 'sync', data, `${this.gameId}:${this.seq}`);
  }

  lobbyFor(token) {
    return {
      phase: this.phase,
      target: this.target,
      addresses: this.addressFn(),
      youSeat: this.seatOf(token),
      isHost: token === this.hostToken,
      canJoin: this.phase === 'lobby' && this.seats.length < MAX_SEATS,
      seats: this.seats.map((s, i) => ({
        id: i,
        name: s.name,
        isBot: s.isBot,
        color: COLORS[i],
        online: s.isBot || this.online(s.token),
        host: !!s.token && s.token === this.hostToken,
      })),
      ready: this.ready ? { seq: this.ready.ev.seq, ready: [...this.ready.set], need: this.readyNeed() } : null,
    };
  }
  broadcastLobby() {
    this.eachConn((res, token) => this.write(res, 'lobby', this.lobbyFor(token)));
  }

  // ------------------------------------------------------------------ lobby actions
  join(token, name) {
    name = cleanName(name) || 'Player';
    const c = this.client(token);
    c.name = name;
    const i = this.seatOf(token);
    if (i >= 0) {
      if (this.phase === 'lobby') this.seats[i].name = this.uniqueName(name, i);
      this.broadcastLobby();
      return { ok: true, seat: i };
    }
    if (this.phase !== 'lobby') return { ok: true, spectator: true };
    if (this.seats.length >= MAX_SEATS) {
      // Bump a bot to make room for a human.
      const b = this.seats.findIndex((s) => s.isBot);
      if (b < 0) return { ok: true, spectator: true, full: true };
      this.seats.splice(b, 1);
    }
    this.seats.push({ name: this.uniqueName(name, -1), isBot: false, token });
    if (!this.hostToken || this.seatOf(this.hostToken) < 0) this.hostToken = token;
    this.broadcastLobby();
    return { ok: true, seat: this.seatOf(token) };
  }

  uniqueName(name, self) {
    const taken = new Set(this.seats.filter((_, i) => i !== self).map((s) => s.name.toLowerCase()));
    let n = name;
    for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${name.slice(0, 12)} ${k}`;
    return n;
  }

  leave(token) {
    const i = this.seatOf(token);
    if (i >= 0) {
      const seat = this.seats[i];
      if (this.phase === 'lobby') this.seats.splice(i, 1);
      else {
        seat.token = null;
        seat.isBot = true;
        if (this.game) this.game.players[i].isBot = true;
        this.emitLog(`${seat.name} left — a bot takes over their seat.`, 'muted');
        if (this.pending && this.pending.seat === i) this.autoplay();
      }
    }
    const c = this.clients.get(token);
    if (c) for (const res of c.conns) res.end();
    this.clients.delete(token);
    if (token === this.hostToken) this.hostToken = null;
    this.fixHost();
    if (!this.seats.some((s) => !s.isBot)) this.resetToLobby(true);
    this.broadcastLobby();
    this.checkReady();
    return { ok: true };
  }

  fixHost() {
    if (this.hostToken && this.seatOf(this.hostToken) >= 0) return;
    const human = this.seats.find((s) => !s.isBot && s.token && this.online(s.token)) || this.seats.find((s) => !s.isBot && s.token);
    this.hostToken = human ? human.token : null;
  }

  hostAction(token, action, value) {
    if (token !== this.hostToken) return { error: 'Only the host can do that.' };
    switch (action) {
      case 'addBot': {
        if (this.phase !== 'lobby' || this.seats.length >= MAX_SEATS) return { error: 'Table is full.' };
        const name = BOT_NAMES.find((n) => !this.seats.some((s) => s.name === n)) || `Bot ${this.seats.length + 1}`;
        this.seats.push({ name, isBot: true, token: null });
        break;
      }
      case 'removeSeat': {
        const s = this.seats[value];
        if (this.phase !== 'lobby' || !s) return { error: 'Cannot remove that seat.' };
        if (!s.isBot) {
          if (s.token === token) return { error: 'Use Leave to leave the table.' };
          const c = this.clients.get(s.token);
          if (c) for (const res of c.conns) this.write(res, 'kicked', {});
        }
        this.seats.splice(value, 1);
        break;
      }
      case 'target':
        if ([100, 200, 300].includes(+value)) this.target = +value;
        break;
      case 'start':
      case 'rematch':
        if (this.phase === 'game') return { error: 'A game is already running.' };
        if (this.seats.length < 2) return { error: 'You need at least 2 players.' };
        this.startGame();
        break;
      case 'lobby':
        this.resetToLobby(false);
        break;
      default:
        return { error: 'Unknown action.' };
    }
    this.broadcastLobby();
    return { ok: true };
  }

  // ------------------------------------------------------------------ game
  startGame() {
    if (this.game) this.game.abort();
    this.gameId++;
    this.seq = 0;
    this.log = [];
    this.blocking = null;
    this.pending = null;
    this.ready = null;
    this.phase = 'game';
    const cfg = {
      target: this.target,
      players: this.seats.map((s, i) => ({ name: s.name, isBot: s.isBot, color: COLORS[i] })),
    };
    const room = this;
    const ui = new Proxy({}, { get: (_, name) => (g, ...args) => room.onIo(g, name, args) });
    const game = new NS.Game(cfg, ui);
    this.game = game;
    game.run().catch((e) => {
      console.error('Game crashed:', e);
      this.resetToLobby(false);
      this.broadcastLobby();
    });
  }

  resetToLobby(clearSeats) {
    if (this.game) this.game.abort();
    if (this.pending) this.pending.resolve(null);
    if (this.ready) this.ready.resolve();
    this.game = null;
    this.phase = 'lobby';
    this.blocking = null;
    this.pending = null;
    this.ready = null;
    this.log = [];
    if (clearSeats) this.seats = [];
  }

  snapshot(g = this.game) {
    return {
      gameId: this.gameId,
      round: g.round,
      dealer: g.dealer,
      target: g.target,
      // The remaining deck's *composition* is public knowledge (all cards minus
      // discard minus table); sorting by id hides the draw order.
      deck: [...g.deck].sort((a, b) => a.id - b.id),
      discard: g.discard,
      players: g.players.map((p) => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        color: p.color,
        total: p.total,
        nums: p.nums,
        mods: p.mods,
        shield: p.shield,
        pending: p.pending,
        bustCard: p.bustCard,
        bonus: p.bonus,
        status: p.status,
      })),
    };
  }

  emit(g, name, args) {
    const players = new Set(g.players);
    const ser = JSON.stringify(args, function (k, v) {
      return v && typeof v === 'object' && players.has(v) ? { $p: v.id } : v;
    });
    const ev = { seq: ++this.seq, name };
    ev.json = `{"seq":${ev.seq},"name":${JSON.stringify(name)},"args":${ser},"state":${JSON.stringify(this.snapshot(g))}}`;
    this.log.push(ev);
    this.eachConn((res) => this.sendEvent(res, ev));
    return ev;
  }

  emitLog(msg, kind) {
    if (this.game && this.phase !== 'lobby') this.emit(this.game, 'log', [msg, kind]);
  }

  onIo(g, name, args) {
    if (g !== this.game) return undefined;
    const ev = this.emit(g, name, args);
    switch (name) {
      case 'botThink':
        return args[1];
      case 'askHitStay':
        return this.waitInput(ev, args[0].id, 'hitstay', null, args[0]);
      case 'askTarget':
        return this.waitInput(ev, args[0].id, 'target', args[2], args[0], args[1]);
      case 'roundEnd':
        return this.waitReady(ev);
      case 'gameOver':
        this.phase = 'over';
        this.blocking = ev;
        this.broadcastLobby();
        return undefined;
      default:
        return undefined;
    }
  }

  waitInput(ev, seat, kind, cands, player, card) {
    return new Promise((resolve) => {
      this.blocking = ev;
      this.pending = {
        ev,
        seat,
        kind,
        cands,
        player,
        card,
        timer: null,
        resolve: (v) => {
          if (this.pending && this.pending.timer) clearTimeout(this.pending.timer);
          this.pending = null;
          this.blocking = null;
          resolve(v);
        },
      };
      this.checkAway();
    });
  }

  input(token, seq, value) {
    const p = this.pending;
    if (!p || p.ev.seq !== +seq) return { stale: true };
    if (this.seatOf(token) !== p.seat) return { error: 'Not your turn.' };
    if (p.kind === 'hitstay') {
      if (value !== 'hit' && value !== 'stay') return { error: 'Bad choice.' };
      p.resolve(value);
    } else {
      const t = p.cands.find((q) => q.id === +value);
      if (!t) return { error: 'Not a valid target.' };
      p.resolve(t);
    }
    return { ok: true };
  }

  autoplay() {
    const p = this.pending;
    if (!p || !this.game) return;
    const g = this.game;
    const v = p.kind === 'hitstay' ? NS.AI.decide(g, p.player) : NS.AI.chooseTarget(g, p.player, p.card, p.cands);
    p.resolve(v);
    this.emitLog(`${p.player.name} is away — autopilot made their move.`, 'muted');
  }

  checkAway() {
    const p = this.pending;
    if (!p) return;
    const seat = this.seats[p.seat];
    const away = !seat || seat.isBot || !this.online(seat.token);
    if (seat && seat.isBot) return this.autoplay();
    if (away && !p.timer) p.timer = setTimeout(() => this.autoplay(), AWAY_MS);
    if (!away && p.timer) {
      clearTimeout(p.timer);
      p.timer = null;
    }
  }

  readyNeed() {
    return this.seats.map((s, i) => (!s.isBot && this.online(s.token) ? i : -1)).filter((i) => i >= 0);
  }

  waitReady(ev) {
    return new Promise((resolve) => {
      this.blocking = ev;
      this.ready = {
        ev,
        set: new Set(),
        resolve: () => {
          this.ready = null;
          this.blocking = null;
          resolve();
        },
      };
      this.broadcastLobby();
    });
  }

  markReady(token, seq) {
    const r = this.ready;
    if (!r || r.ev.seq !== +seq) return { stale: true };
    const i = this.seatOf(token);
    if (i < 0) return { error: 'Spectators do not need to ready up.' };
    r.set.add(i);
    this.broadcastLobby();
    this.checkReady();
    return { ok: true };
  }

  checkReady() {
    const r = this.ready;
    if (!r) return;
    const need = this.readyNeed();
    if (need.length && need.every((i) => r.set.has(i))) r.resolve();
  }
}

module.exports = { Room };
