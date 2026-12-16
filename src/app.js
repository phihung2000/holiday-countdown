(function (global) {
  const VN = global.VNCountdown;
  const { convertSolar2Lunar, getCanChiYear } = VN.lunar;
  const { getSortedUpcomingHolidays } = VN.holidays;
  const HolidayParticleEngine = VN.HolidayParticleEngine;
  const db = VN.db;
  const cloud = VN.cloud;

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
        './src/cloud.js',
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
      this.groupFilterId = null;
      this.currentUser = null;
      this.groups = [];
      this.customRecords = [];
      this.holidays = [];
      this.activeId = null;
      this.focusMode = false;
      this.enteredNativeFullscreen = false;
      this.shownIosHint = false;
      this.prevDigits = { days: null, hours: null, minutes: null, seconds: null };
      this.celebratedForId = null;
      this.authMode = 'login';
      this.pendingJoinCode = this.readJoinCodeFromUrl();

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
      this.groupFilterBarEl = document.getElementById('group-filter-bar');

      this.focusBtn = document.getElementById('focus-btn');
      this.focusIconEl = document.getElementById('focus-icon');
      this.focusLabelEl = document.getElementById('focus-label');

      // Account & Group buttons
      this.accountBtn = document.getElementById('account-btn');
      this.accountLabelEl = document.getElementById('account-label');
      this.localPendingBadgeEl = document.getElementById('local-pending-badge');
      this.groupBtn = document.getElementById('group-btn');
      this.groupCountBadgeEl = document.getElementById('group-count-badge');

      // Custom Event Modal elements
      this.modalEl = document.getElementById('custom-modal');
      this.customModalSubEl = document.getElementById('custom-modal-sub');
      this.formEl = document.getElementById('custom-event-form');
      this.evNameInput = document.getElementById('ev-name');
      this.evTaglineInput = document.getElementById('ev-tagline');
      this.evDateInput = document.getElementById('ev-date');
      this.evTimeInput = document.getElementById('ev-time');
      this.evGroupWrapEl = document.getElementById('ev-group-wrap');
      this.evGroupSelect = document.getElementById('ev-group');
      this.evSubmitBtn = document.getElementById('ev-submit-btn');
      this.formErrorEl = document.getElementById('form-error');

      // Auth Modal elements
      this.authModalEl = document.getElementById('auth-modal');
      this.authGuestViewEl = document.getElementById('auth-guest-view');
      this.authUserViewEl = document.getElementById('auth-user-view');
      this.authFormEl = document.getElementById('auth-form');
      this.authUsernameInput = document.getElementById('auth-username');
      this.authPasswordInput = document.getElementById('auth-password');
      this.authSubmitBtn = document.getElementById('auth-submit-btn');
      this.authErrorEl = document.getElementById('auth-error');
      this.accountSummaryNameEl = document.getElementById('account-summary-name');
      this.statPersonalCountEl = document.getElementById('stat-personal-count');
      this.statGroupCountEl = document.getElementById('stat-group-count');
      this.syncTargetSelect = document.getElementById('sync-target-select');
      this.syncLocalBtn = document.getElementById('sync-local-btn');
      this.syncLocalDescEl = document.getElementById('sync-local-desc');
      this.syncLocalMsgEl = document.getElementById('sync-local-msg');

      // Group Modal elements
      this.groupModalEl = document.getElementById('group-modal');
      this.joinGroupForm = document.getElementById('join-group-form');
      this.joinCodeInput = document.getElementById('join-code-input');
      this.createGroupForm = document.getElementById('create-group-form');
      this.createGroupInput = document.getElementById('create-group-input');
      this.groupErrorEl = document.getElementById('group-error');
      this.groupSuccessEl = document.getElementById('group-success');
      this.groupListEl = document.getElementById('group-list');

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
        isBusyFn: () =>
          !this.modalEl.classList.contains('hidden') ||
          !this.authModalEl.classList.contains('hidden') ||
          !this.groupModalEl.classList.contains('hidden'),
        onUpdating: () => {
          const toast = document.getElementById('update-toast');
          if (toast) toast.classList.remove('hidden');
        },
      });

      this.init();
    }

    readJoinCodeFromUrl() {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = (params.get('join') || '').trim().toUpperCase();
        return code || null;
      } catch (_) {
        return null;
      }
    }

    clearJoinCodeFromUrl() {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('join')) {
          url.searchParams.delete('join');
          window.history.replaceState({}, '', url.toString());
        }
      } catch (_) {
        // ignore
      }
    }

    showToast(message) {
      const el = document.getElementById('app-toast');
      if (!el) return;
      el.textContent = message;
      el.classList.remove('hidden');
      clearTimeout(this.appToastTimer);
      this.appToastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
    }

    async init() {
      this.updateTodayBanner();
      await this.loadEventsInitial();
      this.refreshHolidayList();

      if (this.holidays.length > 0) {
        this.selectHoliday(this.holidays[0].id);
      }

      this.bindEvents();
      this.particles.start();
      this.updater.start();

      // Handle ?join=CODE invite link automatically
      if (this.pendingJoinCode) {
        if (this.currentUser) {
          await this.autoJoinPendingCode();
        } else {
          this.openAuthModal('login', 'Đăng nhập hoặc đăng ký nhanh để tham gia nhóm được mời');
        }
      }

      // Periodically sync cloud events & groups so group updates appear across devices
      setInterval(() => this.syncCloudQuietly(), 25000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.syncCloudQuietly();
      });

      this.tick();
      setInterval(() => this.tick(), 250);
    }

    async getLocalDeviceEvents() {
      const idbEvents = await db.getAllCustomEvents().catch(() => []);
      const seen = new Set(
        idbEvents.map((e) => `${String(e.name).toLowerCase()}__${Number(e.targetTimestamp)}`)
      );
      const merged = [...idbEvents];

      // Also scan localStorage in case any legacy custom event arrays were stored there
      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (!k || k === 'vn_holiday_session_token') continue;
          const raw = window.localStorage.getItem(k);
          if (!raw || raw[0] !== '[') continue;
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) continue;
          for (const item of parsed) {
            if (
              item &&
              typeof item.name === 'string' &&
              Number.isFinite(Number(item.targetTimestamp))
            ) {
              const sig = `${item.name.trim().toLowerCase()}__${Math.trunc(
                Number(item.targetTimestamp)
              )}`;
              if (!seen.has(sig)) {
                seen.add(sig);
                merged.push(item);
              }
            }
          }
        }
      } catch (_) {
        // Ignore localStorage parsing errors
      }
      return merged;
    }

    async clearLocalIndexedDbEvents(events) {
      for (const ev of events) {
        if (ev && ev.id && String(ev.id).startsWith('custom-')) {
          await db.deleteCustomEvent(ev.id).catch(() => {});
        }
      }
    }

    async loadEventsInitial() {
      const localEvents = await this.getLocalDeviceEvents();

      if (cloud.hasSession()) {
        try {
          let syncData = await cloud.sync();
          if (syncData) {
            if (localEvents.length > 0) {
              const res = await cloud.importLocalEvents(localEvents, null);
              await this.clearLocalIndexedDbEvents(localEvents);
              syncData = res;
              if (res.importedCount > 0) {
                this.showToast(
                  `☁️ Đã tự động đồng bộ ${res.importedCount} ngày từ trình duyệt lên tài khoản!`
                );
              }
            }
            this.applyCloudSync(syncData);
            return;
          }
        } catch (err) {
          console.warn('Cloud sync failed, falling back to local cache:', err);
        }
      }

      this.currentUser = null;
      this.groups = [];
      this.customRecords = localEvents;
      this.updateAccountUI();
    }

    async syncCloudQuietly() {
      if (!this.currentUser || !cloud.hasSession()) return;
      try {
        const syncData = await cloud.sync();
        if (syncData) {
          this.applyCloudSync(syncData);
          this.refreshHolidayList();
          if (this.activeId && this.holidays.some((h) => h.id === this.activeId)) {
            this.updateStripActiveState();
          }
        } else {
          // Session expired
          this.currentUser = null;
          this.groups = [];
          this.customRecords = await db.getAllCustomEvents().catch(() => []);
          this.updateAccountUI();
          this.refreshHolidayList();
        }
      } catch (_) {
        // Ignore transient offline errors
      }
    }

    applyCloudSync(syncData) {
      this.currentUser = syncData.user || null;
      this.groups = syncData.groups || [];
      this.customRecords = syncData.events || [];
      this.updateAccountUI();
      this.renderGroupModalList();
    }

    async updateAccountUI() {
      if (this.currentUser) {
        this.accountBtn.classList.add('is-logged-in');
        this.accountLabelEl.textContent = this.currentUser.username;
        this.localPendingBadgeEl.classList.add('hidden');
        this.accountSummaryNameEl.textContent = `@${this.currentUser.username}`;
        const personalCount = this.customRecords.filter((e) => !e.groupId).length;
        this.statPersonalCountEl.textContent = String(personalCount);
        this.statGroupCountEl.textContent = String(this.groups.length);
        this.customModalSubEl.textContent =
          'Lưu lên Supabase — đăng nhập ở mọi thiết bị hoặc chia sẻ vào nhóm đều thấy';

        if (this.groups.length > 0) {
          this.groupCountBadgeEl.textContent = String(this.groups.length);
          this.groupCountBadgeEl.classList.remove('hidden');
        } else {
          this.groupCountBadgeEl.classList.add('hidden');
        }

        // Update sync target dropdown in Account Modal
        if (this.syncTargetSelect) {
          const prevSyncVal = this.syncTargetSelect.value;
          this.syncTargetSelect.innerHTML =
            '<option value="">Đồng bộ từ máy → Cá nhân</option>';
          this.groups.forEach((g) => {
            const opt = document.createElement('option');
            opt.value = String(g.id);
            opt.textContent = `📤 Đưa ngày của tôi → Nhóm: ${g.name}`;
            this.syncTargetSelect.appendChild(opt);
          });
          if ([...this.syncTargetSelect.options].some((o) => o.value === prevSyncVal)) {
            this.syncTargetSelect.value = prevSyncVal;
          }
        }

        if (this.syncLocalDescEl) {
          const localPending = await db.getAllCustomEvents().catch(() => []);
          this.syncLocalDescEl.textContent =
            localPending.length > 0
              ? `Phát hiện ${localPending.length} ngày lưu tạm trên trình duyệt này. Bấm Đồng bộ để lưu lên Cloud hoặc chia sẻ vào nhóm.`
              : `Đang có ${personalCount} ngày cá nhân trên tài khoản. Bạn có thể kiểm tra lại bộ nhớ máy hoặc đẩy ngày cá nhân vào nhóm bên dưới.`;
        }
      } else {
        this.accountBtn.classList.remove('is-logged-in');
        this.accountLabelEl.textContent = 'Đăng nhập';
        this.groupCountBadgeEl.classList.add('hidden');
        const localCount = (this.customRecords || []).length;
        if (localCount > 0) {
          this.localPendingBadgeEl.textContent = String(localCount);
          this.localPendingBadgeEl.classList.remove('hidden');
          this.customModalSubEl.textContent = `Đang có ${localCount} ngày lưu trên máy này. Đăng nhập để đồng bộ lên mọi thiết bị & nhóm`;
        } else {
          this.localPendingBadgeEl.classList.add('hidden');
          this.customModalSubEl.textContent =
            'Đang lưu tạm trên thiết bị này. Đăng nhập để đồng bộ mọi thiết bị & chia sẻ nhóm';
        }
      }

      // Sync scope dropdown inside Add Event modal
      if (this.evGroupSelect) {
        const prevVal = this.evGroupSelect.value;
        this.evGroupSelect.innerHTML = '<option value="">Chỉ mình tôi (Cá nhân)</option>';
        if (this.currentUser && this.groups.length > 0) {
          this.groups.forEach((g) => {
            const opt = document.createElement('option');
            opt.value = String(g.id);
            opt.textContent = `👥 Nhóm: ${g.name}`;
            this.evGroupSelect.appendChild(opt);
          });
          this.evGroupWrapEl.classList.remove('hidden');
          if ([...this.evGroupSelect.options].some((o) => o.value === prevVal)) {
            this.evGroupSelect.value = prevVal;
          }
        } else if (this.currentUser) {
          this.evGroupWrapEl.classList.remove('hidden');
        } else {
          this.evGroupWrapEl.classList.add('hidden');
        }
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
      if (
        this.groupFilterId !== null &&
        !this.groups.some((g) => g.id === this.groupFilterId)
      ) {
        this.groupFilterId = null;
      }
      this.holidays = getSortedUpcomingHolidays(
        now,
        this.filter,
        this.customRecords,
        this.groupFilterId
      );
      this.renderGroupFilterBar();
      this.renderHolidayStrip();
    }

    renderGroupFilterBar() {
      if (this.filter !== 'group' || !this.currentUser || this.groups.length === 0) {
        this.groupFilterBarEl.classList.add('hidden');
        this.groupFilterBarEl.innerHTML = '';
        return;
      }

      this.groupFilterBarEl.classList.remove('hidden');
      this.groupFilterBarEl.innerHTML = '';

      const allChip = document.createElement('button');
      allChip.type = 'button';
      allChip.className = `group-chip${this.groupFilterId === null ? ' active' : ''}`;
      allChip.textContent = 'Tất cả nhóm';
      allChip.addEventListener('click', () => {
        this.groupFilterId = null;
        this.refreshHolidayList();
      });
      this.groupFilterBarEl.appendChild(allChip);

      this.groups.forEach((g) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `group-chip${this.groupFilterId === g.id ? ' active' : ''}`;
        chip.textContent = `👥 ${g.name}`;
        chip.addEventListener('click', () => {
          this.groupFilterId = g.id;
          this.refreshHolidayList();
        });
        this.groupFilterBarEl.appendChild(chip);
      });
    }

    getActiveHoliday() {
      const inCurrent = this.holidays.find((h) => h.id === this.activeId);
      if (inCurrent) return inCurrent;
      if (this.holidays.length > 0) return this.holidays[0];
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

      if (this.holidays.length === 0 && (this.filter === 'custom' || this.filter === 'group')) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'strip-empty';

        if (this.filter === 'group') {
          if (!this.currentUser) {
            emptyCard.innerHTML = `
              <p>Đăng nhập để tạo nhóm hoặc nhập mã mời xem ngày lễ của nhóm.</p>
              <button type="button" class="btn-primary empty-login-btn">👤 Đăng nhập ngay</button>
            `;
            emptyCard
              .querySelector('.empty-login-btn')
              .addEventListener('click', () => this.openAuthModal('login'));
          } else if (this.groups.length === 0) {
            emptyCard.innerHTML = `
              <p>Bạn chưa tham gia nhóm nào. Tạo nhóm mới hoặc nhập mã mời từ bạn bè!</p>
              <button type="button" class="btn-primary empty-group-btn">👥 Mở quản lý nhóm</button>
            `;
            emptyCard
              .querySelector('.empty-group-btn')
              .addEventListener('click', () => this.openGroupModal());
          } else {
            emptyCard.innerHTML = `
              <p>Nhóm chưa có ngày đếm ngược nào. Hãy thêm ngày đầu tiên cho nhóm!</p>
              <button type="button" class="btn-primary empty-add-btn">➕ Thêm ngày cho nhóm</button>
            `;
            emptyCard
              .querySelector('.empty-add-btn')
              .addEventListener('click', () => this.openModal(this.groupFilterId || this.groups[0]?.id));
          }
        } else {
          emptyCard.innerHTML = `
            <p>Bạn chưa thêm ngày đếm ngược cá nhân nào.</p>
            <button type="button" class="btn-primary empty-add-btn">➕ Thêm ngày đầu tiên</button>
          `;
          emptyCard
            .querySelector('.empty-add-btn')
            .addEventListener('click', () => this.openModal());
        }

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

        let subLine;
        if (h.isCustom) {
          if (h.groupId) {
            subLine = `${h.solarText} • 👥 ${h.groupName} (@${h.authorName})`;
          } else if (h.isCloud) {
            subLine = `${h.solarText} • ☁️ Cá nhân`;
          } else {
            subLine = `${h.solarText} • Thiết bị này`;
          }
        } else {
          subLine = `${h.solarText} • ${
            h.type === 'lunar' ? `${pad2(h.day)}/${pad2(h.month)} ÂL` : 'Dương lịch'
          }`;
        }

        const showDelete = h.isCustom && h.canDelete;

        card.innerHTML = `
          <div class="holiday-item-top">
            <span class="holiday-item-emoji">${h.emoji}</span>
            <div class="holiday-item-badges">
              <span class="holiday-item-days">${badgeText}</span>
              ${
                showDelete
                  ? `<button type="button" class="delete-custom-btn" title="Xóa sự kiện này">✕</button>`
                  : ''
              }
            </div>
          </div>
          <div class="holiday-item-name"></div>
          <div class="holiday-item-date"></div>
        `;
        card.querySelector('.holiday-item-name').textContent = h.name;
        card.querySelector('.holiday-item-date').textContent = subLine;
        const delBtn = card.querySelector('.delete-custom-btn');
        if (delBtn) delBtn.setAttribute('aria-label', `Xóa ${h.name}`);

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

        if (delBtn) {
          delBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await this.removeCustomEvent(h);
          });
        }

        this.stripEl.appendChild(card);
      });
    }

    async removeCustomEvent(holidayItem) {
      if (holidayItem.isCloud && holidayItem.dbId && this.currentUser) {
        try {
          const syncData = await cloud.deleteEvent(holidayItem.dbId);
          this.applyCloudSync(syncData);
          this.showToast('🗑️ Đã xóa sự kiện khỏi đám mây');
        } catch (err) {
          this.showToast(`⚠️ ${err.message}`);
          return;
        }
      } else {
        try {
          await db.deleteCustomEvent(holidayItem.id);
        } catch (err) {
          console.error('Delete failed:', err);
        }
        this.customRecords = this.customRecords.filter((r) => r.id !== holidayItem.id);
      }

      const wasActive = this.activeId === holidayItem.id;
      this.refreshHolidayList();

      if (wasActive) {
        if (this.holidays.length > 0) {
          this.selectHoliday(this.holidays[0].id);
        } else {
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
        const ok = await requestAppFullscreen();
        this.enteredNativeFullscreen = ok || Boolean(getFullscreenElement());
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

    // ==================== CUSTOM EVENT MODAL ====================
    openModal(preselectGroupId = null) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const defaultDate = `${tomorrow.getFullYear()}-${pad2(tomorrow.getMonth() + 1)}-${pad2(
        tomorrow.getDate()
      )}`;

      this.formEl.reset();
      this.evDateInput.value = defaultDate;
      this.evTimeInput.value = '00:00';
      this.formErrorEl.classList.add('hidden');
      this.updateAccountUI();

      if (preselectGroupId && this.evGroupSelect) {
        this.evGroupSelect.value = String(preselectGroupId);
      } else if (this.filter === 'group' && this.groupFilterId && this.evGroupSelect) {
        this.evGroupSelect.value = String(this.groupFilterId);
      }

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
      const groupIdVal = this.evGroupSelect ? this.evGroupSelect.value : '';
      const groupId = groupIdVal ? Number(groupIdVal) : null;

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

      let createdId = null;

      if (this.currentUser) {
        this.evSubmitBtn.disabled = true;
        this.evSubmitBtn.textContent = 'Đang lưu...';
        try {
          const syncData = await cloud.createEvent({
            name,
            tagline,
            targetTimestamp: targetDate.getTime(),
            emoji: this.selectedEmoji,
            themeKey: this.selectedTheme,
            groupId,
          });
          this.applyCloudSync(syncData);
          createdId = syncData.createdId;
          this.showToast(
            groupId ? '👥 Đã thêm vào nhóm & đồng bộ!' : '☁️ Đã lưu lên tài khoản!'
          );
        } catch (err) {
          this.formErrorEl.textContent = err.message;
          this.formErrorEl.classList.remove('hidden');
          this.evSubmitBtn.disabled = false;
          this.evSubmitBtn.textContent = 'Lưu & Đếm ngược';
          return;
        }
        this.evSubmitBtn.disabled = false;
        this.evSubmitBtn.textContent = 'Lưu & Đếm ngược';
      } else {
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
        createdId = record.id;
        this.updateAccountUI();
      }

      if (this.filter === 'official') {
        this.setFilter('all');
      } else if (groupId && this.filter === 'custom') {
        this.setFilter('all');
      } else if (!groupId && this.filter === 'group') {
        this.setFilter('all');
      } else {
        this.refreshHolidayList();
      }

      this.closeModal();
      if (createdId) {
        this.selectHoliday(createdId);
      }
      this.sound.playChime();
      this.particles.startCelebration(3500);

      const activeCard = this.stripEl.querySelector(`[data-id="${createdId}"]`);
      if (activeCard) {
        activeCard.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }

    // ==================== AUTH MODAL ====================
    openAuthModal(mode = 'login', customSub = null) {
      this.authErrorEl.classList.add('hidden');
      if (this.syncLocalMsgEl) this.syncLocalMsgEl.classList.add('hidden');
      const subEl = document.getElementById('auth-modal-sub');
      if (this.currentUser) {
        this.authGuestViewEl.classList.add('hidden');
        this.authUserViewEl.classList.remove('hidden');
        document.getElementById('auth-modal-title').textContent = 'Tài khoản của bạn';
        subEl.textContent = 'Đang đồng bộ sự kiện & nhóm qua Supabase';
        this.updateAccountUI();
      } else {
        this.authGuestViewEl.classList.remove('hidden');
        this.authUserViewEl.classList.add('hidden');
        document.getElementById('auth-modal-title').textContent = 'Tài khoản đồng bộ';
        subEl.textContent =
          customSub ||
          'Đăng nhập trên mọi thiết bị để lưu ngày riêng & tham gia nhóm cùng bạn bè';
        this.setAuthMode(mode);
        this.authFormEl.reset();
        setTimeout(() => this.authUsernameInput.focus(), 60);
      }
      this.authModalEl.classList.remove('hidden');
    }

    closeAuthModal() {
      this.authModalEl.classList.add('hidden');
    }

    setAuthMode(mode) {
      this.authMode = mode;
      document.querySelectorAll('.auth-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.authMode === mode);
      });
      this.authSubmitBtn.textContent = mode === 'register' ? 'Đăng ký & Vào ngay' : 'Đăng nhập';
      this.authPasswordInput.setAttribute(
        'autocomplete',
        mode === 'register' ? 'new-password' : 'current-password'
      );
      this.authErrorEl.classList.add('hidden');
    }

    async handleAuthSubmit(e) {
      e.preventDefault();
      const username = this.authUsernameInput.value.trim();
      const password = this.authPasswordInput.value;

      if (!username || !password) {
        this.authErrorEl.textContent = 'Vui lòng nhập tên tài khoản và mật khẩu.';
        this.authErrorEl.classList.remove('hidden');
        return;
      }

      this.authSubmitBtn.disabled = true;
      this.authSubmitBtn.textContent = 'Đang xử lý...';
      this.authErrorEl.classList.add('hidden');

      try {
        let syncData =
          this.authMode === 'register'
            ? await cloud.register(username, password)
            : await cloud.login(username, password);

        // Migrate any existing local IndexedDB / localStorage events onto this cloud account
        const localEvents = await this.getLocalDeviceEvents();
        let importedCount = 0;
        if (localEvents.length > 0) {
          syncData = await cloud.importLocalEvents(localEvents, null);
          importedCount = syncData.importedCount || 0;
          await this.clearLocalIndexedDbEvents(localEvents);
        }

        this.applyCloudSync(syncData);
        this.refreshHolidayList();
        if (this.holidays.length > 0 && !this.holidays.some((h) => h.id === this.activeId)) {
          this.selectHoliday(this.holidays[0].id);
        }

        this.closeAuthModal();
        this.sound.playChime();
        this.showToast(
          importedCount > 0
            ? `👋 Xin chào @${this.currentUser.username}! Đã đồng bộ ${importedCount} ngày từ máy lên Cloud.`
            : `👋 Xin chào @${this.currentUser.username}! Đã đồng bộ dữ liệu.`
        );

        if (this.pendingJoinCode) {
          await this.autoJoinPendingCode();
        }
      } catch (err) {
        this.authErrorEl.textContent = err.message;
        this.authErrorEl.classList.remove('hidden');
      } finally {
        this.authSubmitBtn.disabled = false;
        this.setAuthMode(this.authMode);
      }
    }

    async handleLogout() {
      await cloud.logout();
      this.currentUser = null;
      this.groups = [];
      this.groupFilterId = null;
      this.customRecords = await db.getAllCustomEvents().catch(() => []);
      this.updateAccountUI();
      if (this.filter === 'group') {
        this.setFilter('all');
      } else {
        this.refreshHolidayList();
      }
      if (this.holidays.length > 0) {
        this.selectHoliday(this.holidays[0].id);
      }
      this.closeAuthModal();
      this.showToast('Đã đăng xuất tài khoản.');
    }

    // ==================== GROUPS MODAL ====================
    openGroupModal() {
      if (!this.currentUser) {
        this.openAuthModal('login', 'Đăng nhập trước để tạo hoặc tham gia nhóm chia sẻ');
        return;
      }
      this.groupErrorEl.classList.add('hidden');
      this.groupSuccessEl.classList.add('hidden');
      this.renderGroupModalList();
      this.groupModalEl.classList.remove('hidden');
    }

    closeGroupModal() {
      this.groupModalEl.classList.add('hidden');
    }

    async autoJoinPendingCode() {
      const code = this.pendingJoinCode;
      this.pendingJoinCode = null;
      this.clearJoinCodeFromUrl();
      if (!code || !this.currentUser) return;

      try {
        const syncData = await cloud.joinGroup(code);
        this.applyCloudSync(syncData);
        this.setFilter('group');
        this.groupFilterId = syncData.joinedGroupId || null;
        this.refreshHolidayList();
        const joinedGrp = this.groups.find((g) => g.id === syncData.joinedGroupId);
        this.showToast(
          joinedGrp
            ? `🎉 Đã tham gia nhóm "${joinedGrp.name}"!`
            : `🎉 Đã tham gia nhóm ${code}!`
        );
      } catch (err) {
        this.showToast(`⚠️ Không thể tham gia nhóm ${code}: ${err.message}`);
      }
    }

    renderGroupModalList() {
      if (!this.groupListEl) return;
      this.groupListEl.innerHTML = '';

      if (!this.groups || this.groups.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'group-empty';
        empty.textContent =
          'Bạn chưa có nhóm nào. Hãy tạo nhóm mới hoặc nhập mã mời từ bạn bè ở phía trên!';
        this.groupListEl.appendChild(empty);
        return;
      }

      this.groups.forEach((grp) => {
        const card = document.createElement('div');
        card.className = 'group-card';

        const top = document.createElement('div');
        top.className = 'group-card-top';

        const nameEl = document.createElement('div');
        nameEl.className = 'group-card-name';
        nameEl.textContent = `👥 ${grp.name} (${grp.memberCount} thành viên)`;

        const actions = document.createElement('div');
        actions.className = 'group-card-actions';

        const codeBtn = document.createElement('button');
        codeBtn.type = 'button';
        codeBtn.className = 'invite-pill';
        codeBtn.title = 'Bấm để copy mã mời';
        codeBtn.textContent = `Mã: ${grp.inviteCode}`;
        codeBtn.addEventListener('click', () => this.copyInviteCode(grp));

        const linkBtn = document.createElement('button');
        linkBtn.type = 'button';
        linkBtn.className = 'tiny-btn';
        linkBtn.textContent = '🔗 Copy link';
        linkBtn.addEventListener('click', () => this.copyInviteLink(grp));

        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'tiny-btn';
        viewBtn.textContent = '📅 Xem ngày';
        viewBtn.addEventListener('click', () => {
          this.groupFilterId = grp.id;
          this.setFilter('group');
          this.closeGroupModal();
        });

        const shareBtn = document.createElement('button');
        shareBtn.type = 'button';
        shareBtn.className = 'tiny-btn';
        shareBtn.title = 'Đồng bộ toàn bộ ngày cá nhân của bạn vào nhóm này';
        shareBtn.textContent = '📤 Đồng bộ vào nhóm';
        shareBtn.addEventListener('click', () => this.handleSharePersonalToGroup(grp));

        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button';
        leaveBtn.className = 'tiny-btn danger';
        leaveBtn.textContent = 'Rời nhóm';
        leaveBtn.addEventListener('click', () => this.handleLeaveGroup(grp));

        actions.append(codeBtn, linkBtn, viewBtn, shareBtn, leaveBtn);
        top.append(nameEl, actions);

        const membersRow = document.createElement('div');
        membersRow.className = 'group-members-row';
        (grp.members || []).forEach((m) => {
          const chip = document.createElement('span');
          chip.className = `member-chip${m.role === 'owner' ? ' is-owner' : ''}`;
          chip.textContent =
            m.role === 'owner' ? `👑 @${m.username}` : `@${m.username}`;
          membersRow.appendChild(chip);
        });

        card.append(top, membersRow);
        this.groupListEl.appendChild(card);
      });
    }

    async copyInviteCode(grp) {
      try {
        await navigator.clipboard.writeText(grp.inviteCode);
        this.groupSuccessEl.textContent = `Đã copy mã mời "${grp.inviteCode}" của nhóm ${grp.name}!`;
        this.groupSuccessEl.classList.remove('hidden');
        this.groupErrorEl.classList.add('hidden');
      } catch (_) {
        this.showToast(`Mã mời nhóm ${grp.name}: ${grp.inviteCode}`);
      }
    }

    async copyInviteLink(grp) {
      const link = `${window.location.origin}/?join=${grp.inviteCode}`;
      try {
        await navigator.clipboard.writeText(link);
        this.groupSuccessEl.textContent = `Đã copy link mời: ${link}`;
        this.groupSuccessEl.classList.remove('hidden');
        this.groupErrorEl.classList.add('hidden');
      } catch (_) {
        this.showToast(link);
      }
    }

    async handleCreateGroup(e) {
      e.preventDefault();
      const name = this.createGroupInput.value.trim();
      if (!name) return;

      this.groupErrorEl.classList.add('hidden');
      this.groupSuccessEl.classList.add('hidden');
      try {
        const syncData = await cloud.createGroup(name);
        this.applyCloudSync(syncData);
        this.refreshHolidayList();
        this.createGroupInput.value = '';
        const created = this.groups.find((g) => g.id === syncData.createdGroupId);
        this.groupSuccessEl.textContent = created
          ? `Đã tạo nhóm "${created.name}"! Mã mời: ${created.inviteCode}`
          : 'Đã tạo nhóm mới!';
        this.groupSuccessEl.classList.remove('hidden');
      } catch (err) {
        this.groupErrorEl.textContent = err.message;
        this.groupErrorEl.classList.remove('hidden');
      }
    }

    async handleJoinGroup(e) {
      e.preventDefault();
      const code = this.joinCodeInput.value.trim().toUpperCase();
      if (!code) return;

      this.groupErrorEl.classList.add('hidden');
      this.groupSuccessEl.classList.add('hidden');
      try {
        const syncData = await cloud.joinGroup(code);
        this.applyCloudSync(syncData);
        this.refreshHolidayList();
        this.joinCodeInput.value = '';
        const joined = this.groups.find((g) => g.id === syncData.joinedGroupId);
        this.groupSuccessEl.textContent = joined
          ? syncData.alreadyMember
            ? `Bạn đã ở trong nhóm "${joined.name}" rồi.`
            : `Đã tham gia nhóm "${joined.name}" thành công!`
          : 'Đã tham gia nhóm!';
        this.groupSuccessEl.classList.remove('hidden');
      } catch (err) {
        this.groupErrorEl.textContent = err.message;
        this.groupErrorEl.classList.remove('hidden');
      }
    }

    async handleLeaveGroup(grp) {
      this.groupErrorEl.classList.add('hidden');
      this.groupSuccessEl.classList.add('hidden');
      try {
        const syncData = await cloud.leaveGroup(grp.id);
        this.applyCloudSync(syncData);
        this.refreshHolidayList();
        if (this.holidays.length > 0 && !this.holidays.some((h) => h.id === this.activeId)) {
          this.selectHoliday(this.holidays[0].id);
        }
        this.groupSuccessEl.textContent = `Đã rời khỏi nhóm "${grp.name}".`;
        this.groupSuccessEl.classList.remove('hidden');
      } catch (err) {
        this.groupErrorEl.textContent = err.message;
        this.groupErrorEl.classList.remove('hidden');
      }
    }

    async handleSharePersonalToGroup(grp) {
      this.groupErrorEl.classList.add('hidden');
      this.groupSuccessEl.classList.add('hidden');
      try {
        // Also import any unsynced local device events directly into this group first
        const localEvents = await this.getLocalDeviceEvents();
        let localAdded = 0;
        if (localEvents.length > 0) {
          const imp = await cloud.importLocalEvents(localEvents, grp.id);
          localAdded = imp.importedCount || 0;
        }
        const syncData = await cloud.sharePersonalToGroup(grp.id);
        const totalShared = localAdded + (syncData.sharedCount || 0);
        this.applyCloudSync(syncData);
        this.refreshHolidayList();
        this.groupSuccessEl.textContent =
          totalShared > 0
            ? `Đã đồng bộ ${totalShared} ngày vào nhóm "${grp.name}" cho mọi thành viên cùng xem!`
            : `Tất cả ngày của bạn đã có trong nhóm "${grp.name}" rồi.`;
        this.groupSuccessEl.classList.remove('hidden');
      } catch (err) {
        this.groupErrorEl.textContent = err.message;
        this.groupErrorEl.classList.remove('hidden');
      }
    }

    async handleManualSync() {
      if (!this.currentUser) return;
      this.syncLocalMsgEl.classList.add('hidden');
      this.syncLocalBtn.disabled = true;
      this.syncLocalBtn.textContent = 'Đang đồng bộ...';

      try {
        const targetGroupVal = this.syncTargetSelect ? this.syncTargetSelect.value : '';
        const groupId = targetGroupVal ? Number(targetGroupVal) : null;
        const localEvents = await this.getLocalDeviceEvents();

        let totalAdded = 0;
        let syncData = null;

        if (localEvents.length > 0) {
          syncData = await cloud.importLocalEvents(localEvents, groupId);
          totalAdded += syncData.importedCount || 0;
          if (groupId === null) {
            await this.clearLocalIndexedDbEvents(localEvents);
          }
        }

        if (groupId !== null) {
          syncData = await cloud.sharePersonalToGroup(groupId);
          totalAdded += syncData.sharedCount || 0;
        } else if (!syncData) {
          syncData = await cloud.sync();
        }

        if (syncData) {
          this.applyCloudSync(syncData);
          this.refreshHolidayList();
        }

        const targetLabel = groupId
          ? this.groups.find((g) => g.id === groupId)?.name || 'nhóm'
          : 'tài khoản cá nhân';

        this.syncLocalMsgEl.textContent =
          totalAdded > 0
            ? `✅ Đã đồng bộ thêm ${totalAdded} ngày lên ${targetLabel}!`
            : `✅ Mọi ngày đều đã được đồng bộ đầy đủ với ${targetLabel}.`;
        this.syncLocalMsgEl.classList.remove('hidden');
      } catch (err) {
        this.showToast(`⚠️ ${err.message}`);
      } finally {
        this.syncLocalBtn.disabled = false;
        this.syncLocalBtn.textContent = 'Đồng bộ ngay';
      }
    }

    setFilter(nextFilter) {
      this.filter = nextFilter;
      if (nextFilter !== 'group') {
        this.groupFilterId = null;
      }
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

      const onFullscreenChange = () => {
        if (!getFullscreenElement() && this.focusMode && this.enteredNativeFullscreen) {
          this.enteredNativeFullscreen = false;
          this.toggleFocusMode(false);
        }
      };
      document.addEventListener('fullscreenchange', onFullscreenChange);
      document.addEventListener('webkitfullscreenchange', onFullscreenChange);

      // Custom Event Modal controls
      document.getElementById('add-event-btn').addEventListener('click', () => this.openModal());
      document.getElementById('modal-close-btn').addEventListener('click', () => this.closeModal());
      document.getElementById('modal-cancel-btn').addEventListener('click', () => this.closeModal());
      this.modalEl.addEventListener('click', (e) => {
        if (e.target === this.modalEl) this.closeModal();
      });

      // Auth Modal controls
      this.accountBtn.addEventListener('click', () => this.openAuthModal('login'));
      document.getElementById('auth-close-btn').addEventListener('click', () => this.closeAuthModal());
      document.getElementById('auth-cancel-btn').addEventListener('click', () => this.closeAuthModal());
      this.authModalEl.addEventListener('click', (e) => {
        if (e.target === this.authModalEl) this.closeAuthModal();
      });
      document.querySelectorAll('.auth-tab').forEach((tab) => {
        tab.addEventListener('click', () => this.setAuthMode(tab.dataset.authMode));
      });
      document.getElementById('pw-toggle-btn').addEventListener('click', () => {
        const isPw = this.authPasswordInput.type === 'password';
        this.authPasswordInput.type = isPw ? 'text' : 'password';
      });
      this.authFormEl.addEventListener('submit', (e) => this.handleAuthSubmit(e));
      document.getElementById('logout-btn').addEventListener('click', () => this.handleLogout());
      document.getElementById('open-groups-from-auth').addEventListener('click', () => {
        this.closeAuthModal();
        this.openGroupModal();
      });
      if (this.syncLocalBtn) {
        this.syncLocalBtn.addEventListener('click', () => this.handleManualSync());
      }

      // Group Modal controls
      this.groupBtn.addEventListener('click', () => this.openGroupModal());
      document.getElementById('group-close-btn').addEventListener('click', () => this.closeGroupModal());
      this.groupModalEl.addEventListener('click', (e) => {
        if (e.target === this.groupModalEl) this.closeGroupModal();
      });
      this.createGroupForm.addEventListener('submit', (e) => this.handleCreateGroup(e));
      this.joinGroupForm.addEventListener('submit', (e) => this.handleJoinGroup(e));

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

      // Escape key closes modals or exits focus mode
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (!this.authModalEl.classList.contains('hidden')) {
            this.closeAuthModal();
          } else if (!this.groupModalEl.classList.contains('hidden')) {
            this.closeGroupModal();
          } else if (!this.modalEl.classList.contains('hidden')) {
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
            'button, .insight-panel, .holiday-strip, .time-card, .modal-card, .group-filter-bar'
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
