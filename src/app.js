(function (global) {
  const VN = global.VNCountdown;
  const { convertSolar2Lunar, getCanChiYear } = VN.lunar;
  const { getSortedUpcomingHolidays } = VN.holidays;
  const HolidayParticleEngine = VN.HolidayParticleEngine;

const WEEKDAYS_VI = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Gentle Web Audio API Synthesizer (no external audio files needed)
class SoundFX {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled && !this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.enabled;
  }

  playTick() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  playChime() {
    if (!this.enabled || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }
}

class CountdownApp {
  constructor() {
    this.filter = 'all';
    this.holidays = [];
    this.activeId = null;
    this.prevDigits = { days: null, hours: null, minutes: null, seconds: null };
    this.celebratedForId = null;

    // DOM elements
    this.todayLabelEl = document.getElementById('today-date-label');
    this.categoryEl = document.getElementById('holiday-category');
    this.solarDateEl = document.getElementById('holiday-solar-date');
    this.lunarDateEl = document.getElementById('holiday-lunar-date');
    this.emojiEl = document.getElementById('holiday-emoji');
    this.nameEl = document.getElementById('holiday-name');
    this.taglineEl = document.getElementById('holiday-tagline');
    this.descEl = document.getElementById('holiday-desc');
    this.progressPctEl = document.getElementById('progress-pct');
    this.progressFillEl = document.getElementById('progress-fill');
    this.celebBannerEl = document.getElementById('celebration-banner');
    this.celebWishEl = document.getElementById('celebration-wish');
    this.stripEl = document.getElementById('holiday-strip');

    this.digitEls = {
      days: document.getElementById('val-days'),
      hours: document.getElementById('val-hours'),
      minutes: document.getElementById('val-minutes'),
      seconds: document.getElementById('val-seconds'),
    };
    this.secondsCardEl = document.querySelector('.is-seconds');

    this.particles = new HolidayParticleEngine(document.getElementById('particle-canvas'));
    this.sound = new SoundFX();

    this.init();
  }

  init() {
    this.updateTodayBanner();
    this.refreshHolidayList();

    // Select nearest upcoming holiday by default
    if (this.holidays.length > 0) {
      this.selectHoliday(this.holidays[0].id);
    }

    this.bindEvents();
    this.particles.start();

    // Start precise countdown ticker synced close to second boundary
    this.tick();
    setInterval(() => this.tick(), 250);
  }

  updateTodayBanner() {
    const now = new Date();
    const weekday = WEEKDAYS_VI[now.getDay()];
    const [lDay, lMonth, lYear] = convertSolar2Lunar(
      now.getDate(),
      now.getMonth() + 1,
      now.getFullYear()
    );
    const canChi = getCanChiYear(lYear);
    this.todayLabelEl.textContent = `Hôm nay: ${weekday}, ${pad2(now.getDate())}/${pad2(
      now.getMonth() + 1
    )}/${now.getFullYear()} • ${pad2(lDay)}/${pad2(lMonth)} Âm lịch (${canChi.name})`;
  }

  refreshHolidayList() {
    const now = new Date();
    this.holidays = getSortedUpcomingHolidays(now, this.filter);
    this.renderHolidayStrip();
  }

  getActiveHoliday() {
    return this.holidays.find((h) => h.id === this.activeId) || this.holidays[0];
  }

  selectHoliday(id) {
    this.activeId = id;
    const holiday = this.getActiveHoliday();
    if (!holiday) return;

    // Apply CSS theme variables smoothly
    const root = document.documentElement;
    root.style.setProperty('--accent', holiday.theme.accent);
    root.style.setProperty('--accent2', holiday.theme.accent2);
    root.style.setProperty('--glow', holiday.theme.glow);
    root.style.setProperty('--bg1', holiday.theme.bg1);
    root.style.setProperty('--bg2', holiday.theme.bg2);
    root.style.setProperty('--bg3', holiday.theme.bg3);
    root.style.setProperty('--digit-color', holiday.theme.digitColor || '#ffe082');
    root.style.setProperty('--digit-grad', holiday.theme.digitGrad);

    // Update particle engine theme
    this.particles.setTheme({
      mode: holiday.particleMode,
      accent: holiday.theme.accent,
      accent2: holiday.theme.accent2,
    });

    // Update hero text
    this.categoryEl.textContent = holiday.category;
    this.solarDateEl.textContent = `Dương lịch: ${holiday.solarText}`;
    this.lunarDateEl.textContent = holiday.lunarText;
    this.emojiEl.textContent = holiday.emoji;
    this.nameEl.textContent = holiday.name;
    this.taglineEl.textContent = holiday.tagline;
    this.descEl.textContent = holiday.description;
    this.celebWishEl.textContent = holiday.wish;

    // Force digit re-pop on switch
    this.prevDigits = { days: null, hours: null, minutes: null, seconds: null };
    this.updateStripActiveState();
    this.tick(true);
  }

  renderHolidayStrip() {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    this.stripEl.innerHTML = '';
    this.holidays.forEach((h, idx) => {
      const diffDays = Math.round((h.targetDate.getTime() - todayStart) / 86400000);
      const badgeText = diffDays === 0 ? 'Hôm nay!' : `Còn ${diffDays} ngày`;

      const btn = document.createElement('button');
      btn.className = `holiday-item${h.id === this.activeId ? ' active' : ''}`;
      btn.dataset.id = h.id;
      btn.style.animationDelay = `${Math.min(idx * 45, 360)}ms`;
      btn.innerHTML = `
        <div class="holiday-item-top">
          <span class="holiday-item-emoji">${h.emoji}</span>
          <span class="holiday-item-days">${badgeText}</span>
        </div>
        <div class="holiday-item-name">${h.name}</div>
        <div class="holiday-item-date">${h.solarText} • ${
        h.type === 'lunar' ? `${pad2(h.day)}/${pad2(h.month)} ÂL` : 'Dương lịch'
      }</div>
      `;

      btn.addEventListener('click', () => {
        this.selectHoliday(h.id);
        this.sound.playChime();
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });

      this.stripEl.appendChild(btn);
    });
  }

  updateStripActiveState() {
    const items = this.stripEl.querySelectorAll('.holiday-item');
    items.forEach((el) => {
      el.classList.toggle('active', el.dataset.id === this.activeId);
    });
  }

  animateDigit(unit, valueStr) {
    const el = this.digitEls[unit];
    if (!el) return;
    if (this.prevDigits[unit] === valueStr) return;

    this.prevDigits[unit] = valueStr;
    el.textContent = valueStr;
    el.classList.remove('tick-pop');
    // Trigger reflow to restart CSS keyframe cleanly
    void el.offsetWidth;
    el.classList.add('tick-pop');

    if (unit === 'seconds') {
      this.secondsCardEl.classList.remove('pulsing');
      void this.secondsCardEl.offsetWidth;
      this.secondsCardEl.classList.add('pulsing');
      this.sound.playTick();
    }
  }

  tick(forceUpdate = false) {
    const holiday = this.getActiveHoliday();
    if (!holiday) return;

    const now = new Date();
    const diffMs = holiday.targetDate.getTime() - now.getTime();

    if (diffMs <= 0) {
      // It is currently the holiday!
      this.animateDigit('days', '00');
      this.animateDigit('hours', '00');
      this.animateDigit('minutes', '00');
      this.animateDigit('seconds', '00');
      this.celebBannerEl.classList.remove('hidden');
      this.progressPctEl.textContent = '100%';
      this.progressFillEl.style.width = '100%';

      if (this.celebratedForId !== holiday.id) {
        this.celebratedForId = holiday.id;
        this.particles.startCelebration(9000);
      }
      return;
    }

    this.celebBannerEl.classList.add('hidden');

    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;

    if (forceUpdate || this.prevDigits.seconds !== pad2(seconds)) {
      this.animateDigit('days', days >= 100 ? String(days) : pad2(days));
      this.animateDigit('hours', pad2(hours));
      this.animateDigit('minutes', pad2(minutes));
      this.animateDigit('seconds', pad2(seconds));
    }

    // Cycle progress bar
    const cycleTotal = holiday.targetDate.getTime() - holiday.prevDate.getTime();
    const elapsed = now.getTime() - holiday.prevDate.getTime();
    const pct = Math.max(0, Math.min(100, (elapsed / cycleTotal) * 100));
    this.progressPctEl.textContent = `${pct.toFixed(2)}%`;
    this.progressFillEl.style.width = `${pct.toFixed(2)}%`;
  }

  bindEvents() {
    // Filter pills
    document.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.pill-btn').forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');

        this.filter = btn.dataset.filter;
        this.refreshHolidayList();
        if (!this.holidays.some((h) => h.id === this.activeId) && this.holidays[0]) {
          this.selectHoliday(this.holidays[0].id);
        } else {
          this.updateStripActiveState();
        }
      });
    });

    // Celebrate fireworks button
    document.getElementById('celebrate-btn').addEventListener('click', () => {
      this.particles.startCelebration(6500);
      this.sound.playChime();
    });

    // Sound toggle
    const soundBtn = document.getElementById('sound-btn');
    const soundIcon = document.getElementById('sound-icon');
    soundBtn.addEventListener('click', () => {
      const on = this.sound.toggle();
      soundIcon.textContent = on ? '🔊' : '🔇';
      soundBtn.setAttribute('aria-pressed', String(on));
      if (on) this.sound.playChime();
    });

    // Pointer tracking for subtle particle interaction + click anywhere to burst fireworks
    window.addEventListener('pointermove', (e) => {
      this.particles.setPointer(e.clientX, e.clientY, true);
    });

    window.addEventListener('pointerleave', () => {
      this.particles.setPointer(-9999, -9999, false);
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('button, .insight-panel, .holiday-strip, .time-card')) return;
      this.particles.triggerBurst(e.clientX, e.clientY, 44);
    });

    // Subtle 3D tilt on countdown cards
    document.querySelectorAll('.time-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `translateY(-6px) rotateX(${(-y * 10).toFixed(2)}deg) rotateY(${(
          x * 10
        ).toFixed(2)}deg)`;
      });
      card.addEventListener('pointerleave', () => {
        card.style.transform = '';
      });
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new CountdownApp();
});
})(window);
