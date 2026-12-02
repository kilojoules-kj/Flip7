/* Nova Streak — setup screen, settings and app wiring. */
(function () {
  'use strict';
  const NS = (window.NS = window.NS || {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const COLORS = ['#f472b6', '#38bdf8', '#a3e635', '#fbbf24', '#c084fc'];
  const BOT_NAMES = ['Orion', 'Vega', 'Lyra', 'Rigel', 'Sirius', 'Altair', 'Electra', 'Deneb'];
  const SPEEDS = { relaxed: 1.4, normal: 1, fast: 0.5 };
  const STORE = 'nova-setup-v2';

  NS.RULES_HTML = `
    <h2>How to play Nova Streak</h2>
    <p class="modal-sub">Score points by flipping star cards — stop before you flip a number you already have.</p>
    <div class="rules">
      <section>
        <h3>Goal</h3>
        <p>The first player to reach the target score (200 by default) at the end of a round wins. If players tie for the lead, play another round.</p>
      </section>
      <section>
        <h3>A round</h3>
        <ol>
          <li>The dealer flips one card to each player.</li>
          <li>Going around the table, each player in play chooses <b>Hit</b> (flip another card) or <b>Stay</b> (bank this round's points and sit out the rest of the round).</li>
          <li>The round ends when nobody is left in play — or right away when someone collects seven different numbers.</li>
        </ol>
      </section>
      <section>
        <h3>Bust</h3>
        <p>Flip a number you already have and you <b>bust</b>: zero points for the round.</p>
      </section>
      <section>
        <h3>Seven-star streak</h3>
        <p>Collect <b>7 different numbers</b> and you earn <b>+15</b>. The round ends immediately; everyone else who hasn't busted scores what they have.</p>
      </section>
      <section>
        <h3>Scoring</h3>
        <p>Add up your number cards. <span class="r-mod">×2</span> doubles that sum (only the numbers). Then add any <span class="r-mod">+2 … +10</span> cards and the streak bonus.</p>
      </section>
      <section>
        <h3>Action cards</h3>
        <ul class="r-actions">
          <li><span class="r-ic act-stasis">${NS.ICONS.stasis}</span><div><b>Stasis</b> — choose any player still in play (you included). They bank their points now and are out of the round.</div></li>
          <li><span class="r-ic act-meteor">${NS.ICONS.meteor}</span><div><b>Meteor Shower</b> — choose any player still in play (you included). They must flip 3 cards in a row, stopping early if they bust or complete a streak. Stasis or Meteor cards flipped during the shower are played afterwards.</div></li>
          <li><span class="r-ic act-shield">${NS.ICONS.shield}</span><div><b>Shield</b> — keep it in front of you. The next duplicate you flip is discarded together with the Shield instead of busting you. You can hold only one; a second goes to another player in play, or is discarded.</div></li>
        </ul>
        <p>An action card flipped during the opening deal is played right away.</p>
      </section>
      <section>
        <h3>The deck (94 cards)</h3>
        <p>Number cards 0–12: there are as many copies of each number as its value (twelve 12s, eleven 11s … one 1) plus a single 0. One each of +2, +4, +6, +8, +10 and ×2. Three each of Stasis, Meteor Shower and Shield.</p>
        <p>The deck is <i>not</i> reshuffled between rounds; the discard pile becomes the new deck only when the deck runs out. Card counting pays off.</p>
      </section>
      <section>
        <h3>Controls</h3>
        <p><kbd>H</kbd> / <kbd>Space</kbd> hit · <kbd>S</kbd> stay · <kbd>1</kbd>–<kbd>5</kbd> pick a target · <kbd>Enter</kbd> continue · <kbd>Esc</kbd> close this panel</p>
      </section>
    </div>
    <div class="modal-actions"><button class="btn primary" type="button" data-close-rules>Got it</button></div>`;

  const defaults = () => ({
    count: 3,
    seats: [
      { name: 'Player 1', bot: false },
      { name: 'Orion', bot: true },
      { name: 'Vega', bot: true },
      { name: 'Lyra', bot: true },
      { name: 'Rigel', bot: true },
    ],
    target: 200,
    speed: 'normal',
    odds: true,
    mode: 'local',
    netName: '',
  });

  let netInfo = null; // result of probing for a server (null = not available)

  let settings = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && Array.isArray(saved.seats) && saved.seats.length === 5) settings = Object.assign(defaults(), saved);
  } catch (e) {
    /* ignore */
  }
  const save = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(settings));
    } catch (e) {
      /* ignore */
    }
  };

  function seg(el, options, value, onPick) {
    el.innerHTML = options
      .map(([v, label]) => `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'on' : ''}" data-v="${v}">${label}</button>`)
      .join('');
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const v = options.find(([x]) => String(x) === b.dataset.v)[0];
      onPick(v);
      NS.Sound.click();
    };
  }

  function renderMode() {
    const net = settings.mode === 'net';
    $$('#mode-seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === settings.mode));
    $('#local-opts').hidden = net;
    $('#net-opts').hidden = !net;
    $('#target-field').hidden = net;
    $('#net-ok').hidden = !netInfo;
    $('#net-missing').hidden = !!netInfo;
    $('#net-name').value = settings.netName;
    $('#net-avatar').textContent = (settings.netName || '?').slice(0, 1).toUpperCase();
    const start = $('#btn-start');
    start.textContent = net ? 'Join table ★' : 'Launch game ★';
    start.disabled = net && !netInfo;
  }

  function renderSetup() {
    renderMode();
    seg($('#count-seg'), [[2, '2'], [3, '3'], [4, '4'], [5, '5']], settings.count, (v) => {
      settings.count = v;
      save();
      renderSetup();
    });
    seg($('#target-seg'), [[100, '100'], [200, '200'], [300, '300']], settings.target, (v) => {
      settings.target = v;
      save();
      renderSetup();
    });
    seg($('#speed-seg'), [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']], settings.speed, (v) => {
      settings.speed = v;
      save();
      renderSetup();
    });
    $('#opt-odds').checked = settings.odds;

    $('#seats').innerHTML = settings.seats
      .slice(0, settings.count)
      .map(
        (s, i) => `
      <div class="seat" style="--pc:${COLORS[i]}">
        <div class="avatar">${esc((s.name || '?').slice(0, 1).toUpperCase())}</div>
        <input type="text" maxlength="14" value="${esc(s.name)}" data-i="${i}" aria-label="Player ${i + 1} name" spellcheck="false">
        <div class="seg mini" data-i="${i}">
          <button type="button" class="${!s.bot ? 'on' : ''}" data-bot="0">Human</button>
          <button type="button" class="${s.bot ? 'on' : ''}" data-bot="1">Bot</button>
        </div>
      </div>`
      )
      .join('');
  }

  function wireSetup() {
    $('#seats').addEventListener('input', (e) => {
      const i = e.target.dataset.i;
      if (i === undefined) return;
      settings.seats[i].name = e.target.value;
      e.target.parentElement.querySelector('.avatar').textContent = (e.target.value || '?').slice(0, 1).toUpperCase();
      save();
    });
    $('#seats').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-bot]');
      if (!b) return;
      const i = +b.parentElement.dataset.i;
      const seat = settings.seats[i];
      seat.bot = b.dataset.bot === '1';
      // Swap in a fun default name when flipping the default between human/bot.
      if (seat.bot && /^(you|player \d)$/i.test(seat.name.trim())) {
        const taken = new Set(settings.seats.slice(0, settings.count).map((s) => s.name.trim()));
        seat.name = BOT_NAMES.find((n) => !taken.has(n)) || `Bot ${i + 1}`;
      }
      else if (!seat.bot && BOT_NAMES.includes(seat.name.trim())) seat.name = `Player ${i + 1}`;
      NS.Sound.click();
      save();
      renderSetup();
    });
    $('#opt-odds').addEventListener('change', (e) => {
      settings.odds = e.target.checked;
      save();
    });
    $('#mode-seg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-mode]');
      if (!b) return;
      settings.mode = b.dataset.mode;
      NS.Sound.click();
      save();
      renderMode();
      if (settings.mode === 'net' && netInfo) $('#net-name').focus();
    });
    $('#net-name').addEventListener('input', (e) => {
      settings.netName = e.target.value;
      $('#net-avatar').textContent = (e.target.value || '?').slice(0, 1).toUpperCase();
      save();
    });
    $('#net-name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#btn-start').click();
    });
    $('#btn-start').addEventListener('click', async () => {
      NS.Sound.ac();
      applyPrefs();
      if (settings.mode !== 'net') return startGame();
      const name = settings.netName.trim();
      if (!name) {
        toast('Enter your name first.');
        $('#net-name').focus();
        return;
      }
      const btn = $('#btn-start');
      btn.disabled = true;
      const r = await NS.Net.join(name);
      btn.disabled = false;
      if (r.error) return toast(r.error);
      if (r.spectator) toast(r.full ? 'The table is full — you are watching.' : 'A game is in progress — you are watching until it ends.');
    });

    // Lobby
    $('#btn-add-bot').addEventListener('click', () => NS.Net.host('addBot'));
    $('#btn-lobby-start').addEventListener('click', () => {
      NS.Sound.ac();
      NS.Net.host('start');
    });
    $('#btn-lobby-leave').addEventListener('click', () => NS.Net.leave());
    $('#btn-lobby-join').addEventListener('click', async () => {
      const r = await NS.Net.join(settings.netName.trim() || 'Player');
      if (r.error) toast(r.error);
    });
    $('#lobby-seats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kick]');
      if (b) NS.Net.host('removeSeat', +b.dataset.kick);
    });
    $('#btn-rules-setup').addEventListener('click', () => NS.UI.openRules());
    $('#btn-rules').addEventListener('click', () => NS.UI.openRules());
    $('#btn-sound').addEventListener('click', () => {
      NS.Sound.muted = !NS.Sound.muted;
      renderSoundBtn();
    });
    $('#btn-quit').addEventListener('click', () => {
      if (NS.Net.active) {
        const msg = NS.Net.mySeat >= 0 ? 'Leave the network table? A bot will take over your seat.' : 'Stop watching this table?';
        if (window.confirm(msg)) NS.Net.leave();
      } else if (window.confirm('Quit this game and return to the menu?')) Main.toSetup();
    });
  }

  function renderSoundBtn() {
    const b = $('#btn-sound');
    b.innerHTML = NS.Sound.muted ? NS.ICONS.soundOff : NS.ICONS.soundOn;
    b.classList.toggle('off', NS.Sound.muted);
  }

  function applyPrefs() {
    const qs = new URLSearchParams(location.search);
    NS.UI.speed = qs.has('speed') ? Math.max(0.01, +qs.get('speed') || 1) : SPEEDS[settings.speed] || 1;
    NS.UI.showOdds = settings.odds;
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 4000);
  }

  function renderLobby(d) {
    const me = d.youSeat;
    const addrs = d.addresses && d.addresses.length ? d.addresses : [];
    const here = location.origin;
    const isLocal = /\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(here);
    const shareList = addrs.length ? addrs : isLocal ? [] : [here];
    $('#lobby-share').innerHTML = shareList.length
      ? `<span>Friends on the same Wi-Fi / hotspot open:</span>` + shareList.map((a) => `<b class="addr">${esc(a)}</b>`).join('')
      : '<span>Connect this computer to the Wi-Fi / hotspot so friends can join.</span>';
    $('#lobby-seats').innerHTML = d.seats.length
      ? d.seats
          .map(
            (s) => `
      <div class="seat lobby-seat ${s.online ? '' : 'offline'}" style="--pc:${s.color}">
        <div class="avatar">${esc(s.name.slice(0, 1).toUpperCase())}</div>
        <div class="ls-name">${esc(s.name)}
          ${s.id === me ? '<span class="tag you">YOU</span>' : ''}
          ${s.host ? '<span class="tag host">HOST</span>' : ''}
          ${s.isBot ? '<span class="tag bot">BOT</span>' : s.online ? '' : '<span class="tag away">AWAY</span>'}
        </div>
        ${d.isHost && s.id !== me ? `<button class="icon-btn sm" type="button" data-kick="${s.id}" title="Remove from table" aria-label="Remove ${esc(s.name)}">✕</button>` : '<span></span>'}
      </div>`
          )
          .join('')
      : '<p class="lobby-status">Nobody is seated yet.</p>';

    $('#lobby-host').hidden = !d.isHost;
    if (d.isHost) {
      seg($('#lobby-target'), [[100, '100'], [200, '200'], [300, '300']], d.target, (v) => NS.Net.host('target', v));
      $('#btn-add-bot').disabled = d.seats.length >= 5;
    }
    const start = $('#btn-lobby-start');
    start.hidden = !d.isHost;
    start.disabled = d.seats.length < 2;
    $('#btn-lobby-join').hidden = me >= 0 || !d.canJoin;
    let status;
    if (me < 0) status = d.canJoin ? 'You are watching. Take a seat to play.' : 'You are watching — a game is running or the table is full.';
    else if (d.isHost) status = d.seats.length < 2 ? 'Add a bot or wait for a friend to join.' : `Goal: ${d.target} points. Start when everyone is in.`;
    else status = `Goal: ${d.target} points. Waiting for the host to start…`;
    $('#lobby-status').textContent = status;
  }

  let lastConfig = null;

  function startGame(config) {
    if (!config) {
      const used = new Set();
      config = {
        target: settings.target,
        players: settings.seats.slice(0, settings.count).map((s, i) => {
          let name = (s.name || '').trim() || (s.bot ? BOT_NAMES[i] : `Player ${i + 1}`);
          while (used.has(name.toLowerCase())) name += '′';
          used.add(name.toLowerCase());
          return { name, isBot: s.bot, color: COLORS[i] };
        }),
      };
    }
    lastConfig = config;
    if (NS.Net.active) NS.Net.disconnect();
    NS.UI.abort();
    applyPrefs();
    const game = new NS.Game(config, NS.UI);
    NS.currentGame = game;
    game.run();
  }

  const Main = {
    renderLobby,
    toast,
    showScreen(id) {
      $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
      window.scrollTo(0, 0);
    },
    rematch() {
      startGame(lastConfig);
    },
    toSetup() {
      NS.UI.abort();
      NS.currentGame = null;
      renderSetup();
      Main.showScreen('setup');
    },
  };
  NS.Main = Main;

  document.addEventListener('DOMContentLoaded', async () => {
    NS.FX.init();
    NS.UI.init();
    NS.Net.init();
    let hadSettings = false;
    try {
      hadSettings = !!localStorage.getItem(STORE);
    } catch (e) {
      /* ignore */
    }
    renderSetup();
    wireSetup();
    renderSoundBtn();
    netInfo = await NS.Net.probe();
    if (netInfo && !hadSettings) settings.mode = 'net'; // served by our server: default to network play
    renderMode();
    // Reloaded the page while at a network table? Re-join automatically.
    if (netInfo && NS.Net.wasJoined() && settings.netName.trim()) {
      applyPrefs();
      NS.Net.join(settings.netName.trim());
    }
  });
})();
