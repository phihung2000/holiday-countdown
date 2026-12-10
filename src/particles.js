/**
 * Interactive 60fps Canvas Particle Engine for Vietnamese Holidays
 * Supports Tet blossoms, fireworks, sky lanterns, petals, snow, gold dust, and click bursts.
 */

(function (global) {
  const VN = (global.VNCountdown = global.VNCountdown || {});

  class HolidayParticleEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'tet';
    this.accent = '#ffb703';
    this.accent2 = '#ff4d6d';
    this.celebrating = false;
    this.reducedMotion = false;

    this.particles = [];
    this.rockets = [];
    this.sparks = [];
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.rafId = null;
    this.lastTime = 0;
    this.fireworkTimer = 0;

    this.pointer = { x: -9999, y: -9999, active: false };

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);

    window.addEventListener('resize', this.resize);
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.particles.length === 0) {
      this.seedParticles();
    }
  }

  setTheme({ mode, accent, accent2 }) {
    const modeChanged = this.mode !== mode;
    this.mode = mode || 'tet';
    this.accent = accent || '#ffb703';
    this.accent2 = accent2 || '#ff4d6d';
    if (modeChanged) {
      this.particles = [];
      this.seedParticles();
    }
  }

  setReducedMotion(val) {
    this.reducedMotion = val;
  }

  setPointer(x, y, active = true) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
  }

  seedParticles() {
    const area = this.width * this.height;
    const baseCount = Math.min(85, Math.max(32, Math.floor(area / 22000)));
    for (let i = 0; i < baseCount; i++) {
      this.particles.push(this.createAmbientParticle(true));
    }
  }

  createAmbientParticle(randomY = false) {
    const w = this.width || 1200;
    const h = this.height || 800;

    if (this.mode === 'lanterns') {
      return {
        kind: 'lantern',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : h + 40,
        vx: (Math.random() - 0.5) * 0.25,
        vy: -(0.35 + Math.random() * 0.55),
        size: 10 + Math.random() * 16,
        alpha: 0.35 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random() > 0.3 ? 38 + Math.random() * 14 : 12 + Math.random() * 15,
      };
    }

    if (this.mode === 'tet' || this.mode === 'petals') {
      const isTet = this.mode === 'tet';
      const isApricot = isTet && Math.random() > 0.48;
      return {
        kind: 'petal',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -20,
        vx: -0.4 + Math.random() * 0.9,
        vy: 0.55 + Math.random() * 1.15,
        size: 5 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.04,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.015 + Math.random() * 0.025,
        alpha: 0.45 + Math.random() * 0.45,
        color: isApricot
          ? Math.random() > 0.5
            ? '#ffd166'
            : '#ffb703'
          : Math.random() > 0.5
          ? '#ff758f'
          : '#ffb3c1',
      };
    }

    if (this.mode === 'snow') {
      return {
        kind: 'snow',
        x: Math.random() * w,
        y: randomY ? Math.random() * h : -15,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 0.45 + Math.random() * 1.1,
        size: 1.5 + Math.random() * 3.5,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.3 + Math.random() * 0.6,
      };
    }

    // stars, fireworks, gold-dust
    return {
      kind: 'sparkle',
      x: Math.random() * w,
      y: randomY ? Math.random() * h : h + 15,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -(0.2 + Math.random() * 0.55),
      size: 1.2 + Math.random() * 2.6,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.02 + Math.random() * 0.04,
      alpha: 0.25 + Math.random() * 0.65,
      color: Math.random() > 0.35 ? this.accent : this.accent2,
    };
  }

  launchRocket(targetX, targetY) {
    const startX = this.width * (0.2 + Math.random() * 0.6);
    const startY = this.height + 10;
    const tx = targetX ?? this.width * (0.15 + Math.random() * 0.7);
    const ty = targetY ?? this.height * (0.14 + Math.random() * 0.36);

    const dx = tx - startX;
    const dy = ty - startY;
    const frames = 34 + Math.random() * 16;

    const palette = [this.accent, this.accent2, '#ffffff', '#ffd166', '#64dfdf', '#ff758f'];
    const color = palette[Math.floor(Math.random() * palette.length)];

    this.rockets.push({
      x: startX,
      y: startY,
      vx: dx / frames,
      vy: dy / frames,
      life: 0,
      maxLife: frames,
      color,
      trail: [],
    });
  }

  triggerBurst(x, y, count = 48) {
    const palette = [this.accent, this.accent2, '#ffffff', '#ffd166', '#9bf6ff', '#ff758f'];
    const baseColor = palette[Math.floor(Math.random() * palette.length)];

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 1.8 + Math.random() * 5.2;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.014 + Math.random() * 0.014,
        size: 1.6 + Math.random() * 2.5,
        color: Math.random() > 0.35 ? baseColor : palette[Math.floor(Math.random() * palette.length)],
        gravity: 0.055,
      });
    }
  }

  startCelebration(durationMs = 7000) {
    this.celebrating = true;
    // Instant multi-burst
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        this.launchRocket(
          this.width * (0.15 + Math.random() * 0.7),
          this.height * (0.15 + Math.random() * 0.35)
        );
      }, i * 220);
    }
    clearTimeout(this.celebTimer);
    this.celebTimer = setTimeout(() => {
      this.celebrating = false;
    }, durationMs);
  }

  start() {
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  loop(now) {
    const dt = Math.min(32, now - this.lastTime) / 16.667;
    this.lastTime = now;

    this.ctx.clearRect(0, 0, this.width, this.height);

    if (!this.reducedMotion) {
      this.updateAndDrawParticles(dt, now);
      this.updateAndDrawFireworks(dt);
    }

    this.rafId = requestAnimationFrame(this.loop);
  }

  updateAndDrawParticles(dt, now) {
    const ctx = this.ctx;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];

      // Subtle pointer repulsion
      if (this.pointer.active) {
        const dx = p.x - this.pointer.x;
        const dy = p.y - this.pointer.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 16000 && distSq > 1) {
          const force = (1 - Math.sqrt(distSq) / 126) * 0.6 * dt;
          p.x += (dx / Math.sqrt(distSq)) * force * 2;
          p.y += (dy / Math.sqrt(distSq)) * force * 2;
        }
      }

      if (p.kind === 'petal') {
        p.swayPhase += p.swaySpeed * dt;
        p.x += (p.vx + Math.sin(p.swayPhase) * 0.65) * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;

        if (p.y > this.height + 25 || p.x < -30 || p.x > this.width + 30) {
          this.particles[i] = this.createAmbientParticle(false);
          continue;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.65 + 0.35 * Math.sin(p.swayPhase * 1.4));
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.4, p.size * 0.8, p.size * 0.7, 0, p.size);
        ctx.bezierCurveTo(-p.size * 0.8, p.size * 0.7, -p.size * 0.9, -p.size * 0.4, 0, -p.size);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'lantern') {
        p.phase += 0.02 * dt;
        p.x += (p.vx + Math.sin(p.phase) * 0.2) * dt;
        p.y += p.vy * dt;

        if (p.y < -50) {
          this.particles[i] = this.createAmbientParticle(false);
          continue;
        }

        const flicker = 0.88 + 0.12 * Math.sin(now * 0.005 + p.phase);
        const r = p.size;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalAlpha = p.alpha * flicker;

        // Soft outer aura
        const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.2);
        grad.addColorStop(0, `hsla(${p.hue}, 100%, 72%, 0.55)`);
        grad.addColorStop(0.5, `hsla(${p.hue}, 95%, 55%, 0.18)`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Lantern body
        ctx.fillStyle = `hsla(${p.hue}, 95%, 64%, 0.85)`;
        ctx.beginPath();
        ctx.roundRect(-r * 0.45, -r * 0.55, r * 0.9, r * 1.1, r * 0.28);
        ctx.fill();

        // Inner bright flame
        ctx.fillStyle = 'rgba(255, 250, 220, 0.9)';
        ctx.beginPath();
        ctx.arc(0, r * 0.25, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'snow') {
        p.phase += 0.02 * dt;
        p.x += (p.vx + Math.sin(p.phase) * 0.35) * dt;
        p.y += p.vy * dt;

        if (p.y > this.height + 20) {
          this.particles[i] = this.createAmbientParticle(false);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // sparkle / gold-dust
        p.phase += p.twinkleSpeed * dt;
        p.x += (p.vx + Math.sin(p.phase * 0.7) * 0.15) * dt;
        p.y += p.vy * dt;

        if (p.y < -20) {
          this.particles[i] = this.createAmbientParticle(false);
          continue;
        }

        const twinkle = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(p.phase));
        ctx.save();
        ctx.globalAlpha = p.alpha * twinkle;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  updateAndDrawFireworks(dt) {
    const ctx = this.ctx;

    // Auto-launch rockets periodically in fireworks mode or celebration mode
    const interval = this.celebrating ? 28 : this.mode === 'fireworks' ? 85 : this.mode === 'tet' ? 160 : 999999;
    this.fireworkTimer += dt;
    if (this.fireworkTimer >= interval) {
      this.fireworkTimer = 0;
      this.launchRocket();
    }

    // Rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 8) r.trail.shift();

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.life += dt;

      ctx.save();
      for (let t = 0; t < r.trail.length; t++) {
        const pt = r.trail[t];
        ctx.globalAlpha = (t / r.trail.length) * 0.7;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (r.life >= r.maxLife) {
        this.triggerBurst(r.x, r.y, this.celebrating ? 64 : 42);
        this.rockets.splice(i, 1);
      }
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.vx *= 0.985;
      s.vy = s.vy * 0.985 + s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.alpha -= s.decay * dt;

      if (s.alpha <= 0.02) {
        this.sparks.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

  VN.HolidayParticleEngine = HolidayParticleEngine;
})(window);
