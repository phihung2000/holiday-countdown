(function (global) {
  const VN = global.VNCountdown;
  const { convertSolar2Lunar, getCanChiYear } = VN.lunar;
  const { getSortedUpcomingHolidays } = VN.holidays;
  const HolidayParticleEngine = VN.HolidayParticleEngine;
  const db = VN.db;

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

  function getFullscreenElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  async function requestAppFullscreen() {
    const el = document.documentElement;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' });
        return true;
      }
      if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
        return true;
      }
      if (el.msRequestFullscreen) {
        el.msRequestFullscreen();
        return true;
      }
    } catch (_) {
      // Some mobile browsers (e.g. iOS Safari tabs) restrict Fullscreen API
    }
    return false;
  }

  async function exitAppFullscreen() {
    try {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    } catch (_) {
      // Ignore if already exited
    }
  }

  function isIOS() {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function isStandaloneMode() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  class AutoUpdater {
    constructor({ isBusyFn, onUpdating }) {
      this.isBusyFn = isBusyFn;
      this.onUpdating = onUpdating;
      this.baselineSig = null;
      this.lastCheckedAt = 0;
      this.pendingReload = false;
      this.files = [
        './index.html',
        './src/style.css',
        './src/app.js',
        './src/holidays.js',
        './src/db.js',
        './src/particles.js',
      ];
    }

    async fetchSignature() {
      const parts = await Promise.all(
        this.files.map(async (url) => {
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          return hashString(text);
        })
      );
      return parts.join('-');
    }

    async check(force = false) {
      if (!window.location.protocol.startsWith('http')) return;
      if (this.pendingReload) return;

      const now = Date.now();
      if (!force && now - this.lastCheckedAt < 5000) return;
      this.lastCheckedAt = now;

      try {
        const sig = await this.fetchSignature();
        if (!this.baselineSig) {
          this.baselineSig = sig;
          return;
        }
        if (sig !== this.baselineSig) {
          this.triggerUpdate();
        }
      } catch (_) {
        // Ignore transient network errors
      }
    }

    triggerUpdate() {
      this.pendingReload = true;
      if (this.onUpdating) this.onUpdating();

      const tryReload = () => {
        if (this.isBusyFn && this.isBusyFn()) {
          setTimeout(tryReload, 1000);
          return;
        }
        window.location.reload();
      };
      setTimeout(tryReload, 1100);
    }

    start() {
      if (!window.location.protocol.startsWith('http')) return;
      setTimeout(() => this.check(true), 1500);
      setInterval(() => this.check(false), 30000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.check(false);
      });
      window.addEventListener('focus', () => this.check(false));
    }
  }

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
      this.customRecords = [];
      this.holidays = [];
      this.activeId = null;
      this.focusMode = false;
      this.enteredNativeFullscreen = false;
      this.shownIosHint = false;
      this.prevDigits = { days: null, hours: null, minutes: null, seconds: null };
      this.celebratedForId = null;

      // Selected modal options
      this.selectedEmoji = '🎂';
      this.selectedTheme = 'gold';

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

      this.focusBtn = document.getElementById('focus-btn');
      this.focusIconEl = document.getElementById('focus-icon');
      this.focusLabelEl = document.getElementById('focus-label');

      // Modal elements
      this.modalEl = document.getElementById('custom-modal');
      this.formEl = document.getElementById('custom-event-form');
      this.evNameInput = document.getElementById('ev-name');
      this.evTaglineInput = document.getElementById('ev-tagline');
      this.evDateInput = document.getElementById('ev-date');
      this.evTimeInput = document.getElementById('ev-time');
      this.formErrorEl = document.getElementById('form-error');

      this.digitEls = {
        days: document.getElementById('val-days'),
        hours: document.getElementById('val-hours'),
        minutes: document.getElementById('val-minutes'),
        seconds: document.getElementById('val-seconds'),
      };
      this.secondsCardEl = document.querySelector('.is-seconds');

      this.particles = new HolidayParticleEngine(document.getElementById('particle-canvas'));
      this.sound = new SoundFX();
      this.updater = new AutoUpdater({
        isBusyFn: () => !this.modalEl.classList.contains('hidden'),
        onUpdating: () => {
          const toast = document.getElementById('update-toast');
          if (toast) toast.classList.remove('hidden');
        },
      });

      this.init();
    }

    async init() {
      this.updateTodayBanner();
      await this.loadCustomEvents();
      this.refreshHolidayList();

      if (this.holidays.length > 0) {
        this.selectHoliday(this.holidays[0].id);
      }

      this.bindEvents();
      this.particles.start();
      this.updater.start();

      this.tick();
      setInterval(() => this.tick(), 250);
    }

    async loadCustomEvents() {
      try {
        this.customRecords = await db.getAllCustomEvents();
      } catch (err) {
        console.warn('IndexedDB unavailable:', err);
        this.customRecords = [];
      }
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
      this.holidays = getSortedUpcomingHolidays(now, this.filter, this.customRecords);
      this.renderHolidayStrip();
    }

    getActiveHoliday() {
      const inCurrent = this.holidays.find((h) => h.id === this.activeId);
      if (inCurrent) return inCurrent;
      if (this.holidays.length > 0) return this.holidays[0];
      // Fallback if user selected "Của bạn" filter while empty
      const all = getSortedUpcomingHolidays(new Date(), 'all', this.customRecords);
      return all.find((h) => h.id === this.activeId) || all[0];
    }

    selectHoliday(id) {
      this.activeId = id;
      const holiday = this.getActiveHoliday();
      if (!holiday) return;

      const root = document.documentElement;
      root.style.setProperty('--accent', holiday.theme.accent);
      root.style.setProperty('--accent2', holiday.theme.accent2);
      root.style.setProperty('--glow', holiday.theme.glow);
      root.style.setProperty('--bg1', holiday.theme.bg1);
      root.style.setProperty('--bg2', holiday.theme.bg2);
      root.style.setProperty('--bg3', holiday.theme.bg3);
      root.style.setProperty('--digit-color', holiday.theme.digitColor || '#ffe082');
      root.style.setProperty('--digit-grad', holiday.theme.digitGrad);

      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) themeMeta.setAttribute('content', holiday.theme.bg1);

      this.particles.setTheme({
        mode: holiday.particleMode,
        accent: holiday.theme.accent,
        accent2: holiday.theme.accent2,
      });

      this.categoryEl.textContent = holiday.category;
      this.solarDateEl.textContent = holiday.isCustom
        ? `Ngày đích: ${holiday.solarText}`
        : `Dương lịch: ${holiday.solarText}`;
      this.lunarDateEl.textContent = holiday.lunarText;
      this.emojiEl.textContent = holiday.emoji;
      this.nameEl.textContent = holiday.name;
      this.taglineEl.textContent = holiday.tagline;
      this.descEl.textContent = holiday.description;
      this.celebWishEl.textContent = holiday.wish;

      this.prevDigits = { days: null, hours: null, minutes: null, seconds: null };
      this.updateStripActiveState();
      this.tick(true);
    }

    renderHolidayStrip() {
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

      this.stripEl.innerHTML = '';

      if (this.holidays.length === 0 && this.filter === 'custom') {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'strip-empty';
        emptyCard.innerHTML = `
          <p>Bạn chưa thêm ngày đếm ngược riêng nào.</p>
          <button type="button" class="btn-primary empty-add-btn">➕ Thêm ngày đầu tiên</button>
        `;
        emptyCard.querySelector('.empty-add-btn').addEventListener('click', () => this.openModal());
        this.stripEl.appendChild(emptyCard);
        return;
      }

      this.holidays.forEach((h, idx) => {
        const targetDayStart = new Date(
          h.targetDate.getFullYear(),
          h.targetDate.getMonth(),
          h.targetDate.getDate()
        ).getTime();
        const diffDays = Math.round((targetDayStart - todayStart) / 86400000);

        let badgeText;
        if (h.isPast) {
          badgeText = 'Đã qua';
        } else if (diffDays === 0) {
          badgeText = 'Hôm nay!';
        } else {
          badgeText = `Còn ${diffDays} ngày`;
        }

        const card = document.createElement('div');
        card.className = `holiday-item${h.id === this.activeId ? ' active' : ''}${
          h.isCustom ? ' is-custom' : ''
        }${h.isPast ? ' is-past' : ''}`;
        card.dataset.id = h.id;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.style.animationDelay = `${Math.min(idx * 40, 320)}ms`;

        const subLine = h.isCustom
          ? `${h.solarText} • Của bạn`
          : `${h.solarText} • ${h.type === 'lunar' ? `${pad2(h.day)}/${pad2(h.month)} ÂL` : 'Dương lịch'}`;

        card.innerHTML = `
          <div class="holiday-item-top">
            <span class="holiday-item-emoji">${h.emoji}</span>
            <div class="holiday-item-badges">
              <span class="holiday-item-days">${badgeText}</span>
              ${
                h.isCustom
                  ? `<button type="button" class="delete-custom-btn" title="Xóa sự kiện này" aria-label="Xóa ${h.name}">✕</button>`
                  : ''
              }
            </div>
          </div>
          <div class="holiday-item-name"></div>
          <div class="holiday-item-date">${subLine}</div>
        `;
        card.querySelector('.holiday-item-name').textContent = h.name;

        const activate = () => {
          this.selectHoliday(h.id);
          this.sound.playChime();
          card.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        };

        card.addEventListener('click', (e) => {
          if (e.target.closest('.delete-custom-btn')) return;
          activate();
        });

        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });

        if (h.isCustom) {
          const delBtn = card.querySelector('.delete-custom-btn');
          delBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await this.removeCustomEvent(h.id);
          });
        }

        this.stripEl.appendChild(card);
      });
    }

    async removeCustomEvent(id) {
      try {
        await db.deleteCustomEvent(id);
      } catch (err) {
        console.error('Delete failed:', err);
      }
      this.customRecords = this.customRecords.filter((r) => r.id !== id);
      const wasActive = this.activeId === id;
      this.refreshHolidayList();

      if (wasActive) {
        if (this.holidays.length > 0) {
          this.selectHoliday(this.holidays[0].id);
        } else {
          // Switch back to all if custom filter is now empty
          const fallback = getSortedUpcomingHolidays(new Date(), 'all', this.customRecords);
          if (fallback[0]) this.selectHoliday(fallback[0].id);
        }
      }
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
        this.animateDigit('days', '00');
        this.animateDigit('hours', '00');
        this.animateDigit('minutes', '00');
        this.animateDigit('seconds', '00');
        this.celebBannerEl.classList.remove('hidden');
        this.progressPctEl.textContent = '100%';
        this.progressFillEl.style.width = '100%';

        if (!holiday.isPast && this.celebratedForId !== holiday.id) {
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

      const cycleTotal = Math.max(1, holiday.targetDate.getTime() - holiday.prevDate.getTime());
      const elapsed = now.getTime() - holiday.prevDate.getTime();
      const pct = Math.max(0, Math.min(100, (elapsed / cycleTotal) * 100));
      this.progressPctEl.textContent = `${pct.toFixed(2)}%`;
      this.progressFillEl.style.width = `${pct.toFixed(2)}%`;
    }

    async toggleFocusMode(forceState) {
      this.focusMode = typeof forceState === 'boolean' ? forceState : !this.focusMode;
      document.body.classList.toggle('focus-mode', this.focusMode);
      this.focusBtn.setAttribute('aria-pressed', String(this.focusMode));
      this.focusIconEl.textContent = this.focusMode ? '👁️' : '🎯';
      this.focusBtn.setAttribute('aria-label', this.focusMode ? 'Hiện đầy đủ' : 'Tập trung toàn màn hình');
      this.focusBtn.setAttribute('title', this.focusMode ? 'Hiện đầy đủ' : 'Tập trung toàn màn hình');

      if (this.focusMode) {
        // Attempt true browser fullscreen (hides URL bar & tabs on Desktop/Android)
        const ok = await requestAppFullscreen();
        this.enteredNativeFullscreen = ok || Boolean(getFullscreenElement());
        // Gently nudge mobile browser address bar to collapse if Fullscreen API is unavailable
        if (!this.enteredNativeFullscreen) {
          window.scrollTo(0, 1);
          if (isIOS() && !isStandaloneMode() && !this.shownIosHint) {
            this.shownIosHint = true;
            const iosToast = document.getElementById('ios-hint-toast');
            if (iosToast) {
              iosToast.classList.remove('hidden');
              clearTimeout(this.iosToastTimer);
              this.iosToastTimer = setTimeout(() => iosToast.classList.add('hidden'), 6500);
            }
          }
        }
      } else {
        this.enteredNativeFullscreen = false;
        const iosToast = document.getElementById('ios-hint-toast');
        if (iosToast) iosToast.classList.add('hidden');
        if (getFullscreenElement()) {
          await exitAppFullscreen();
        }
      }
    }

    openModal() {
      // Default date to tomorrow
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const defaultDate = `${tomorrow.getFullYear()}-${pad2(tomorrow.getMonth() + 1)}-${pad2(
        tomorrow.getDate()
      )}`;

      this.formEl.reset();
      this.evDateInput.value = defaultDate;
      this.evTimeInput.value = '00:00';
      this.formErrorEl.classList.add('hidden');
      this.modalEl.classList.remove('hidden');
      setTimeout(() => this.evNameInput.focus(), 60);
    }

    closeModal() {
      this.modalEl.classList.add('hidden');
    }

    async handleCreateEvent(e) {
      e.preventDefault();
      const name = this.evNameInput.value.trim();
      const tagline = this.evTaglineInput.value.trim();
      const dateVal = this.evDateInput.value;
      const timeVal = this.evTimeInput.value || '00:00';

      if (!name || !dateVal) {
        this.formErrorEl.textContent = 'Vui lòng nhập đầy đủ tên sự kiện và ngày đích.';
        this.formErrorEl.classList.remove('hidden');
        return;
      }

      const [year, month, day] = dateVal.split('-').map(Number);
      const [hour, minute] = timeVal.split(':').map(Number);
      const targetDate = new Date(year, month - 1, day, hour || 0, minute || 0, 0, 0);

      if (Number.isNaN(targetDate.getTime())) {
        this.formErrorEl.textContent = 'Ngày hoặc giờ không hợp lệ.';
        this.formErrorEl.classList.remove('hidden');
        return;
      }

      const record = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        tagline,
        targetTimestamp: targetDate.getTime(),
        emoji: this.selectedEmoji,
        themeKey: this.selectedTheme,
        createdAt: Date.now(),
      };

      try {
        await db.addCustomEvent(record);
      } catch (err) {
        this.formErrorEl.textContent = `Không thể lưu vào IndexedDB: ${err.message}`;
        this.formErrorEl.classList.remove('hidden');
        return;
      }

      this.customRecords.push(record);
      // If user is currently on "official" filter, switch to "all" so their new item appears in chronological order
      if (this.filter === 'official') {
        this.setFilter('all');
      } else {
        this.refreshHolidayList();
      }

      this.closeModal();
      this.selectHoliday(record.id);
      this.sound.playChime();
      this.particles.startCelebration(3500);

      const activeCard = this.stripEl.querySelector(`[data-id="${record.id}"]`);
      if (activeCard) {
        activeCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }

    setFilter(nextFilter) {
      this.filter = nextFilter;
      document.querySelectorAll('.pill-btn').forEach((btn) => {
        const isMatch = btn.dataset.filter === nextFilter;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-selected', String(isMatch));
      });
      this.refreshHolidayList();
      if (this.holidays.length > 0 && !this.holidays.some((h) => h.id === this.activeId)) {
        this.selectHoliday(this.holidays[0].id);
      } else {
        this.updateStripActiveState();
      }
    }

    bindEvents() {
      // Filter pills
      document.querySelectorAll('.pill-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setFilter(btn.dataset.filter);
        });
      });

      // Focus mode toggle
      this.focusBtn.addEventListener('click', () => {
        this.toggleFocusMode();
      });

      const iosToastEl = document.getElementById('ios-hint-toast');
      if (iosToastEl) {
        iosToastEl.addEventListener('click', () => iosToastEl.classList.add('hidden'));
      }

      // Sync Focus Mode if user exits native fullscreen via Esc or OS gesture
      const onFullscreenChange = () => {
        if (!getFullscreenElement() && this.focusMode && this.enteredNativeFullscreen) {
          this.enteredNativeFullscreen = false;
          this.toggleFocusMode(false);
        }
      };
      document.addEventListener('fullscreenchange', onFullscreenChange);
      document.addEventListener('webkitfullscreenchange', onFullscreenChange);

      // Modal controls
      document.getElementById('add-event-btn').addEventListener('click', () => this.openModal());
      document.getElementById('modal-close-btn').addEventListener('click', () => this.closeModal());
      document.getElementById('modal-cancel-btn').addEventListener('click', () => this.closeModal());
      this.modalEl.addEventListener('click', (e) => {
        if (e.target === this.modalEl) this.closeModal();
      });

      // Emoji & theme pickers
      document.querySelectorAll('.emoji-opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.emoji-opt').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.selectedEmoji = btn.dataset.emoji;
        });
      });

      document.querySelectorAll('.theme-opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.theme-opt').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.selectedTheme = btn.dataset.theme;
        });
      });

      this.formEl.addEventListener('submit', (e) => this.handleCreateEvent(e));

      // Escape key closes modal or exits focus mode
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (!this.modalEl.classList.contains('hidden')) {
            this.closeModal();
          } else if (this.focusMode) {
            this.toggleFocusMode(false);
          }
        }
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

      // Pointer tracking + click anywhere to burst fireworks
      window.addEventListener('pointermove', (e) => {
        this.particles.setPointer(e.clientX, e.clientY, true);
      });

      window.addEventListener('pointerleave', () => {
        this.particles.setPointer(-9999, -9999, false);
      });

      document.addEventListener('click', (e) => {
        if (
          e.target.closest(
            'button, .insight-panel, .holiday-strip, .time-card, .modal-card'
          )
        ) {
          return;
        }
        this.particles.triggerBurst(e.clientX, e.clientY, 44);
      });

      // Subtle 3D tilt on desktop pointer devices only
      if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        document.querySelectorAll('.time-card').forEach((card) => {
          card.addEventListener('pointermove', (e) => {
            const rect = card.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width - 0.5;
            const y = (e.clientY - rect.top) / rect.height - 0.5;
            card.style.transform = `translateY(-6px) rotateX(${(-y * 10).toFixed(
              2
            )}deg) rotateY(${(x * 10).toFixed(2)}deg)`;
          });
          card.addEventListener('pointerleave', () => {
            card.style.transform = '';
          });
        });
      }
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    new CountdownApp();
  });
})(window);
