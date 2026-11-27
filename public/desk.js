(() => {
  'use strict';

  const state = {
    user: null,
    permissions: null,
    tenant: null,
    backendMode: 'local-dev',
    activeTab: 'home',
    selectedDayFilter: null,
    events: [],
    selectedEventId: null,
    selectedFunctionId: null,
    fnSubTab: 'menu',
    eventDetail: null,
    eventFilter: 'all',
    eventSearch: '',
    eventViewMode: 'list', // 'list' | 'calendar'
    calendarMonth: new Date(),
    dishes: [],
    categories: [],
    packages: [],
    approvals: [],
    dashboard: null,
    librarySubTab: 'dishes',
    dishCategoryFilter: 'All',
    dishSearch: '',
    readerResult: null,
    tabCache: { kitchen: null, accounts: null, settings: null }
  };

  function resetTabCache() {
    state.tabCache = { kitchen: null, accounts: null, settings: null };
  }

  let refreshPromise = null;
  let lastKeepAliveAt = 0;

  async function refreshSessionOnce() {
    if (!refreshPromise) {
      refreshPromise = fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin'
      })
        .then((res) => {
          if (res.ok) lastKeepAliveAt = Date.now();
          return res.ok;
        })
        .catch(() => false)
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  function triggerActivityKeepAlive() {
    if (!state.user) return;
    if (Date.now() - lastKeepAliveAt < 5 * 60 * 1000) return;
    lastKeepAliveAt = Date.now();
    refreshSessionOnce();
  }

  ['click', 'keydown', 'mousemove', 'touchstart'].forEach((evt) => {
    window.addEventListener(evt, triggerActivityKeepAlive, { passive: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') triggerActivityKeepAlive();
  });

  const MENU_THEMES = [
    { id: 'letterhead', name: 'Letterhead Classic', cls: 'theme-letterhead' },
    { id: 'royal', name: 'Royal Gold', cls: 'theme-royal' },
    { id: 'banana', name: 'Banana Leaf', cls: 'theme-banana' },
    { id: 'rani', name: 'Rani Pink', cls: 'theme-rani' },
    { id: 'photogrid', name: 'Photo Grid', cls: 'theme-photogrid' },
    { id: 'ivory', name: 'Ivory Heritage', cls: 'theme-ivory' },
    { id: 'palace', name: 'Palace Arch', cls: 'theme-palace' },
    { id: 'marigold', name: 'Festive Marigold', cls: 'theme-marigold' },
    { id: 'slate', name: 'Modern Slate', cls: 'theme-slate' }
  ];

  const $ = (id) => document.getElementById(id);

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function api(url, opts = {}) {
    const isForm = opts.body instanceof FormData;
    const { _retried, ...fetchOpts } = opts;
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: isForm ? {} : { 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) },
      ...fetchOpts,
      body: isForm ? fetchOpts.body : fetchOpts.body ? JSON.stringify(fetchOpts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && state.user && url !== '/api/auth/refresh' && !_retried) {
        const refreshed = await refreshSessionOnce();
        if (refreshed) {
          return api(url, { ...opts, _retried: true });
        }
        state.user = null;
        resetTabCache();
        showAuthView('Session timed out. Please sign in again.');
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    const method = (fetchOpts.method || 'GET').toUpperCase();
    if (method !== 'GET' && url !== '/api/auth/refresh') {
      state.tabCache.kitchen = null;
      state.tabCache.accounts = null;
      if (url.includes('/staff') || url.includes('/settings') || url.includes('/sessions') || url.includes('/change-pin')) {
        state.tabCache.settings = null;
      }
    }
    return data;
  }

  function showAuthAlert(msg, isOk = false) {
    const el = $('auth-alert');
    el.textContent = msg;
    el.className = `alert ${isOk ? 'alert-ok' : 'alert-error'}`;
    el.classList.remove('hidden');
  }

  function clearAuthAlert() {
    $('auth-alert').classList.add('hidden');
  }

  function openModal(title, html) {
    $('modal-title').textContent = title;
    $('modal-body').innerHTML = html;
    $('desk-modal').classList.remove('hidden');
  }

  function closeModal() {
    $('desk-modal').classList.add('hidden');
    $('modal-body').innerHTML = '';
  }

  $('modal-close').addEventListener('click', closeModal);
  $('desk-modal').addEventListener('click', (e) => {
    if (e.target === $('desk-modal')) closeModal();
  });

  function showAuthView(message = '') {
    $('auth-view').classList.remove('hidden');
    $('app-view').classList.add('hidden');
    if (message) showAuthAlert(message);
  }

  async function init() {
    try {
      const status = await api('/api/auth/status');
      state.backendMode = status.backendMode;
      $('auth-company-title').textContent = `${status.companyName} · Catering Desk`;
      $('auth-tagline').textContent = status.tagline;
      $('backend-mode-pill').textContent =
        status.backendMode === 'supabase' ? 'Supabase Postgres Connected' : 'Local Dev Store (Configure Supabase in .env)';

      if (status.needsSetup) {
        $('setup-form').classList.remove('hidden');
        $('login-form').classList.add('hidden');
        return;
      }

      $('setup-form').classList.add('hidden');
      $('login-form').classList.remove('hidden');

      // Check existing cookie session
      try {
        await loadAuthenticatedSession();
      } catch {
        showAuthView();
      }
    } catch (err) {
      showAuthAlert(err.message);
    }
  }

  async function loadAuthenticatedSession() {
    const me = await api('/api/auth/me');
    state.user = me.user;
    state.permissions = me.permissions;
    state.tenant = me.tenant;
    state.backendMode = me.backendMode;

    $('auth-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    $('top-company').textContent = `${me.tenant.company_name} · Desk`;
    $('top-user-meta').textContent = `${me.user.full_name} (${me.user.mobile})`;
    $('top-role-chip').textContent = me.user.role.toUpperCase();
    $('top-backend-chip').textContent = me.backendMode === 'supabase' ? 'SUPABASE' : 'LOCAL DEV';

    // Hide Reader tab for kitchen/accounts; hide Accounts tab for kitchen/manager (PRD S10, F11.18)
    const canEditMenu = me.permissions.menu === 'full';
    const canSeeAccounts = me.user.role === 'owner' || me.user.role === 'accounts';
    document.querySelectorAll('[data-tab="reader"]').forEach((btn) => {
      btn.classList.toggle('hidden', !canEditMenu);
    });
    document.querySelectorAll('[data-tab="accounts"]').forEach((btn) => {
      btn.classList.toggle('hidden', !canSeeAccounts);
    });

    await refreshCoreData();
    switchTab('home');
  }

  async function refreshCoreData() {
    const [dash, evRes, dishRes, pkgRes] = await Promise.all([
      api('/api/desk/dashboard'),
      api('/api/desk/events'),
      api('/api/desk/dishes'),
      api('/api/desk/packages')
    ]);
    state.dashboard = dash;
    state.events = evRes.events || [];
    state.dishes = dishRes.dishes || [];
    state.categories = dishRes.categories || [];
    state.packages = pkgRes.packages || [];

    if (state.permissions.customerLinks === 'full') {
      const appRes = await api('/api/desk/customer-approvals');
      state.approvals = appRes.approvals || [];
    } else {
      state.approvals = [];
    }
  }

  /* ==========================================================================
   * AUTH HANDLERS
   * ======================================================================== */
  $('setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthAlert();
    try {
      await api('/api/auth/setup', {
        method: 'POST',
        body: {
          companyName: $('setup-company').value.trim(),
          fullName: $('setup-name').value.trim(),
          mobile: $('setup-mobile').value.trim(),
          pin: $('setup-pin').value.trim()
        }
      });
      await loadAuthenticatedSession();
    } catch (err) {
      showAuthAlert(err.message);
    }
  });

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthAlert();
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: {
          mobile: $('login-mobile').value.trim(),
          pin: $('login-pin').value.trim()
        }
      });
      $('login-pin').value = '';
      await loadAuthenticatedSession();
    } catch (err) {
      showAuthAlert(err.message);
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    state.user = null;
    resetTabCache();
    showAuthView();
  });

  /* ==========================================================================
   * NAVIGATION
   * ======================================================================== */
  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.nav-tab, #mobile-nav button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tab);
    });
    renderActiveTab();
  }

  document.querySelectorAll('#desktop-nav .nav-tab, #mobile-nav button').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  function renderActiveTab() {
    const container = $('desk-content');
    if (state.activeTab === 'home') renderHome(container);
    else if (state.activeTab === 'events') renderEventsTab(container);
    else if (state.activeTab === 'reader') renderMenuReaderTab(container);
    else if (state.activeTab === 'library') renderLibraryTab(container);
    else if (state.activeTab === 'kitchen') window.DeskOps.renderKitchenHub(container, { api, esc, state, openModal, closeModal });
    else if (state.activeTab === 'accounts') window.DeskOps.renderAccountsHub(container, { api, esc, state, openModal, closeModal });
    else if (state.activeTab === 'settings') renderSettingsTab(container);
  }

  /* ==========================================================================
   * 1. HOME TAB
   * ======================================================================== */
  function renderHome(container) {
    const d = state.dashboard || { stats: {}, todayEvents: [], dayStrip: [], upcomingEvents: [], needsAttention: [] };
    const heroEv = d.todayEvents[0] || d.upcomingEvents[0] || null;
    const canCreate = state.permissions.events === 'full';
    const canReadMenu = state.permissions.menu === 'full';

    const selectedDayEvents = state.selectedDayFilter
      ? state.events.filter(
          (e) =>
            e.event_date === state.selectedDayFilter ||
            (e.functions || []).some((f) => f.function_date === state.selectedDayFilter)
        )
      : d.upcomingEvents;

    container.innerHTML = `
      <div class="grid-4" style="margin-bottom:16px;">
        <div class="card"><div class="stat-label">Total Events</div><div class="stat-value">${d.stats.totalEvents || 0}</div></div>
        <div class="card"><div class="stat-label">Open Enquiries</div><div class="stat-value">${d.stats.enquiries || 0}</div></div>
        <div class="card"><div class="stat-label">Confirmed Events</div><div class="stat-value">${d.stats.confirmed || 0}</div></div>
        <div class="card"><div class="stat-label">Customer Replies</div><div class="stat-value">${d.stats.pendingReplies || 0}</div></div>
      </div>

      ${
        d.moneySummary
          ? `<div class="grid-4" style="margin-bottom:16px;">
               <div class="card"><div class="stat-label">To Collect</div><div class="stat-value">${window.DeskOps.inr(d.moneySummary.toCollect)}</div></div>
               <div class="card"><div class="stat-label">Received This Month</div><div class="stat-value">${window.DeskOps.inr(d.moneySummary.receivedThisMonth)}</div></div>
               <div class="card"><div class="stat-label">To Pay</div><div class="stat-value">${window.DeskOps.inr(d.moneySummary.toPay)}</div></div>
               <div class="card"><div class="stat-label">Cash + Bank</div><div class="stat-value">${window.DeskOps.inr((d.moneySummary.cash || 0) + (d.moneySummary.bank || 0))}</div></div>
             </div>`
          : ''
      }

      <div class="card card-hero" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;">
          <div>
            <span class="badge-pill">${d.todayEvents.length ? "TODAY'S EVENT" : 'NEXT UPCOMING EVENT'}</span>
            ${
              heroEv
                ? `<h2 style="margin-top:10px;font-size:1.45rem;">${esc(heroEv.title)}</h2>
                   <p style="margin:6px 0 0;opacity:0.9;font-size:0.9rem;">
                     ${esc(heroEv.event_date || 'Date TBD')} · ${esc(heroEv.venue || heroEv.city || 'Venue TBD')} · ${(heroEv.functions || []).reduce((s, f) => s + (f.guaranteed_guests || 0), 0)} Guests
                   </p>`
                : `<h2 style="margin-top:10px;font-size:1.35rem;">No Events Scheduled Yet</h2>
                   <p style="margin:6px 0 0;opacity:0.85;">Public website enquiries and new bookings appear here automatically.</p>`
            }
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${heroEv ? `<button type="button" class="btn btn-gold" data-open-event="${esc(heroEv.id)}">Open Event</button>` : ''}
            ${canCreate ? `<button type="button" class="btn btn-outline" id="home-new-event">+ New Event</button>` : ''}
            ${canReadMenu ? `<button type="button" class="btn btn-outline" id="home-read-menu">Read a Menu</button>` : ''}
          </div>
        </div>
      </div>

      <h3 style="margin-bottom:8px;">Next 6 Days</h3>
      <div class="day-strip">
        ${(d.dayStrip || [])
          .map(
            (day) => `
          <div class="day-pill ${state.selectedDayFilter === day.date ? 'is-active' : ''}" data-day="${esc(day.date)}">
            <div class="day-name">${esc(day.label)}</div>
            <div class="day-num">${day.dayNum}</div>
            <div class="day-cnt">${day.count} event${day.count === 1 ? '' : 's'}</div>
          </div>`
          )
          .join('')}
      </div>

      <div class="grid-2">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3>Needs Attention</h3>
            <span class="badge-pill">${d.needsAttention.length} items</span>
          </div>
          ${
            d.needsAttention.length
              ? d.needsAttention
                  .map(
                    (item) => `
                  <div class="attention-item urg-${esc(item.urgency)}" data-open-event="${esc(item.eventId)}" data-open-fn="${esc(item.functionId || '')}">
                    <div>
                      <div style="font-weight:700;font-size:0.88rem;">${esc(item.eventTitle)}</div>
                      <div style="font-size:0.8rem;color:var(--muted);">${esc(item.message)}</div>
                    </div>
                    <span class="chip chip-sent">${esc(item.dueLabel)}</span>
                  </div>`
                  )
                  .join('')
              : `<p style="color:var(--muted);font-size:0.88rem;">Everything is on track across upcoming events.</p>`
          }
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <h3>${state.selectedDayFilter ? `Events on ${esc(state.selectedDayFilter)}` : 'Coming Up'}</h3>
            ${state.selectedDayFilter ? `<button type="button" class="btn btn-outline btn-sm" id="clear-day-filter">Show All</button>` : ''}
          </div>
          ${
            selectedDayEvents.length
              ? selectedDayEvents
                  .map(
                    (ev) => `
                  <div class="dish-tile" style="margin-bottom:8px;cursor:pointer;" data-open-event="${esc(ev.id)}">
                    <div>
                      <div class="dish-tile-names">${esc(ev.title)}</div>
                      <div class="dish-tile-sub">${esc(ev.reference_code)} · ${esc(ev.event_date || 'Date TBD')} · ${esc(ev.city || ev.venue || '')}</div>
                    </div>
                    <span class="chip chip-${esc(ev.status)}">${esc(ev.status)}</span>
                  </div>`
                  )
                  .join('')
              : `<p style="color:var(--muted);font-size:0.88rem;">No events match this date.</p>`
          }
        </div>
      </div>
    `;

    container.querySelectorAll('[data-open-event]').forEach((el) => {
      el.addEventListener('click', () => openEventWorkspace(el.dataset.openEvent, el.dataset.openFn || null));
    });
    container.querySelectorAll('[data-day]').forEach((el) => {
      el.addEventListener('click', () => {
        state.selectedDayFilter = state.selectedDayFilter === el.dataset.day ? null : el.dataset.day;
        renderHome(container);
      });
    });
    if ($('clear-day-filter')) {
      $('clear-day-filter').addEventListener('click', () => {
        state.selectedDayFilter = null;
        renderHome(container);
      });
    }
    if ($('home-new-event')) $('home-new-event').addEventListener('click', showNewEventModal);
    if ($('home-read-menu')) $('home-read-menu').addEventListener('click', () => switchTab('reader'));
  }

  /* ==========================================================================
   * 2. EVENTS & CALENDAR TAB + EVENT WORKSPACE
   * ======================================================================== */
  function renderEventsTab(container) {
    if (state.selectedEventId && state.eventDetail) {
      renderEventWorkspace(container);
      return;
    }

    const canCreate = state.permissions.events === 'full';
    const q = state.eventSearch.toLowerCase();
    const filtered = state.events.filter((ev) => {
      if (state.eventFilter !== 'all' && ev.status !== state.eventFilter) return false;
      if (!q) return true;
      return (
        (ev.title || '').toLowerCase().includes(q) ||
        (ev.city || '').toLowerCase().includes(q) ||
        (ev.reference_code || '').toLowerCase().includes(q) ||
        (ev.customer?.name || '').toLowerCase().includes(q)
      );
    });

    container.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
        <h2>Events &amp; Calendar</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;flex:1 1 auto;justify-content:flex-end;">
          <input id="ev-search" class="input" style="width:100%;max-width:260px;flex:1 1 180px;" placeholder="Search name, city, ref..." value="${esc(state.eventSearch)}">
          <button type="button" class="btn btn-outline btn-sm" id="toggle-ev-view">${state.eventViewMode === 'list' ? 'Month Calendar' : 'List View'}</button>
          ${canCreate ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-event">+ New Event</button>` : ''}
        </div>
      </div>

      <div class="pill-row">
        ${['all', 'enquiry', 'confirmed', 'completed']
          .map(
            (st) =>
              `<button type="button" class="filter-pill ${state.eventFilter === st ? 'is-active' : ''}" data-ev-filter="${st}">${st.toUpperCase()}</button>`
          )
          .join('')}
      </div>

      ${state.eventViewMode === 'calendar' ? renderMonthCalendarHtml() : renderEventListHtml(filtered)}
    `;

    $('ev-search').addEventListener('input', (e) => {
      state.eventSearch = e.target.value;
      renderEventsTab(container);
    });
    $('toggle-ev-view').addEventListener('click', () => {
      state.eventViewMode = state.eventViewMode === 'list' ? 'calendar' : 'list';
      renderEventsTab(container);
    });
    if ($('btn-new-event')) $('btn-new-event').addEventListener('click', showNewEventModal);
    container.querySelectorAll('[data-ev-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        state.eventFilter = b.dataset.evFilter;
        renderEventsTab(container);
      });
    });
    container.querySelectorAll('[data-open-event]').forEach((el) => {
      el.addEventListener('click', () => openEventWorkspace(el.dataset.openEvent));
    });
    if ($('cal-prev')) {
      $('cal-prev').addEventListener('click', () => {
        state.calendarMonth = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth() - 1, 1);
        renderEventsTab(container);
      });
    }
    if ($('cal-next')) {
      $('cal-next').addEventListener('click', () => {
        state.calendarMonth = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth() + 1, 1);
        renderEventsTab(container);
      });
    }
  }

  function renderEventListHtml(list) {
    if (!list.length) {
      return `<div class="card"><p style="color:var(--muted);">No events found for this filter.</p></div>`;
    }
    return list
      .map((ev) => {
        const totalGuests = (ev.functions || []).reduce((s, f) => s + (f.guaranteed_guests || 0), 0);
        const fnBadges = (ev.functions || [])
          .map((f) => `<span class="chip chip-${esc(f.menu_status)}">${esc(f.name)}: ${f.dish_count || 0} dishes (${esc(f.menu_status)})</span>`)
          .join(' ');
        return `
          <div class="card" style="margin-bottom:10px;cursor:pointer;" data-open-event="${esc(ev.id)}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
              <div>
                <span class="badge-pill">${esc(ev.reference_code)} · ${esc(ev.lead_source)}</span>
                <h3 style="margin-top:6px;">${esc(ev.title)}</h3>
                <div style="font-size:0.84rem;color:var(--muted);margin-top:3px;">
                  ${esc(ev.event_date || 'Date TBD')} · ${esc(ev.venue || ev.city || 'Venue TBD')} · ${totalGuests} Guaranteed Guests
                  ${ev.customer?.phone ? ` · ${esc(ev.customer.phone)}` : ''}
                </div>
                <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">${fnBadges}</div>
              </div>
              <span class="chip chip-${esc(ev.status)}">${esc(ev.status)}</span>
            </div>
          </div>`;
      })
      .join('');
  }

  function renderMonthCalendarHtml() {
    const dt = state.calendarMonth;
    const year = dt.getFullYear();
    const month = dt.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel = dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push('<div class="cal-cell" style="background:transparent;border:none;"></div>');
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayEvents = state.events.filter(
        (e) => e.event_date === iso || (e.functions || []).some((f) => f.function_date === iso)
      );
      const confirmedGuests = dayEvents
        .filter((e) => e.status === 'confirmed')
        .reduce((sum, e) => sum + (e.functions || []).reduce((fs, f) => fs + (f.guaranteed_guests || 0), 0), 0);

      cells.push(`
        <div class="cal-cell ${dayEvents.length ? 'has-events' : ''}">
          <div style="font-weight:700;">${day}</div>
          ${confirmedGuests ? `<div style="color:var(--ok);font-weight:700;font-size:0.7rem;">${confirmedGuests} pax</div>` : ''}
          ${dayEvents
            .slice(0, 2)
            .map(
              (ev) =>
                `<div style="margin-top:3px;font-size:0.7rem;color:var(--forest);text-decoration:underline;cursor:pointer;" data-open-event="${esc(ev.id)}">${esc(ev.title.slice(0, 18))}</div>`
            )
            .join('')}
        </div>`);
    }

    return `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <button type="button" class="btn btn-outline btn-sm" id="cal-prev">← Prev</button>
          <h3>${esc(monthLabel)}</h3>
          <button type="button" class="btn btn-outline btn-sm" id="cal-next">Next →</button>
        </div>
        <div class="table-scroll">
          <div class="cal-grid">
            ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="cal-head">${d}</div>`).join('')}
            ${cells.join('')}
          </div>
        </div>
      </div>`;
  }

  async function openEventWorkspace(eventId, functionId = null) {
    state.selectedEventId = eventId;
    const res = await api(`/api/desk/events/${eventId}`);
    state.eventDetail = res.event;
    state.selectedFunctionId = functionId || res.event.functions?.[0]?.id || null;
    switchTab('events');
  }

  function renderEventWorkspace(container) {
    const ev = state.eventDetail;
    const fns = ev.functions || [];
    const fn = fns.find((f) => f.id === state.selectedFunctionId) || fns[0] || null;
    const canEdit = state.permissions.events === 'full';
    const canEditMenu = state.permissions.menu === 'full';
    const showRates = state.user.role === 'owner' || state.user.role === 'accounts';

    // Group menu items by category
    const grouped = new Map();
    for (const c of state.categories) grouped.set(c, []);
    for (const item of fn?.menu_items || []) {
      const cat = grouped.has(item.category) ? item.category : 'Others';
      grouped.get(cat).push(item);
    }

    container.innerHTML = `
      <div style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" id="back-to-events">← All Events</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${
            canEdit && ev.status === 'enquiry'
              ? `<button type="button" class="btn btn-primary btn-sm" id="btn-confirm-event">Confirm Event</button>`
              : ''
          }
          ${
            canEdit && ev.status === 'confirmed'
              ? `<button type="button" class="btn btn-outline btn-sm" id="btn-complete-event">Mark Completed</button>`
              : ''
          }
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div>
            <span class="badge-pill">${esc(ev.reference_code)} · ${esc(ev.event_type)}</span>
            <h2 style="margin-top:6px;">${esc(ev.title)}</h2>
            <div style="font-size:0.86rem;color:var(--muted);margin-top:4px;">
              Customer: <strong>${esc(ev.customer?.name || '')}</strong>
              ${ev.customer?.phone ? ` · ${esc(ev.customer.phone)}` : ''}
              · Date: ${esc(ev.event_date || 'TBD')}
              · Venue: ${esc([ev.venue, ev.city].filter(Boolean).join(', ') || 'TBD')}
            </div>
          </div>
          <span class="chip chip-${esc(ev.status)}">${esc(ev.status)}</span>
        </div>
      </div>

      <!-- Function Tabs (PRD F6.2) -->
      <div class="pill-row" style="align-items:center;">
        ${fns
          .map(
            (f) =>
              `<button type="button" class="filter-pill ${fn && f.id === fn.id ? 'is-active' : ''}" data-fn-tab="${esc(f.id)}">${esc(f.name)} (${(f.menu_items || []).length})</button>`
          )
          .join('')}
        ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" id="btn-add-fn">+ Add Function</button>` : ''}
      </div>

      ${
        fn
          ? `
        <div class="subtab-bar">
          ${[
            ['menu', 'Menu & Overview'],
            ['cooks', 'Cooks'],
            ['grocery', 'Grocery'],
            ['staff', 'Staff'],
            ['utensils', 'Utensils'],
            ...(showRates ? [['cost', 'Cost'], ['money', 'Money & Bills']] : []),
            ['extras', 'Services & To-Do']
          ]
            .map(
              ([id, label]) =>
                `<button type="button" class="filter-pill ${state.fnSubTab === id ? 'is-active' : ''}" data-fn-sub="${id}">${label}</button>`
            )
            .join('')}
        </div>
        <div id="fn-sub-body"></div>
      `
          : ''
      }
    `;

    $('back-to-events').addEventListener('click', () => {
      state.selectedEventId = null;
      state.eventDetail = null;
      renderEventsTab(container);
    });
    if ($('btn-confirm-event')) {
      $('btn-confirm-event').addEventListener('click', async () => {
        try {
          await api(`/api/desk/events/${ev.id}`, { method: 'PATCH', body: { status: 'confirmed' } });
          await refreshCoreData();
          await openEventWorkspace(ev.id, fn?.id);
        } catch (err) {
          alert(err.message);
        }
      });
    }
    if ($('btn-complete-event')) {
      $('btn-complete-event').addEventListener('click', async () => {
        await api(`/api/desk/events/${ev.id}`, { method: 'PATCH', body: { status: 'completed' } });
        await refreshCoreData();
        await openEventWorkspace(ev.id, fn?.id);
      });
    }
    container.querySelectorAll('[data-fn-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.selectedFunctionId = b.dataset.fnTab;
        renderEventWorkspace(container);
      });
    });
    if ($('btn-add-fn')) {
      $('btn-add-fn').addEventListener('click', () => showAddFunctionModal(ev.id));
    }
    container.querySelectorAll('[data-fn-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        state.fnSubTab = b.dataset.fnSub;
        renderEventWorkspace(container);
      });
    });

    if (!fn) return;
    const subBody = $('fn-sub-body');
    if (state.fnSubTab !== 'menu' && state.fnSubTab !== 'extras') {
      window.DeskOps.renderFunctionSubTab({
        subTab: state.fnSubTab,
        ev,
        fn,
        body: subBody,
        api,
        esc,
        state,
        openModal,
        closeModal,
        refreshAndReopen: async () => {
          await refreshCoreData();
          await openEventWorkspace(ev.id, fn.id);
        }
      });
      return;
    }

    if (state.fnSubTab === 'extras') {
      renderEventExtrasSubTab(subBody, ev, fn, canEdit, showRates);
      return;
    }

    subBody.innerHTML = `
        <div class="card" style="margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <div>
              <h3>${esc(fn.name)}</h3>
              <span class="chip chip-${esc(fn.menu_status)}" style="margin-top:4px;">Menu Status: ${esc(fn.menu_status)}</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${canEditMenu ? `<button type="button" class="btn btn-primary btn-sm" id="btn-open-dish-picker">+ Add Dishes</button>` : ''}
              ${canEditMenu ? `<button type="button" class="btn btn-outline btn-sm" id="btn-fn-read-menu">Read a Menu</button>` : ''}
              ${state.permissions.customerLinks === 'full' ? `<button type="button" class="btn btn-wa btn-sm" id="btn-send-customer">Send to Customer</button>` : ''}
              <button type="button" class="btn btn-gold btn-sm" id="btn-menu-card">Menu Card &amp; Export</button>
            </div>
          </div>

          <form id="fn-meta-form" class="grid-4" style="align-items:end;">
            <div class="field" style="margin:0;">
              <label>Date</label>
              <input type="date" class="input" id="fn-date" value="${esc(fn.function_date || ev.event_date || '')}" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="field" style="margin:0;">
              <label>Guaranteed Guests</label>
              <input type="number" class="input" id="fn-guests" value="${Number(fn.guaranteed_guests || 0)}" ${canEdit ? '' : 'disabled'}>
            </div>
            <div class="field" style="margin:0;">
              <label>Actual Guests</label>
              <input type="number" class="input" id="fn-actual" value="${Number(fn.actual_guests || 0)}" ${canEdit ? '' : 'disabled'}>
            </div>
            ${
              showRates
                ? `<div class="field" style="margin:0;">
                     <label>Plate Rate (₹)</label>
                     <input type="number" class="input" id="fn-rate" value="${Number(fn.plate_rate || 0)}" ${canEdit ? '' : 'disabled'}>
                   </div>`
                : `<div class="field" style="margin:0;"><label>Start Time</label><input type="text" class="input" id="fn-time" value="${esc(fn.start_time || '19:30')}" ${canEdit ? '' : 'disabled'}></div>`
            }
            ${
              canEdit
                ? `<div style="grid-column:1 / -1;display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
                     <select class="select" id="fn-pkg-select" style="max-width:260px;">
                       <option value="">Apply Preset Package...</option>
                       ${state.packages.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.plate_rate ? ` (₹${p.plate_rate}/plate)` : ''}</option>`).join('')}
                     </select>
                     <button type="button" class="btn btn-outline btn-sm" id="btn-apply-pkg">Apply Package</button>
                     <button type="submit" class="btn btn-primary btn-sm">Save Function Details</button>
                     <button type="button" class="btn btn-outline btn-sm" id="btn-save-as-pkg">Save Menu as Package</button>
                   </div>`
                : ''
            }
          </form>
        </div>

        ${
          (fn.customer_approvals || []).some((a) => a.status === 'pending_review')
            ? `<div class="alert alert-warn" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                 <span><strong>Customer Reply Received:</strong> Pending review in Customer Replies.</span>
                 <button type="button" class="btn btn-primary btn-sm" id="btn-jump-replies">Review Reply</button>
               </div>`
            : ''
        }

        <div class="card">
          <h3 style="margin-bottom:12px;">Menu Items (${(fn.menu_items || []).length} dishes)</h3>
          ${
            (fn.menu_items || []).length
              ? Array.from(grouped.entries())
                  .filter(([, items]) => items.length > 0)
                  .map(
                    ([cat, items]) => `
                    <div style="margin-bottom:16px;">
                      <h4 style="color:var(--forest);border-bottom:1px solid var(--border);padding-bottom:4px;margin-bottom:8px;">${esc(cat)} (${items.length})</h4>
                      <div class="dish-grid">
                        ${items
                          .map(
                            (m) => `
                            <div class="dish-tile">
                              <div style="display:flex;gap:8px;align-items:flex-start;">
                                <span class="diet-dot ${m.is_veg ? '' : 'nonveg'}" style="margin-top:4px;"></span>
                                <div>
                                  <div class="dish-tile-names">${esc(m.custom_name)}</div>
                                  <div class="dish-tile-sub">${esc([m.name_hi, m.name_gu].filter(Boolean).join(' · '))}</div>
                                </div>
                              </div>
                              ${canEditMenu ? `<button type="button" class="btn btn-outline btn-sm" data-rm-item="${esc(m.id)}">×</button>` : ''}
                            </div>`
                          )
                          .join('')}
                      </div>
                    </div>`
                  )
                  .join('')
              : `<p style="color:var(--muted);">No dishes added yet. Use <strong>+ Add Dishes</strong>, <strong>Apply Package</strong>, or <strong>Read a Menu</strong>.</p>`
          }
        </div>

        ${
          (ev.files || []).length
            ? `<div class="card" style="margin-top:16px;">
                 <h3 style="margin-bottom:8px;">Attached Source Files</h3>
                 ${ev.files
                   .map(
                     (f) => `<div style="font-size:0.85rem;margin-bottom:4px;">
                       <a href="/api/desk/files/${esc(f.id)}" target="_blank" rel="noopener">${esc(f.file_name)}</a> (${Math.round((f.size_bytes || 0) / 1024)} KB · ${esc(f.source_type)})
                     </div>`
                   )
                   .join('')}
               </div>`
            : ''
        }
    `;

    if ($('fn-meta-form')) {
      $('fn-meta-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = {
          function_date: $('fn-date').value || null,
          guaranteed_guests: Number($('fn-guests').value || 0),
          actual_guests: Number($('fn-actual').value || 0)
        };
        if ($('fn-rate')) body.plate_rate = Number($('fn-rate').value || 0);
        if ($('fn-time')) body.start_time = $('fn-time').value;
        await api(`/api/desk/functions/${fn.id}`, { method: 'PATCH', body });
        await refreshCoreData();
        await openEventWorkspace(ev.id, fn.id);
      });
    }
    if ($('btn-apply-pkg')) {
      $('btn-apply-pkg').addEventListener('click', async () => {
        const pkgId = $('fn-pkg-select').value;
        if (!pkgId) return alert('Select a package first.');
        await api(`/api/desk/functions/${fn.id}/apply-package`, { method: 'POST', body: { packageId: pkgId } });
        await refreshCoreData();
        await openEventWorkspace(ev.id, fn.id);
      });
    }
    if ($('btn-save-as-pkg')) {
      $('btn-save-as-pkg').addEventListener('click', () => showSavePackageModal(fn));
    }
    if ($('btn-open-dish-picker')) {
      $('btn-open-dish-picker').addEventListener('click', () => showDishPickerModal(fn));
    }
    if ($('btn-fn-read-menu')) {
      $('btn-fn-read-menu').addEventListener('click', () => switchTab('reader'));
    }
    if ($('btn-send-customer')) {
      $('btn-send-customer').addEventListener('click', () => showSendCustomerModal(ev, fn));
    }
    if ($('btn-menu-card')) {
      $('btn-menu-card').addEventListener('click', () => showMenuCardModal(ev, fn));
    }
    if ($('btn-jump-replies')) {
      $('btn-jump-replies').addEventListener('click', () => {
        state.librarySubTab = 'replies';
        switchTab('library');
      });
    }
    container.querySelectorAll('[data-rm-item]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/functions/${fn.id}/menu/${btn.dataset.rmItem}`, { method: 'DELETE' });
        await openEventWorkspace(ev.id, fn.id);
      });
    });
  }

  async function renderEventExtrasSubTab(body, ev, fn, canEdit, showRates) {
    const extras = await api(`/api/desk/events/${ev.id}/extras`);
    body.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h3>Third-Party Services (Decor, DJ, Lighting)</h3>
          ${
            canEdit
              ? `<form id="es-add-form" style="margin:10px 0;">
                   <div class="grid-2">
                     <div class="field"><label>Service *</label><input id="es-name" class="input" required placeholder="e.g. Floral Mandap Decor"></div>
                     <div class="field"><label>Vendor</label><input id="es-vendor" class="input" placeholder="Vendor Name"></div>
                     ${showRates ? `<div class="field"><label>Customer Price (₹)</label><input id="es-price" type="number" class="input" value="50000"></div>` : ''}
                     ${showRates ? `<div class="field"><label>Vendor Cost (₹)</label><input id="es-cost" type="number" class="input" value="35000"></div>` : ''}
                   </div>
                   <button type="submit" class="btn btn-primary btn-sm">+ Add Service</button>
                 </form>`
              : ''
          }
          ${(extras.services || []).length
            ? extras.services
                .map(
                  (s) => `<div class="dish-tile" style="margin-bottom:6px;">
                    <div>
                      <div class="dish-tile-names">${esc(s.service_name)}</div>
                      <div class="dish-tile-sub">${esc(s.vendor_name || 'Vendor TBD')} ${showRates ? `· Price: ${window.DeskOps.inr(s.customer_price)} · Cost: ${window.DeskOps.inr(s.vendor_cost)}` : ''}</div>
                    </div>
                    ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" data-del-svc="${esc(s.id)}">×</button>` : ''}
                  </div>`
                )
                .join('')
            : `<p style="color:var(--muted);font-size:0.85rem;">No third-party services added yet.</p>`}
        </div>

        <div class="card">
          <h3>Event To-Do Checklist</h3>
          ${
            canEdit
              ? `<form id="td-add-form" style="display:flex;gap:8px;margin:10px 0;">
                   <input id="td-title" class="input" required placeholder="e.g. Confirm generator & valet parking">
                   <button type="submit" class="btn btn-primary btn-sm">Add</button>
                 </form>`
              : ''
          }
          ${(extras.todos || []).length
            ? extras.todos
                .map(
                  (t) => `<label class="dish-tile" style="margin-bottom:6px;cursor:pointer;">
                    <span style="display:flex;align-items:center;gap:8px;">
                      <input type="checkbox" data-td-chk="${esc(t.id)}" ${t.is_done ? 'checked' : ''} ${canEdit ? '' : 'disabled'}>
                      <span style="${t.is_done ? 'text-decoration:line-through;opacity:0.6;' : ''}">${esc(t.title)}</span>
                    </span>
                  </label>`
                )
                .join('')
            : `<p style="color:var(--muted);font-size:0.85rem;">No tasks added yet.</p>`}
        </div>
      </div>`;

    if (document.getElementById('es-add-form')) {
      document.getElementById('es-add-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await api(`/api/desk/events/${ev.id}/services`, {
          method: 'POST',
          body: {
            function_id: fn.id,
            service_name: document.getElementById('es-name').value.trim(),
            vendor_name: document.getElementById('es-vendor').value.trim(),
            customer_price: Number(document.getElementById('es-price')?.value || 0),
            vendor_cost: Number(document.getElementById('es-cost')?.value || 0)
          }
        });
        renderEventExtrasSubTab(body, ev, fn, canEdit, showRates);
      });
    }

    body.querySelectorAll('[data-del-svc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/services/${btn.dataset.delSvc}`, { method: 'DELETE' });
        renderEventExtrasSubTab(body, ev, fn, canEdit, showRates);
      });
    });

    if (document.getElementById('td-add-form')) {
      document.getElementById('td-add-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        await api(`/api/desk/events/${ev.id}/todos`, {
          method: 'POST',
          body: { title: document.getElementById('td-title').value.trim() }
        });
        renderEventExtrasSubTab(body, ev, fn, canEdit, showRates);
      });
    }

    body.querySelectorAll('[data-td-chk]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        await api(`/api/desk/todos/${chk.dataset.tdChk}`, {
          method: 'PATCH',
          body: { is_done: chk.checked }
        });
        renderEventExtrasSubTab(body, ev, fn, canEdit, showRates);
      });
    });
  }

  /* ==========================================================================
   * MODALS: NEW EVENT, ADD FUNCTION, DISH PICKER, SEND TO CUSTOMER, MENU CARD
   * ======================================================================== */
  function showNewEventModal() {
    openModal(
      'New Event / Enquiry',
      `<form id="new-ev-form">
        <div class="grid-2">
          <div class="field"><label>Customer Name *</label><input id="nev-name" class="input" required></div>
          <div class="field"><label>Customer Mobile *</label><input id="nev-phone" class="input" required></div>
          <div class="field"><label>Event Title</label><input id="nev-title" class="input" placeholder="e.g. Sharma Wedding"></div>
          <div class="field"><label>Event Type</label><input id="nev-type" class="input" value="Grand Wedding Celebration"></div>
          <div class="field"><label>Date</label><input id="nev-date" type="date" class="input"></div>
          <div class="field"><label>Guests</label><input id="nev-guests" type="number" class="input" value="300"></div>
          <div class="field"><label>Venue</label><input id="nev-venue" class="input" placeholder="Palace / Lawn"></div>
          <div class="field"><label>City</label><input id="nev-city" class="input" placeholder="New Delhi / Jaipur"></div>
          <div class="field">
            <label>Preset Package</label>
            <select id="nev-pkg" class="select">
              <option value="">None (Custom)</option>
              ${state.packages.map((p) => `<option value="${esc(p.id)}" data-rate="${p.plate_rate || 0}">${esc(p.name)} (₹${p.plate_rate || 0})</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Plate Rate (₹)</label><input id="nev-rate" type="number" class="input" value="0"></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Create Event</button>
      </form>`
    );

    $('nev-pkg').addEventListener('change', (e) => {
      const opt = e.target.selectedOptions[0];
      if (opt && opt.dataset.rate) $('nev-rate').value = opt.dataset.rate;
    });

    $('new-ev-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/desk/events', {
          method: 'POST',
          body: {
            customerName: $('nev-name').value.trim(),
            customerPhone: $('nev-phone').value.trim(),
            title: $('nev-title').value.trim(),
            eventType: $('nev-type').value.trim(),
            eventDate: $('nev-date').value,
            guests: Number($('nev-guests').value || 0),
            venue: $('nev-venue').value.trim(),
            city: $('nev-city').value.trim(),
            packageId: $('nev-pkg').value || null,
            plateRate: Number($('nev-rate').value || 0)
          }
        });
        closeModal();
        await refreshCoreData();
        await openEventWorkspace(res.event.id);
      } catch (err) {
        alert(err.message);
      }
    });
  }

  function showAddFunctionModal(eventId) {
    openModal(
      'Add Function to Event',
      `<form id="add-fn-form">
        <div class="field"><label>Function Name *</label><input id="af-name" class="input" placeholder="e.g. Mehndi Lunch, Sangeet Dinner" required></div>
        <div class="grid-2">
          <div class="field"><label>Date</label><input id="af-date" type="date" class="input"></div>
          <div class="field"><label>Time</label><input id="af-time" class="input" value="19:30"></div>
          <div class="field"><label>Guaranteed Guests</label><input id="af-guests" type="number" class="input" value="250"></div>
          <div class="field"><label>Plate Rate (₹)</label><input id="af-rate" type="number" class="input" value="0"></div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Add Function</button>
      </form>`
    );

    $('add-fn-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await api(`/api/desk/events/${eventId}/functions`, {
        method: 'POST',
        body: {
          name: $('af-name').value.trim(),
          function_date: $('af-date').value || null,
          start_time: $('af-time').value,
          guaranteed_guests: Number($('af-guests').value || 0),
          plate_rate: Number($('af-rate').value || 0)
        }
      });
      closeModal();
      await refreshCoreData();
      await openEventWorkspace(eventId, res.function.id);
    });
  }

  function showDishPickerModal(fn) {
    const existingIds = new Set((fn.menu_items || []).map((m) => m.dish_id).filter(Boolean));
    const selected = new Set();
    let cat = 'All';
    let search = '';

    function renderPicker() {
      const filtered = state.dishes.filter((d) => {
        if (cat !== 'All' && d.category !== cat) return false;
        if (!search) return true;
        const s = search.toLowerCase();
        return d.name_en.toLowerCase().includes(s) || (d.name_hi || '').includes(search) || (d.name_gu || '').includes(search);
      });

      openModal(
        `Add Dishes · ${fn.name}`,
        `
        <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <input id="dp-search" class="input" style="flex:1;" placeholder="Search English / Hindi / Gujarati..." value="${esc(search)}">
          <button type="button" class="btn btn-primary" id="dp-done">Done (${selected.size} selected)</button>
        </div>
        <div class="pill-row">
          <button type="button" class="filter-pill ${cat === 'All' ? 'is-active' : ''}" data-dp-cat="All">All</button>
          ${state.categories.map((c) => `<button type="button" class="filter-pill ${cat === c ? 'is-active' : ''}" data-dp-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <div class="dish-grid">
          ${filtered
            .slice(0, 60)
            .map((d) => {
              const inMenu = existingIds.has(d.id);
              const isPicked = selected.has(d.id);
              return `
                <div class="dish-tile" style="cursor:${inMenu ? 'default' : 'pointer'};border-color:${isPicked ? 'var(--gold)' : 'var(--border)'};background:${isPicked ? '#fffdf3' : '#fff'};" data-pick-dish="${esc(d.id)}">
                  <div>
                    <div class="dish-tile-names">${esc(d.name_en)}</div>
                    <div class="dish-tile-sub">${esc(d.name_hi || '')} · ${esc(d.category)}</div>
                  </div>
                  <span class="chip ${inMenu ? 'chip-approved' : isPicked ? 'chip-sent' : 'chip-draft'}">${inMenu ? 'In Menu' : isPicked ? 'Picked' : '+ Add'}</span>
                </div>`;
            })
            .join('')}
        </div>`
      );

      $('dp-search').addEventListener('input', (e) => {
        search = e.target.value;
        renderPicker();
      });
      $('dp-search').focus();

      $('modal-body').querySelectorAll('[data-dp-cat]').forEach((b) => {
        b.addEventListener('click', () => {
          cat = b.dataset.dpCat;
          renderPicker();
        });
      });

      $('modal-body').querySelectorAll('[data-pick-dish]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.dataset.pickDish;
          if (existingIds.has(id)) return;
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
          renderPicker();
        });
      });

      $('dp-done').addEventListener('click', async () => {
        if (!selected.size) {
          closeModal();
          return;
        }
        await api(`/api/desk/functions/${fn.id}/menu`, {
          method: 'POST',
          body: { items: Array.from(selected).map((dish_id) => ({ dish_id })) }
        });
        closeModal();
        await openEventWorkspace(state.selectedEventId, fn.id);
      });
    }

    renderPicker();
  }

  async function showSendCustomerModal(ev, fn) {
    openModal('Send Menu to Customer', `<p>Generating cryptographic approval link...</p>`);
    try {
      const linkData = await api(`/api/desk/functions/${fn.id}/approval-link`, {
        method: 'POST',
        body: { lang: 'en' }
      });

      openModal(
        'Send Menu to Customer (WhatsApp & Link)',
        `
        <div class="field">
          <label>Customer Language for WhatsApp Message</label>
          <select id="wa-lang" class="select">
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
            <option value="gu">Gujarati (ગુજરાતી)</option>
          </select>
        </div>
        <div class="field">
          <label>Secure Approval Link (Expires in 14 days)</label>
          <input id="cust-link-input" class="input" readonly value="${esc(linkData.approvalUrl)}">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <a id="wa-send-anchor" href="${esc(linkData.whatsappUrl)}" target="_blank" rel="noopener" class="btn btn-wa">Send on WhatsApp</a>
          <button type="button" class="btn btn-outline" id="btn-copy-link">Copy Link</button>
          <a href="${esc(linkData.approvalUrl)}" target="_blank" rel="noopener" class="btn btn-outline">See as Customer</a>
        </div>
        <div style="text-align:center;border-top:1px solid var(--border);padding-top:14px;">
          <div style="font-size:0.82rem;color:var(--muted);margin-bottom:8px;">Guest QR Code (Menu without rates)</div>
          <img src="${esc(linkData.qrDataUrl)}" alt="Guest Menu QR" style="width:180px;height:180px;border:1px solid var(--border);border-radius:8px;">
        </div>`
      );

      $('btn-copy-link').addEventListener('click', () => {
        navigator.clipboard?.writeText(linkData.approvalUrl);
        $('btn-copy-link').textContent = 'Copied!';
      });

      $('wa-lang').addEventListener('change', async (e) => {
        const refreshed = await api(`/api/desk/functions/${fn.id}/approval-link`, {
          method: 'POST',
          body: { lang: e.target.value }
        });
        $('cust-link-input').value = refreshed.approvalUrl;
        $('wa-send-anchor').href = refreshed.whatsappUrl;
      });
    } catch (err) {
      openModal('Send Menu Error', `<div class="alert alert-error">${esc(err.message)}</div>`);
    }
  }

  function showMenuCardModal(ev, fn) {
    let theme = 'letterhead';
    let lang = 'en';

    function renderCard() {
      const themeObj = MENU_THEMES.find((t) => t.id === theme) || MENU_THEMES[0];
      const items = fn.menu_items || [];
      const grouped = new Map();
      for (const c of state.categories) grouped.set(c, []);
      for (const m of items) {
        const cat = grouped.has(m.category) ? m.category : 'Others';
        grouped.get(cat).push(m);
      }

      const formatItem = (m) => {
        if (lang === 'hi') return m.name_hi || m.custom_name;
        if (lang === 'gu') return m.name_gu || m.custom_name;
        if (lang === 'en+hi') return m.name_hi ? `${m.custom_name} (${m.name_hi})` : m.custom_name;
        return m.custom_name;
      };

      openModal(
        `Menu Card & Export · ${fn.name}`,
        `
        <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <select id="mc-theme" class="select" style="flex:1 1 160px;">
            ${MENU_THEMES.map((t) => `<option value="${t.id}" ${t.id === theme ? 'selected' : ''}>${t.name}</option>`).join('')}
          </select>
          <select id="mc-lang" class="select" style="flex:1 1 140px;">
            <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
            <option value="hi" ${lang === 'hi' ? 'selected' : ''}>Hindi</option>
            <option value="gu" ${lang === 'gu' ? 'selected' : ''}>Gujarati</option>
            <option value="en+hi" ${lang === 'en+hi' ? 'selected' : ''}>English + Hindi</option>
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="mc-print">Print / PDF</button>
          <button type="button" class="btn btn-wa btn-sm" id="mc-wa">WhatsApp Text</button>
          <a class="btn btn-outline btn-sm" href="/api/desk/functions/${esc(fn.id)}/export?format=csv&lang=${esc(lang)}">Excel / CSV</a>
          <a class="btn btn-outline btn-sm" href="/api/desk/functions/${esc(fn.id)}/export?format=word&lang=${esc(lang)}">Word (.doc)</a>
        </div>

        <div class="menu-card-preview ${themeObj.cls}">
          <div style="text-align:center;border-bottom:1px solid currentColor;padding-bottom:12px;margin-bottom:16px;">
            <h2 style="font-size:1.5rem;">${esc(state.tenant.company_name)}</h2>
            <div style="font-size:0.86rem;opacity:0.88;margin-top:4px;">${esc(ev.title)} · ${esc(fn.name)}</div>
            <div style="font-size:0.8rem;opacity:0.78;">${esc(fn.function_date || ev.event_date || '')} · ${esc([ev.venue, ev.city].filter(Boolean).join(', '))}</div>
          </div>
          ${Array.from(grouped.entries())
            .filter(([, arr]) => arr.length > 0)
            .map(
              ([cat, arr]) => `
              <div style="margin-bottom:14px;">
                <h4 style="text-transform:uppercase;letter-spacing:0.06em;font-size:0.86rem;margin-bottom:6px;">${esc(cat)}</h4>
                <div class="menu-card-grid">
                  ${arr.map((m) => `<div>${m.is_veg ? '•' : '▲'} ${esc(formatItem(m))}</div>`).join('')}
                </div>
              </div>`
            )
            .join('')}
        </div>`
      );

      $('mc-theme').addEventListener('change', (e) => {
        theme = e.target.value;
        renderCard();
      });
      $('mc-lang').addEventListener('change', (e) => {
        lang = e.target.value;
        renderCard();
      });
      $('mc-print').addEventListener('click', () => window.print());
      $('mc-wa').addEventListener('click', async () => {
        const res = await api(`/api/desk/functions/${fn.id}/export?format=whatsapp&lang=${encodeURIComponent(lang)}`);
        window.open(res.whatsappUrl, '_blank', 'noopener');
      });
    }

    renderCard();
  }

  function showSavePackageModal(fn) {
    openModal(
      'Save Menu as Reusable Package',
      `<form id="save-pkg-form">
        <div class="field"><label>Package Name *</label><input id="sp-name" class="input" placeholder="e.g. Platinum Royal Veg" required></div>
        <div class="field"><label>Per-Plate Rate (₹)</label><input id="sp-rate" type="number" class="input" value="${Number(fn.plate_rate || 0)}"></div>
        <div class="field"><label>Description</label><textarea id="sp-desc" class="textarea"></textarea></div>
        <button type="submit" class="btn btn-primary btn-block">Save Package (${(fn.menu_items || []).length} dishes)</button>
      </form>`
    );

    $('save-pkg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/desk/packages', {
        method: 'POST',
        body: {
          name: $('sp-name').value.trim(),
          plate_rate: Number($('sp-rate').value || 0),
          description: $('sp-desc').value.trim(),
          dish_ids: (fn.menu_items || []).map((m) => m.dish_id).filter(Boolean)
        }
      });
      closeModal();
      await refreshCoreData();
      alert('Package saved to Menu Library.');
    });
  }

  /* ==========================================================================
   * 3. READ A MENU TAB (PRD F2.1 - F2.10, F11.9)
   * ======================================================================== */
  function renderMenuReaderTab(container) {
    const evOptions = state.events.flatMap((ev) =>
      (ev.functions || []).map((fn) => ({
        eventId: ev.id,
        fnId: fn.id,
        label: `${ev.title} — ${fn.name}`
      }))
    );
    const defaultTarget = state.selectedFunctionId || evOptions[0]?.fnId || '';

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <h2>Read a Menu (Photo kheencho. Menu taiyaar.)</h2>
        <p style="font-size:0.86rem;color:var(--muted);margin:4px 0 14px;">
          Paste a WhatsApp menu, upload Word (.docx), Excel (.xlsx), Text/CSV, or a photo/PDF, or dictate by voice. Matched dishes are always shown for your confirmation before saving.
        </p>

        <div class="grid-2" style="margin-bottom:12px;">
          <div class="field" style="margin:0;">
            <label>Target Event &amp; Function</label>
            <select id="mr-target-fn" class="select">
              ${evOptions.map((o) => `<option value="${esc(o.fnId)}" data-event="${esc(o.eventId)}" ${o.fnId === defaultTarget ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin:0;">
            <label>Upload Photo / Word / Excel / PDF / TXT</label>
            <input id="mr-file" type="file" class="input" accept=".txt,.csv,.docx,.xlsx,.pdf,image/*">
          </div>
        </div>

        <div class="field">
          <label>Or Paste / Speak Menu Text (comma, "with", or line-separated)</label>
          <textarea id="mr-text" class="textarea" rows="5" placeholder="Example:&#10;Date: 2026-12-14, 450 Guests, Rate ₹1250&#10;Welcome Drinks: Kesar Badam Thandai, Virgin Mojito&#10;Starters: paner tika, Hara Bhara Kabab with Dahi Ke Kebab&#10;Chaat: tikki&#10;Main: Dal Makhani, Paneer Lababdar, Butter Naan, Gulab Jmun"></textarea>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="mr-parse-btn">Parse &amp; Match Menu</button>
          <button type="button" class="btn btn-outline" id="mr-voice-btn">Speak (Voice Input)</button>
        </div>
      </div>

      <div id="mr-results-wrap"></div>
    `;

    $('mr-voice-btn').addEventListener('click', () => {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        alert('Voice recognition is not supported in this browser. Please paste text or upload a file.');
        return;
      }
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.onresult = (event) => {
        const transcript = Array.from(event.results).map((r) => r[0].transcript).join(', ');
        $('mr-text').value = [$('mr-text').value, transcript].filter(Boolean).join('\n');
      };
      rec.start();
    });

    $('mr-parse-btn').addEventListener('click', async () => {
      const opt = $('mr-target-fn').selectedOptions[0];
      const file = $('mr-file').files[0];
      const rawText = $('mr-text').value.trim();

      try {
        let data;
        if (file) {
          const fd = new FormData();
          fd.append('file', file);
          if (rawText) fd.append('rawText', rawText);
          if (opt) {
            fd.append('eventId', opt.dataset.event);
            fd.append('functionId', opt.value);
          }
          data = await api('/api/desk/menu-reader', { method: 'POST', body: fd });
        } else {
          data = await api('/api/desk/menu-reader', {
            method: 'POST',
            body: { rawText, sourceType: 'text' }
          });
        }

        if (data.requiresManualTextOrVisionKey) {
          $('mr-results-wrap').innerHTML = `<div class="alert alert-warn">${esc(data.message)}</div>`;
          return;
        }
        state.readerResult = data;
        renderReaderResults();
      } catch (err) {
        $('mr-results-wrap').innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
      }
    });

    if (state.readerResult) renderReaderResults();
  }

  function renderReaderResults() {
    const wrap = $('mr-results-wrap');
    const data = state.readerResult;
    if (!wrap || !data) return;

    const meta = data.eventMeta || {};
    const hasMeta = meta.date || meta.guests || meta.plate_rate;

    // Track user selections on each row
    if (!data._selections) {
      data._selections = data.results.map((r) => ({
        checked: r.status === 'matched',
        mode: r.status === 'matched' ? 'dish' : 'skip', // 'dish' | 'custom' | 'skip'
        dish: r.dish || null,
        customName: r.raw
      }));
    }

    const activeCount = data._selections.filter((s) => s.checked && s.mode !== 'skip').length;

    wrap.innerHTML = `
      ${
        hasMeta
          ? `<div class="card" style="margin-bottom:14px;background:var(--ivory-muted);">
               <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                 <div>
                   <strong>Extracted Event Details:</strong>
                   ${meta.date ? `Date: ${esc(meta.date)}` : ''}
                   ${meta.guests ? ` · Guests: ${meta.guests}` : ''}
                   ${meta.plate_rate ? ` · Rate: ₹${meta.plate_rate}` : ''}
                 </div>
                 <button type="button" class="btn btn-primary btn-sm" id="mr-apply-meta">Use These in Event</button>
               </div>
             </div>`
          : ''
      }

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <h3>Matched Lines (${data.matchedCount}/${data.totalLines})</h3>
          <button type="button" class="btn btn-gold" id="mr-confirm-add">Add ${activeCount} Dishes to Menu</button>
        </div>

        ${data.results
          .map((r, idx) => {
            const sel = data._selections[idx];
            const badge =
              sel.mode === 'skip'
                ? '<span class="chip chip-draft">Skipped</span>'
                : sel.mode === 'custom'
                ? '<span class="chip chip-sent">Keep as Typed</span>'
                : r.low_confidence
                ? `<span class="chip chip-sent">Low Confidence (${Math.round(r.confidence * 100)}%)</span>`
                : `<span class="chip chip-approved">Matched (${Math.round(r.confidence * 100)}%)</span>`;

            return `
              <div class="dish-tile" style="margin-bottom:8px;flex-direction:column;">
                <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                    <input type="checkbox" data-mr-chk="${idx}" ${sel.checked ? 'checked' : ''}>
                    <span><strong>${esc(r.raw)}</strong> → ${
                      sel.mode === 'dish' && sel.dish
                        ? `<strong>${esc(sel.dish.name_en)}</strong> (${esc(sel.dish.name_hi || '')})`
                        : sel.mode === 'custom'
                        ? `<em>${esc(sel.customName)} (Custom)</em>`
                        : '<em>Skipped</em>'
                    }</span>
                  </label>
                  ${badge}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                  ${(r.candidates || [])
                    .map(
                      (c) =>
                        `<button type="button" class="btn btn-outline btn-sm" data-mr-pick="${idx}" data-dish-id="${esc(c.id)}">${esc(c.name_en)}</button>`
                    )
                    .join('')}
                  <button type="button" class="btn btn-outline btn-sm" data-mr-custom="${idx}">Keep as typed</button>
                  <button type="button" class="btn btn-outline btn-sm" data-mr-skip="${idx}">Skip</button>
                </div>
              </div>`;
          })
          .join('')}
      </div>
    `;

    if ($('mr-apply-meta')) {
      $('mr-apply-meta').addEventListener('click', async () => {
        const fnId = $('mr-target-fn').value;
        const patch = {};
        if (meta.date) patch.function_date = meta.date;
        if (meta.guests) patch.guaranteed_guests = meta.guests;
        if (meta.plate_rate) patch.plate_rate = meta.plate_rate;
        await api(`/api/desk/functions/${fnId}`, { method: 'PATCH', body: patch });
        alert('Event details updated on the selected function.');
      });
    }

    wrap.querySelectorAll('[data-mr-chk]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const i = Number(chk.dataset.mrChk);
        data._selections[i].checked = chk.checked;
        if (chk.checked && data._selections[i].mode === 'skip') {
          data._selections[i].mode = data._selections[i].dish ? 'dish' : 'custom';
        }
        renderReaderResults();
      });
    });

    wrap.querySelectorAll('[data-mr-pick]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const i = Number(btn.dataset.mrPick);
        const dish = state.dishes.find((d) => d.id === btn.dataset.dishId);
        if (!dish) return;
        data._selections[i] = { checked: true, mode: 'dish', dish, customName: data.results[i].raw };
        // Remember user's disambiguation choice (F11.9)
        await api('/api/desk/menu-aliases', {
          method: 'POST',
          body: { rawText: data.results[i].raw, dishId: dish.id }
        }).catch(() => {});
        renderReaderResults();
      });
    });

    wrap.querySelectorAll('[data-mr-custom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.mrCustom);
        data._selections[i] = { checked: true, mode: 'custom', dish: null, customName: data.results[i].raw };
        renderReaderResults();
      });
    });

    wrap.querySelectorAll('[data-mr-skip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.mrSkip);
        data._selections[i].checked = false;
        data._selections[i].mode = 'skip';
        renderReaderResults();
      });
    });

    $('mr-confirm-add').addEventListener('click', async () => {
      const opt = $('mr-target-fn').selectedOptions[0];
      if (!opt) return alert('Create an event first.');
      const items = data._selections
        .filter((s) => s.checked && s.mode !== 'skip')
        .map((s) => (s.mode === 'dish' && s.dish ? { dish_id: s.dish.id } : { custom_name: s.customName }));

      if (!items.length) return alert('Select at least one dish to add.');
      await api(`/api/desk/functions/${opt.value}/menu`, {
        method: 'POST',
        body: { items }
      });
      state.readerResult = null;
      await refreshCoreData();
      await openEventWorkspace(opt.dataset.event, opt.value);
    });
  }

  /* ==========================================================================
   * 4. DISHES, PACKAGES & CUSTOMER REPLIES TAB (PRD F3.1 - F3.8, F11.10)
   * ======================================================================== */
  function renderLibraryTab(container) {
    const canSeeReplies = state.permissions.customerLinks === 'full';

    container.innerHTML = `
      <div class="pill-row">
        <button type="button" class="filter-pill ${state.librarySubTab === 'dishes' ? 'is-active' : ''}" data-lib-tab="dishes">Dishes (${state.dishes.length})</button>
        <button type="button" class="filter-pill ${state.librarySubTab === 'packages' ? 'is-active' : ''}" data-lib-tab="packages">Packages (${state.packages.length})</button>
        ${canSeeReplies ? `<button type="button" class="filter-pill ${state.librarySubTab === 'replies' ? 'is-active' : ''}" data-lib-tab="replies">Customer Replies (${state.approvals.filter((a) => a.status === 'pending_review').length} pending)</button>` : ''}
      </div>
      <div id="lib-body"></div>
    `;

    container.querySelectorAll('[data-lib-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.librarySubTab = b.dataset.libTab;
        renderLibraryTab(container);
      });
    });

    const body = $('lib-body');
    if (state.librarySubTab === 'dishes') renderDishesSubTab(body);
    else if (state.librarySubTab === 'packages') renderPackagesSubTab(body);
    else renderRepliesSubTab(body);
  }

  function renderDishesSubTab(body) {
    const canAdd = state.permissions.menu === 'full';
    const counts = new Map();
    state.dishes.forEach((d) => counts.set(d.category, (counts.get(d.category) || 0) + 1));

    const q = state.dishSearch.toLowerCase();
    const filtered = state.dishes.filter((d) => {
      if (state.dishCategoryFilter !== 'All' && d.category !== state.dishCategoryFilter) return false;
      if (!q) return true;
      return d.name_en.toLowerCase().includes(q) || (d.name_hi || '').includes(state.dishSearch) || (d.name_gu || '').includes(state.dishSearch);
    });

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <input id="lib-dish-search" class="input" style="width:100%;max-width:320px;flex:1 1 200px;" placeholder="Search dishes in EN / HI / GU..." value="${esc(state.dishSearch)}">
        ${canAdd ? `<button type="button" class="btn btn-primary btn-sm" id="btn-new-dish">+ Add Custom Dish</button>` : ''}
      </div>

      <div class="pill-row">
        <button type="button" class="filter-pill ${state.dishCategoryFilter === 'All' ? 'is-active' : ''}" data-cat="All">All (${state.dishes.length})</button>
        ${state.categories
          .map(
            (c) =>
              `<button type="button" class="filter-pill ${state.dishCategoryFilter === c ? 'is-active' : ''}" data-cat="${esc(c)}">${esc(c)} (${counts.get(c) || 0})</button>`
          )
          .join('')}
      </div>

      <div class="dish-grid">
        ${filtered
          .map(
            (d) => `
            <div class="dish-tile" style="cursor:pointer;" data-dish-detail="${esc(d.id)}">
              <div style="display:flex;gap:8px;align-items:flex-start;">
                <span class="diet-dot ${d.is_veg ? '' : 'nonveg'}" style="margin-top:4px;"></span>
                <div>
                  <div class="dish-tile-names">${esc(d.name_en)}</div>
                  <div class="dish-tile-sub">${esc([d.name_hi, d.name_gu].filter(Boolean).join(' · '))}</div>
                </div>
              </div>
              ${d.base_portion_cost !== undefined ? `<span class="badge-pill">₹${d.base_portion_cost}</span>` : ''}
            </div>`
          )
          .join('')}
      </div>
    `;

    $('lib-dish-search').addEventListener('input', (e) => {
      state.dishSearch = e.target.value;
      renderDishesSubTab(body);
    });
    if ($('btn-new-dish')) $('btn-new-dish').addEventListener('click', showNewDishModal);
    body.querySelectorAll('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        state.dishCategoryFilter = b.dataset.cat;
        renderDishesSubTab(body);
      });
    });
    body.querySelectorAll('[data-dish-detail]').forEach((el) => {
      el.addEventListener('click', () => showDishDetailModal(el.dataset.dishDetail));
    });
  }

  function showDishDetailModal(dishId) {
    const d = state.dishes.find((x) => x.id === dishId);
    if (!d) return;
    const canEditRecipe = state.permissions.menu === 'full' || state.permissions.menu === 'recipes';
    const isOwner = state.user.role === 'owner';

    openModal(
      d.name_en,
      `
      <div style="margin-bottom:12px;">
        <span class="badge-pill">${esc(d.category)} · ${d.is_veg ? 'Pure Veg' : 'Non-Veg'}</span>
        <div style="margin-top:6px;color:var(--muted);">${esc([d.name_hi, d.name_gu].filter(Boolean).join(' · '))}</div>
        ${d.base_portion_cost !== undefined ? `<div style="margin-top:6px;"><strong>Food Cost / Full Portion:</strong> ₹${d.base_portion_cost}</div>` : ''}
      </div>
      <h4 style="margin-bottom:8px;">Recipe Scaled for 100 Guests</h4>
      <div style="margin-bottom:14px;">
        ${(d.recipe_json || [])
          .map(
            (r) => `<div class="dish-tile" style="margin-bottom:6px;">
              <span>${esc(r.ingredient)}</span>
              <strong>${r.qty_per_100} ${esc(r.unit)} ${r.estimated_cost !== undefined ? `(₹${r.estimated_cost})` : ''}</strong>
            </div>`
          )
          .join('')}
      </div>
      ${
        canEditRecipe
          ? `<form id="edit-dish-form">
               ${isOwner ? `<div class="field"><label>Update Portion Cost (₹)</label><input id="ed-cost" type="number" class="input" value="${Number(d.base_portion_cost || 0)}"></div>` : ''}
               <div class="field"><label>Hindi Name</label><input id="ed-hi" class="input" value="${esc(d.name_hi || '')}"></div>
               <button type="submit" class="btn btn-primary btn-sm">Update Dish</button>
             </form>`
          : ''
      }`
    );

    if ($('edit-dish-form')) {
      $('edit-dish-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { name_hi: $('ed-hi').value.trim() };
        if (isOwner && $('ed-cost')) body.base_portion_cost = Number($('ed-cost').value || 0);
        await api(`/api/desk/dishes/${d.id}`, { method: 'PATCH', body });
        closeModal();
        await refreshCoreData();
        renderActiveTab();
      });
    }
  }

  function showNewDishModal() {
    openModal(
      'Add New Dish to Library',
      `<form id="new-dish-form">
        <div class="field"><label>Dish Name (English) *</label><input id="nd-en" class="input" required></div>
        <div class="grid-2">
          <div class="field"><label>Hindi Name</label><input id="nd-hi" class="input"></div>
          <div class="field"><label>Gujarati Name</label><input id="nd-gu" class="input"></div>
          <div class="field">
            <label>Category</label>
            <select id="nd-cat" class="select">${state.categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>Type</label>
            <select id="nd-veg" class="select"><option value="true">Veg</option><option value="false">Non-Veg</option></select>
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Add Dish</button>
      </form>`
    );

    $('new-dish-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/desk/dishes', {
        method: 'POST',
        body: {
          name_en: $('nd-en').value.trim(),
          name_hi: $('nd-hi').value.trim(),
          name_gu: $('nd-gu').value.trim(),
          category: $('nd-cat').value,
          is_veg: $('nd-veg').value === 'true'
        }
      });
      closeModal();
      await refreshCoreData();
      renderActiveTab();
    });
  }

  function renderPackagesSubTab(body) {
    body.innerHTML = `
      <div class="grid-2">
        ${state.packages
          .map(
            (p) => `
            <div class="card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <h3>${esc(p.name)}</h3>
                ${p.plate_rate !== undefined ? `<span class="badge-pill">₹${p.plate_rate} / plate</span>` : ''}
              </div>
              <p style="font-size:0.86rem;color:var(--muted);margin:8px 0;">${esc(p.description || '')}</p>
              <div style="font-size:0.8rem;font-weight:600;color:var(--forest);">${(p.dish_ids || []).length} included dishes</div>
            </div>`
          )
          .join('')}
      </div>
    `;
  }

  function renderRepliesSubTab(body) {
    if (!state.approvals.length) {
      body.innerHTML = `<div class="card"><p style="color:var(--muted);">No customer menu submissions yet.</p></div>`;
      return;
    }

    body.innerHTML = state.approvals
      .map(
        (a) => `
        <div class="card" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
            <div>
              <h3>${esc(a.eventTitle || 'Event')} · ${esc(a.functionName || '')}</h3>
              <div style="font-size:0.82rem;color:var(--muted);">Customer: ${esc(a.customerName || '')} · ${new Date(a.created_at).toLocaleString()}</div>
            </div>
            <span class="chip ${a.status === 'pending_review' ? 'chip-changes_requested' : 'chip-approved'}">${esc(a.status)}</span>
          </div>
          <div style="margin-top:10px;font-size:0.86rem;">
            ${a.removed_names?.length ? `<div><strong>Removed:</strong> ${esc(a.removed_names.join(', '))}</div>` : ''}
            ${a.added_names?.length ? `<div><strong>Asked to add:</strong> ${esc(a.added_names.join(', '))}</div>` : ''}
            ${a.custom_requests?.length ? `<div><strong>Custom requests:</strong> ${esc(a.custom_requests.join(', '))}</div>` : ''}
            ${a.customer_note ? `<div style="margin-top:4px;padding:8px;background:var(--ivory);border-radius:6px;"><strong>Customer wrote:</strong> "${esc(a.customer_note)}"</div>` : ''}
          </div>
          ${
            a.status === 'pending_review'
              ? `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
                   <button type="button" class="btn btn-primary btn-sm" data-rev-id="${esc(a.id)}" data-decision="accepted">Accept &amp; Mark Approved</button>
                   <button type="button" class="btn btn-outline btn-sm" data-rev-id="${esc(a.id)}" data-decision="rejected">Keep Our Menu</button>
                 </div>`
              : ''
          }
        </div>`
      )
      .join('');

    body.querySelectorAll('[data-rev-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/customer-approvals/${btn.dataset.revId}/review`, {
          method: 'POST',
          body: { decision: btn.dataset.decision }
        });
        await refreshCoreData();
        renderRepliesSubTab(body);
      });
    });
  }

  /* ==========================================================================
   * 5. SETTINGS & SECURITY TAB (PRD S2-S5, S10, S37, F10.3)
   * ======================================================================== */
  function hasFocusedInput(container) {
    const active = document.activeElement;
    return Boolean(active && container.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName));
  }

  async function renderSettingsTab(container, options = {}) {
    const isOwner = state.user.role === 'owner';
    const canSeeAudit = isOwner || state.user.role === 'accounts';
    const cached = state.tabCache.settings;

    if (cached && !options.force) {
      paintSettingsTab(container, cached, { isOwner, canSeeAudit });
    } else {
      container.innerHTML = `<div class="card"><h3>Security &amp; Settings</h3><p style="color:var(--muted);margin-top:8px;">Loading security controls &amp; sessions...</p></div>`;
    }

    const [sessRes, staffRes, auditRes] = await Promise.all([
      api('/api/auth/sessions'),
      isOwner ? api('/api/desk/staff') : Promise.resolve({ staff: [] }),
      canSeeAudit ? api('/api/desk/audit-logs') : Promise.resolve({ logs: [] })
    ]);
    const fresh = { sessRes, staffRes, auditRes };
    state.tabCache.settings = fresh;
    if (state.activeTab !== 'settings') return;
    if (!cached || options.force || (!hasFocusedInput(container) && JSON.stringify(cached) !== JSON.stringify(fresh))) {
      paintSettingsTab(container, fresh, { isOwner, canSeeAudit });
    }
  }

  function paintSettingsTab(container, { sessRes, staffRes, auditRes }, { isOwner, canSeeAudit }) {

    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <h3>Change Your Security PIN</h3>
          <form id="change-pin-form" style="margin-top:12px;">
            <div class="field"><label>Current PIN</label><input id="cp-old" type="password" class="input" required></div>
            <div class="field"><label>New 6+ Digit PIN</label><input id="cp-new" type="password" class="input" minlength="6" required></div>
            <button type="submit" class="btn btn-primary btn-sm">Update PIN</button>
          </form>
        </div>

        <div class="card">
          <h3>Active Sessions</h3>
          <div style="margin-top:10px;">
            ${(sessRes.sessions || [])
              .map(
                (s) => `<div class="dish-tile" style="margin-bottom:6px;">
                  <div>
                    <div class="dish-tile-names">${esc(s.device_label || 'Browser')} ${s.id === sessRes.currentSessionId ? '(Current)' : ''}</div>
                    <div class="dish-tile-sub">Last active: ${new Date(s.last_active_at).toLocaleString()}</div>
                  </div>
                  <button type="button" class="btn btn-outline btn-sm" data-revoke-sess="${esc(s.id)}">Revoke</button>
                </div>`
              )
              .join('')}
          </div>
        </div>
      </div>

      ${
        isOwner
          ? `<div class="grid-2" style="margin-top:16px;">
               <div class="card">
                 <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                   <h3>Staff Users &amp; Roles</h3>
                   <button type="button" class="btn btn-primary btn-sm" id="btn-add-staff">+ Add Staff</button>
                 </div>
                 ${(staffRes.staff || [])
                   .map(
                     (u) => `<div class="dish-tile" style="margin-bottom:8px;">
                       <div>
                         <div class="dish-tile-names">${esc(u.full_name)} <span class="badge-pill">${esc(u.role)}</span></div>
                         <div class="dish-tile-sub">${esc(u.mobile)} · ${u.locked_until && new Date(u.locked_until) > new Date() ? 'LOCKED' : u.is_active ? 'Active' : 'Disabled'}</div>
                       </div>
                       <div style="display:flex;gap:4px;">
                         ${u.locked_until ? `<button type="button" class="btn btn-outline btn-sm" data-unlock-staff="${esc(u.id)}">Unlock</button>` : ''}
                         ${u.id !== state.user.id ? `<button type="button" class="btn btn-outline btn-sm" data-toggle-staff="${esc(u.id)}" data-active="${u.is_active}">${u.is_active ? 'Disable' : 'Enable'}</button>` : ''}
                       </div>
                     </div>`
                   )
                   .join('')}
               </div>

               <div class="card">
                 <h3>Company &amp; Billing Settings</h3>
                 <form id="tenant-settings-form" style="margin-top:10px;">
                   <div class="field"><label>Company Name</label><input id="ts-name" class="input" value="${esc(state.tenant.company_name || '')}"></div>
                   <div class="field"><label>WhatsApp Reply Mobile</label><input id="ts-mobile" class="input" value="${esc(state.tenant.reply_mobile || '')}"></div>
                   <div class="field"><label>GSTIN</label><input id="ts-gstin" class="input" value="${esc(state.tenant.gstin || '')}"></div>
                   <div class="field"><label>FSSAI Licence</label><input id="ts-fssai" class="input" value="${esc(state.tenant.fssai_license || '')}"></div>
                   <div class="field"><label>UPI ID</label><input id="ts-upi" class="input" value="${esc(state.tenant.upi_id || '')}"></div>
                   <button type="submit" class="btn btn-primary btn-sm">Save Company Settings</button>
                 </form>
               </div>
             </div>`
          : ''
      }

      ${
        canSeeAudit
          ? `<div class="card" style="margin-top:16px;">
               <h3>Immutable Activity Log</h3>
               <div style="max-height:280px;overflow:auto;margin-top:10px;font-size:0.82rem;">
                 ${(auditRes.logs || [])
                   .slice(0, 50)
                   .map(
                     (l) => `<div style="padding:6px 0;border-bottom:1px solid var(--border);">
                       <strong>${esc(l.action)}</strong> · ${esc(l.actor_role)} · ${esc(l.entity_type)} · <span style="color:var(--muted);">${new Date(l.created_at).toLocaleString()}</span>
                     </div>`
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }
    `;

    $('change-pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/auth/change-pin', {
          method: 'POST',
          body: { currentPin: $('cp-old').value, newPin: $('cp-new').value }
        });
        $('cp-old').value = '';
        $('cp-new').value = '';
        alert('PIN updated successfully.');
      } catch (err) {
        alert(err.message);
      }
    });

    container.querySelectorAll('[data-revoke-sess]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/auth/sessions/${btn.dataset.revokeSess}`, { method: 'DELETE' });
        renderSettingsTab(container, { force: true });
      });
    });

    if ($('btn-add-staff')) {
      $('btn-add-staff').addEventListener('click', () => {
        openModal(
          'Add Staff User',
          `<form id="add-staff-form">
            <div class="field"><label>Full Name *</label><input id="as-name" class="input" required></div>
            <div class="field"><label>10-Digit Mobile *</label><input id="as-mobile" class="input" required></div>
            <div class="field">
              <label>Role</label>
              <select id="as-role" class="select">
                <option value="manager">Manager</option>
                <option value="kitchen">Kitchen (Head Cook / Ustad)</option>
                <option value="accounts">Accounts</option>
              </select>
            </div>
            <div class="field"><label>Initial 6+ Digit PIN *</label><input id="as-pin" type="password" class="input" minlength="6" required></div>
            <button type="submit" class="btn btn-primary btn-block">Create Staff User</button>
          </form>`
        );

        $('add-staff-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api('/api/desk/staff', {
              method: 'POST',
              body: {
                fullName: $('as-name').value.trim(),
                mobile: $('as-mobile').value.trim(),
                role: $('as-role').value,
                pin: $('as-pin').value.trim()
              }
            });
            closeModal();
            renderSettingsTab(container, { force: true });
          } catch (err) {
            alert(err.message);
          }
        });
      });
    }

    container.querySelectorAll('[data-unlock-staff]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/desk/staff/${btn.dataset.unlockStaff}`, { method: 'PATCH', body: { unlock: true } });
        renderSettingsTab(container, { force: true });
      });
    });

    container.querySelectorAll('[data-toggle-staff]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const isActive = btn.dataset.active === 'true';
        await api(`/api/desk/staff/${btn.dataset.toggleStaff}`, { method: 'PATCH', body: { is_active: !isActive } });
        renderSettingsTab(container, { force: true });
      });
    });

    if ($('tenant-settings-form')) {
      $('tenant-settings-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await api('/api/desk/settings', {
          method: 'PATCH',
          body: {
            company_name: $('ts-name').value.trim(),
            reply_mobile: $('ts-mobile').value.trim(),
            gstin: $('ts-gstin').value.trim(),
            fssai_license: $('ts-fssai').value.trim(),
            upi_id: $('ts-upi').value.trim()
          }
        });
        state.tenant = res.tenant;
        alert('Company settings saved.');
      });
    }
  }

  init();
})();

