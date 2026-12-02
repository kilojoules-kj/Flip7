/* Nova Streak — network client.
 * Receives the server's event stream and replays each event through the same
 * UI methods the local game uses. Each event carries a state snapshot that is
 * applied to a local "mirror" of the game before the UI method runs. */
(function () {
  'use strict';
  const NS = (globalThis.NS = globalThis.NS || {});
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function makeToken() {
    const a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  class Mirror {
    constructor(gameId) {
      this.gameId = gameId;
      this.players = [];
      this.deck = [];
      this.discard = [];
      this.round = 0;
      this.dealer = 0;
      this.target = 200;
      this.aborted = false;
    }
    tableCards(p) {
      return [...p.nums, ...p.mods, ...(p.shield ? [p.shield] : []), ...p.pending, ...(p.bustCard ? [p.bustCard] : [])];
    }
    abort() {
      this.aborted = true;
    }
  }

  const Net = {
    active: false,
    token: null,
    es: null,
    mirror: null,
    lobby: null,
    mySeat: -1,
    isHost: false,
    queue: [],
    busy: false,
    cancelWait: null,
    curSeq: 0,

    init() {
      try {
        this.token = sessionStorage.getItem('nova-net-token');
      } catch (e) {
        /* ignore */
      }
      if (!this.token) {
        this.token = makeToken();
        try {
          sessionStorage.setItem('nova-net-token', this.token);
        } catch (e) {
          /* ignore */
        }
      }
    },

    /** Is a Nova Streak server reachable from this page? */
    async probe() {
      if (!/^https?:$/.test(location.protocol)) return null;
      try {
        const r = await fetch('api/info', { cache: 'no-store' });
        if (!r.ok) return null;
        return await r.json();
      } catch (e) {
        return null;
      }
    },

    async post(route, body = {}) {
      try {
        const r = await fetch('api/' + route, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ token: this.token }, body)),
        });
        return await r.json();
      } catch (e) {
        return { error: 'Could not reach the server.' };
      }
    },

    async join(name) {
      const r = await this.post('join', { name });
      if (r.error) return r;
      this.setJoined(true);
      this.active = true;
      this.connect();
      return r;
    },

    connect() {
      if (this.es) return;
      let url = 'api/events?token=' + encodeURIComponent(this.token);
      // A brand-new EventSource doesn't send Last-Event-ID, so pass it along explicitly.
      if (this.lastId && this.mirror) url += '&last=' + encodeURIComponent(this.lastId);
      const es = new EventSource(url);
      this.es = es;
      es.addEventListener('lobby', (e) => this.onLobby(JSON.parse(e.data)));
      es.addEventListener('game', (e) => {
        this.lastId = e.lastEventId;
        this.enqueue(JSON.parse(e.data));
      });
      es.addEventListener('sync', (e) => {
        this.lastId = e.lastEventId;
        this.queue.length = 0;
        this.enqueue({ kind: 'sync', data: JSON.parse(e.data) });
      });
      es.addEventListener('kicked', () => {
        this.setJoined(false);
        this.disconnect();
        NS.Main.toSetup();
        NS.Main.toast('The host removed you from the table.');
      });
      es.onopen = () => this.setConn(true);
      es.onerror = () => {
        this.setConn(false);
        // Browsers retry on their own unless the stream was closed for good.
        if (es.readyState === 2) setTimeout(() => this.reconnect(), 2000);
      };
      if (!this._visHooked) {
        this._visHooked = true;
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && this.active && (!this.es || this.es.readyState === 2)) this.reconnect();
        });
      }
    },

    reconnect() {
      if (!this.active) return;
      if (this.es && this.es.readyState !== 2) return;
      if (this.es) this.es.close();
      this.es = null;
      this.connect();
    },

    setConn(ok) {
      const chip = $('#hud-net');
      chip.hidden = !this.active;
      chip.classList.toggle('bad', !ok);
      chip.textContent = ok ? '● Online' : '● Reconnecting…';
      const ls = $('#lobby-conn');
      if (ls) ls.textContent = ok ? '' : 'Connection lost — reconnecting…';
    },

    disconnect() {
      this.active = false;
      if (this.es) this.es.close();
      this.es = null;
      this.lastId = null;
      this.queue.length = 0;
      this.mirror = null;
      this.lobby = null;
      if (this.cancelWait) this.cancelWait();
      $('#hud-net').hidden = true;
    },

    wasJoined() {
      try {
        return sessionStorage.getItem('nova-net-joined') === '1';
      } catch (e) {
        return false;
      }
    },
    setJoined(v) {
      try {
        sessionStorage.setItem('nova-net-joined', v ? '1' : '0');
      } catch (e) {
        /* ignore */
      }
    },

    async leave() {
      this.setJoined(false);
      await this.post('leave');
      this.disconnect();
      NS.Main.toSetup();
    },

    host(action, value) {
      return this.post('host', { action, value }).then((r) => {
        if (r && r.error) NS.Main.toast(r.error);
        return r;
      });
    },

    sendReady() {
      return this.post('ready', { seq: this.curSeq });
    },

    // ------------------------------------------------------------ lobby
    onLobby(data) {
      this.lobby = data;
      this.mySeat = data.youSeat;
      this.isHost = data.isHost;
      if (data.phase === 'lobby') {
        if (NS.UI.g) {
          this.queue.length = 0;
          if (this.cancelWait) this.cancelWait();
          NS.UI.abort();
          this.mirror = null;
        }
        NS.Main.renderLobby(data);
        if (!$('#lobby').classList.contains('active')) NS.Main.showScreen('lobby');
      } else {
        NS.UI.markOnline(data.seats);
        this.updateReady();
        if (data.phase === 'over' && NS.UI.g) NS.UI.refreshGameOverButtons();
        // Spectator who arrived mid-game but no events yet
        if (!NS.UI.g && !$('#game').classList.contains('active')) NS.Main.showScreen('lobby'), NS.Main.renderLobby(data);
      }
    },

    updateReady() {
      const el = $('#ready-status');
      const r = this.lobby && this.lobby.ready;
      if (!el || !r) return;
      const names = r.need
        .filter((i) => !r.ready.includes(i))
        .map((i) => this.lobby.seats[i] && this.lobby.seats[i].name)
        .filter(Boolean);
      el.textContent = names.length ? `Waiting for ${names.join(', ')}…` : 'Everyone is ready!';
    },

    // ------------------------------------------------------------ event queue
    enqueue(item) {
      this.queue.push(item);
      // A newer event means whatever we were waiting on is already resolved.
      if (this.cancelWait) this.cancelWait();
      if (!this.busy) this.pump();
    },

    async pump() {
      this.busy = true;
      try {
        while (this.queue.length) {
          const item = this.queue.shift();
          try {
            await this.handle(item);
          } catch (e) {
            if (e !== NS.ABORT) console.error(e);
          }
        }
      } finally {
        this.busy = false;
      }
    },

    applyState(st) {
      if (!this.mirror || this.mirror.gameId !== st.gameId) this.mirror = new Mirror(st.gameId);
      const m = this.mirror;
      m.round = st.round;
      m.dealer = st.dealer;
      m.target = st.target;
      m.deck = st.deck;
      m.discard = st.discard;
      st.players.forEach((sp, i) => {
        if (m.players[i]) Object.assign(m.players[i], sp);
        else m.players[i] = sp;
      });
      return m;
    },

    revive(v) {
      if (Array.isArray(v)) return v.map((x) => this.revive(x));
      if (v && typeof v === 'object') {
        if ('$p' in v) return this.mirror.players[v.$p];
        const o = {};
        for (const k in v) o[k] = this.revive(v[k]);
        return o;
      }
      return v;
    },

    /** Wait on a user interaction that a newer server event can cancel. */
    waitable(promise, cancel) {
      return new Promise((res) => {
        let done = false;
        const finish = (v) => {
          if (done) return;
          done = true;
          if (this.cancelWait === cancelFn) this.cancelWait = null;
          res(v);
        };
        const cancelFn = () => {
          if (done) return;
          finish(null);
          cancel();
        };
        this.cancelWait = cancelFn;
        promise.then(finish, () => finish(null));
      });
    },

    async handle(item) {
      const UI = NS.UI;
      if (item.kind === 'sync') {
        const s = item.data;
        UI.closeModal(null);
        const m = this.applyState(s.state);
        UI.start(m, { resync: true });
        if (s.pending) this.queue.unshift(s.pending);
        return;
      }

      const ev = item;
      if (UI.netModalOpen) UI.closeModal(null);
      const m = this.applyState(ev.state);
      if (ev.name !== 'start' && UI.g !== m) UI.start(m, { resync: true });
      const args = this.revive(ev.args);
      this.curSeq = ev.seq;
      const stale = () => this.queue.length > 0;

      switch (ev.name) {
        case 'start':
          UI.closeModal(null);
          UI.start(m);
          return;

        case 'askHitStay': {
          const p = args[0];
          if (stale()) return;
          if (p.id === this.mySeat) {
            const v = await this.waitable(UI.askHitStay(m, p), () => UI.cancelPrompt());
            if (v) this.post('input', { seq: ev.seq, value: v });
          } else UI.waitFor(m, p, 'to hit or stay');
          return;
        }

        case 'askTarget': {
          const [p, card, cands] = args;
          if (stale()) return;
          if (p.id === this.mySeat) {
            const v = await this.waitable(UI.askTarget(m, p, card, cands), () => UI.cancelPrompt());
            if (v) this.post('input', { seq: ev.seq, value: v.id });
          } else UI.waitFor(m, p, `to choose a target for ${NS.CARD_INFO[card.value].name}`);
          return;
        }

        case 'roundEnd':
          if (stale()) return;
          await this.waitable(UI.roundEnd(m, args[0]), () => {});
          return;

        case 'gameOver':
          UI.gameOver(m, args[0]);
          return;

        default:
          if (typeof UI[ev.name] === 'function') await UI[ev.name](m, ...args);
      }
    },
  };

  NS.Net = Net;
  NS.Mirror = Mirror;
  NS.escHTML = esc;
})();
