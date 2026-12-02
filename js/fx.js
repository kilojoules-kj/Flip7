/* Nova Streak — canvas effects: animated starfield background + particle bursts. */
(function () {
  'use strict';
  const NS = (window.NS = window.NS || {});
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function starPath(ctx, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
  }

  const FX = {
    particles: [],
    running: false,

    init() {
      this.canvas = document.getElementById('fx');
      this.ctx = this.canvas.getContext('2d');
      this.bg = document.getElementById('starfield');
      this.bctx = this.bg.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.initStars();
      requestAnimationFrame((t) => this.bgLoop(t));
    },

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.dpr = dpr;
      this.w = window.innerWidth;
      this.h = window.innerHeight;
      for (const c of [this.canvas, this.bg]) {
        c.width = this.w * dpr;
        c.height = this.h * dpr;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.stars) this.initStars();
    },

    // ---------- background ----------
    initStars() {
      const count = Math.round((this.w * this.h) / 5000);
      this.stars = Array.from({ length: count }, () => ({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        z: Math.random() * 0.8 + 0.2,
        tw: Math.random() * Math.PI * 2,
        hue: [210, 230, 260, 40, 0][Math.floor(Math.random() * 5)],
      }));
      this.shooting = null;
    },

    bgLoop(t) {
      requestAnimationFrame((tt) => this.bgLoop(tt));
      if (document.hidden) return;
      if (this._lastBg && t - this._lastBg < 33) return; // ~30fps is plenty
      const dt = this._lastBg ? Math.min(t - this._lastBg, 100) : 16;
      this._lastBg = t;
      const c = this.bctx;
      c.clearRect(0, 0, this.w, this.h);
      for (const s of this.stars) {
        if (!reduced) {
          s.x -= s.z * 0.012 * dt;
          if (s.x < -2) s.x = this.w + 2;
          s.tw += 0.002 * dt;
        }
        const a = 0.35 + 0.65 * Math.abs(Math.sin(s.tw)) * s.z;
        c.fillStyle = `hsla(${s.hue}, 80%, ${s.hue === 0 ? 95 : 85}%, ${a})`;
        const r = s.z * 1.4;
        c.fillRect(s.x, s.y, r, r);
      }
      if (reduced) return;
      if (!this.shooting && Math.random() < 0.004) {
        this.shooting = { x: Math.random() * this.w * 0.8 + this.w * 0.2, y: Math.random() * this.h * 0.4, life: 1 };
      }
      if (this.shooting) {
        const s = this.shooting;
        s.x -= 0.9 * dt;
        s.y += 0.35 * dt;
        s.life -= 0.0016 * dt;
        const g = c.createLinearGradient(s.x, s.y, s.x + 120, s.y - 46);
        g.addColorStop(0, `rgba(255,255,255,${s.life})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.strokeStyle = g;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(s.x, s.y);
        c.lineTo(s.x + 120, s.y - 46);
        c.stroke();
        if (s.life <= 0) this.shooting = null;
      }
    },

    // ---------- particles ----------
    burst(x, y, o = {}) {
      const {
        count = 40,
        colors = ['#ffd166', '#ffffff', '#f472b6'],
        speed = 6,
        gravity = 0.12,
        life = 70,
        size = 6,
        shape = 'star',
        spread = Math.PI * 2,
        angle = 0,
      } = o;
      const n = reduced ? Math.ceil(count / 4) : count;
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.35 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          g: gravity,
          life: life * (0.6 + Math.random() * 0.6),
          max: life,
          size: size * (0.5 + Math.random() * 0.8),
          color: colors[Math.floor(Math.random() * colors.length)],
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 0.3,
          shape,
        });
      }
      this.start();
    },

    burstAt(el, o) {
      const r = el.getBoundingClientRect();
      this.burst(r.left + r.width / 2, r.top + r.height / 2, o);
    },

    confetti(count = 160) {
      const n = reduced ? 30 : count;
      const colors = ['#ffd166', '#f472b6', '#38bdf8', '#a3e635', '#c084fc', '#ffffff'];
      for (let i = 0; i < n; i++) {
        this.particles.push({
          x: Math.random() * this.w,
          y: -20 - Math.random() * this.h * 0.5,
          vx: (Math.random() - 0.5) * 2,
          vy: 2 + Math.random() * 3,
          g: 0.03,
          life: 220 + Math.random() * 80,
          max: 300,
          size: 5 + Math.random() * 6,
          color: colors[Math.floor(Math.random() * colors.length)],
          rot: Math.random() * 6,
          vr: (Math.random() - 0.5) * 0.25,
          shape: Math.random() < 0.5 ? 'star' : 'rect',
        });
      }
      this.start();
    },

    clear() {
      this.particles = [];
    },

    start() {
      if (this.running) return;
      this.running = true;
      const step = () => {
        const c = this.ctx;
        c.clearRect(0, 0, this.w, this.h);
        const ps = this.particles;
        for (let i = ps.length - 1; i >= 0; i--) {
          const p = ps[i];
          p.vy += p.g;
          p.vx *= 0.985;
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vr;
          p.life--;
          if (p.life <= 0 || p.y > this.h + 40) {
            ps.splice(i, 1);
            continue;
          }
          c.save();
          c.globalAlpha = Math.min(1, p.life / 30);
          c.translate(p.x, p.y);
          c.rotate(p.rot);
          c.fillStyle = p.color;
          if (p.shape === 'star') {
            starPath(c, p.size);
            c.fill();
          } else if (p.shape === 'rect') {
            c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          } else {
            c.beginPath();
            c.arc(0, 0, p.size / 2, 0, Math.PI * 2);
            c.fill();
          }
          c.restore();
        }
        if (ps.length) requestAnimationFrame(step);
        else {
          this.running = false;
          c.clearRect(0, 0, this.w, this.h);
        }
      };
      requestAnimationFrame(step);
    },
  };

  NS.FX = FX;
})();
