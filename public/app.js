// Older iOS Safari versions can double-tap zoom despite touch-action.
(function preventDoubleTapZoom() {
  const tapInterval = 350;
  const tapRadius = 24;
  let start;
  let previousTap;

  function distance(a, b) {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  document.addEventListener('touchstart', (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null;
    if (!start) previousTap = null;
  }, {passive: true});

  document.addEventListener('touchcancel', () => {
    start = previousTap = null;
  }, {passive: true});

  document.addEventListener('touchend', (event) => {
    const end = event.changedTouches[0];
    const isTap = start && event.touches.length === 0 && end &&
      end.identifier === start.identifier && distance(start, end) < 8;
    start = null;
    if (!isTap) {
      previousTap = null;
      return;
    }

    if (previousTap && event.timeStamp - previousTap.time < tapInterval &&
        distance(previousTap.touch, end) < tapRadius && event.cancelable) {
      event.preventDefault();
      previousTap = null;
      return;
    }
    previousTap = {touch: end, time: event.timeStamp};
  }, {capture: true, passive: false});
})();

(async function markActiveNav() {
  const page = document.body.dataset.page;
  const MOBILE_MENU_BREAKPOINT = 900;
  let onlinePollTimer = null;
  let presenceTimer = null;
  let homeLeaderboardSort = 'rating';
  let profileChartRange = 'all';
  let lastProfileForChart = null;
  let profileChartCompactLayout = false;

  function applyActiveNav() {
    if (!page) return;
    const navPage = page === 'practice' ? 'play' : page;
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.classList.remove('active');
    });
    document.querySelectorAll('[data-nav]').forEach((el) => {
      if (el.dataset.nav === navPage) {
        el.classList.add('active');
      }
    });
  }

  function renderAuthNav(isSignedIn) {
    const root = document.documentElement;
    root.classList.remove('auth-signed-in', 'auth-signed-out');
    root.classList.add(isSignedIn ? 'auth-signed-in' : 'auth-signed-out');

    const authNavLink = document.getElementById('auth-nav-link');
    const existingCreate = document.getElementById('auth-nav-create');
    const profileNavLink = document.getElementById('auth-nav-profile');
    if (!authNavLink || !existingCreate || !profileNavLink) return;

    if (isSignedIn) {
      authNavLink.classList.add('is-hidden');
      existingCreate.classList.add('is-hidden');
      profileNavLink.classList.remove('is-hidden');
    } else {
      authNavLink.classList.remove('is-hidden');
      existingCreate.classList.remove('is-hidden');
      profileNavLink.classList.add('is-hidden');
    }
  }

  // Render auth nav immediately to avoid signed-in/signed-out flicker during async init.
  renderAuthNav(Boolean(localStorage.getItem('hoopduels_auth_token_v1')));
  applyActiveNav();

  const initialization = window.HoopState
    ? window.HoopState.init().catch(() => {})
    : Promise.resolve();
  if (!window.HoopState || !window.HoopState.getProfile().signedIn) {
    await initialization;
  }

  const profile = window.HoopState ? window.HoopState.getProfile() : null;
  const signedIn = profile ? profile.signedIn : false;
  renderAuthNav(signedIn);
  applyActiveNav();

  function wireMobileTopbar() {
    const layout = document.querySelector('.layout');
    const sidebar = document.querySelector('.sidebar');
    if (!layout || !sidebar) return;
    if (document.querySelector('.mobile-topbar')) return;

    const topbar = document.createElement('div');
    topbar.className = 'mobile-topbar';
    topbar.innerHTML = '<div class="mobile-brand" role="link" tabindex="0" aria-label="Go to home"><img class="brand-mark" src="/hoopduels-cyan-20261121.png" alt="" width="32" height="32"><span>HoopDuels</span></div><button class="mobile-menu-btn" type="button" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button>';
    document.body.insertBefore(topbar, layout);

    const toggleBtn = topbar.querySelector('.mobile-menu-btn');
    const mobileBrand = topbar.querySelector('.mobile-brand');
    if (!toggleBtn) return;

    const closeMenu = () => {
      document.body.classList.remove('mobile-nav-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.setAttribute('aria-label', 'Open menu');
    };

    toggleBtn.addEventListener('click', () => {
      const willOpen = !document.body.classList.contains('mobile-nav-open');
      document.body.classList.toggle('mobile-nav-open', willOpen);
      toggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      toggleBtn.setAttribute('aria-label', willOpen ? 'Close menu' : 'Open menu');
    });

    if (mobileBrand) {
      mobileBrand.addEventListener('click', () => {
        window.location.href = '/';
      });
      mobileBrand.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          window.location.href = '/';
        }
      });
    }

    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenu(); });

    sidebar.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        closeMenu();
      });
    });

    document.addEventListener('click', (event) => {
      if (window.innerWidth > MOBILE_MENU_BREAKPOINT) return;
      if (!document.body.classList.contains('mobile-nav-open')) return;
      if (sidebar.contains(event.target) || topbar.contains(event.target)) return;
      closeMenu();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > MOBILE_MENU_BREAKPOINT) {
        closeMenu();
      }
    });
  }

  function wireBrandHome() {
    const brand = document.querySelector('.sidebar .brand');
    if (!brand) return;
    brand.setAttribute('role', 'link');
    brand.setAttribute('tabindex', '0');
    brand.setAttribute('aria-label', 'Go to home');
    brand.addEventListener('click', () => {
      window.location.href = '/';
    });
    brand.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        window.location.href = '/';
      }
    });
  }

  wireMobileTopbar();
  wireBrandHome();
  wireViewportHeight();
  wirePresencePing();
  // A rotating browser-day identifier lets us count approximate daily visitors.
  try {
    const today = new Date().toISOString().slice(0, 10);
    const key = 'hoopduels_analytics_day';
    let value = JSON.parse(localStorage.getItem(key) || 'null');
    if (!value || value.day !== today) {
      if (!crypto.randomUUID) throw new Error('Secure browser identifier unavailable');
      value = { day: today, id: crypto.randomUUID() };
      localStorage.setItem(key, JSON.stringify(value));
    }
    fetch('/api/analytics/visit', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({browserDayId:value.id}),keepalive:true}).catch(() => {});
  } catch (_) { /* Gameplay remains available if browser storage is blocked. */ }

  if (!page) return;

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  }

  function formatElo(elo) {
    const value = Number(elo);
    return Number.isFinite(value) ? String(Math.round(value)) : '-';
  }

  function formatStreak(streak) {
    if (streak > 0) return `W${streak}`;
    if (streak < 0) return `L${Math.abs(streak)}`;
    return '0';
  }

  function formatBestWin(bestWinRank) {
    return bestWinRank == null ? '-' : String(Math.round(bestWinRank));
  }

  function formatJoinedDate(ts) {
    if (!ts) return '-';
    const date = new Date(ts);
    if (Number.isNaN(date.getTime())) return '-';
    return date.toLocaleDateString();
  }

  function renderHome() {
    const activeProfile = window.HoopState ? window.HoopState.getProfile() : null;
    if (!activeProfile) return;
    const isGuest = !activeProfile.signedIn;
    document.body.classList.remove('home-guest-layout');

    const topRow = document.getElementById('home-top-row');
    const secondaryGrid = document.getElementById('home-secondary-grid');
    const practiceCard = document.getElementById('home-practice-card');
    const historyCard = document.getElementById('home-history-card');
    const leaderboardCard = document.getElementById('home-leaderboard-card');

    if (topRow && secondaryGrid && practiceCard && historyCard && leaderboardCard) {
      historyCard.hidden = false;
      if (practiceCard.parentElement !== topRow) {
        topRow.appendChild(practiceCard);
      }
      if (historyCard.parentElement !== secondaryGrid) {
        secondaryGrid.insertBefore(historyCard, leaderboardCard);
      }
    }

    const homeTitle = document.getElementById('home-title');
    if (homeTitle) {
      if (activeProfile.signedIn) {
        const username = document.createElement('span');
        username.className = 'home-greeting-username';
        username.textContent = activeProfile.username;
        homeTitle.replaceChildren('Welcome back, ', username, '!');
      } else {
        homeTitle.innerHTML = 'Welcome to HoopDuels!<span class="eyebrow home-title-accent">The NBA Chain Game.</span>';
      }
    }
    setText(
      'practice-longest-chain',
      isGuest ? '-' : String(Number(activeProfile.practiceLongestChain) || 0)
    );

    if (isGuest) {
      setText('stat-rating', '-');
      setText('stat-wl', '-');
      setText('stat-streak', '-');
      setText('stat-peak', '-');
      setText('stat-best-win', '-');
      setText('stat-longest-chain', '-');
    } else {
      setText('stat-rating', formatElo(activeProfile.elo));
      setText('stat-wl', `${activeProfile.wins}-${activeProfile.losses}`);
      setText('stat-streak', formatStreak(activeProfile.streak));
      setText('stat-peak', formatElo(activeProfile.peakElo));
      setText('stat-best-win', formatBestWin(activeProfile.bestWin));
      setText('stat-longest-chain', Number(activeProfile.longestStreak) || 0);
    }

    const historyPreview = document.getElementById('history-preview');
    if (historyPreview) {
      historyPreview.innerHTML = '';
      if (isGuest) {
        historyPreview.textContent = 'Create an account to track games and stats.';
        historyPreview.className = 'list-empty create-account-note';
      } else {
        const recent = activeProfile.games.slice(0, 10);
        if (!recent.length) {
          historyPreview.textContent = 'No games played yet.';
          historyPreview.className = 'list-empty';
        } else {
          historyPreview.className = '';
          const wrap = document.createElement('div');
          wrap.className = 'home-table-wrap';

          const table = document.createElement('table');
          table.className = 'history-table home-history-table';

          const thead = document.createElement('thead');
          const headRow = document.createElement('tr');
          ['Result', 'Opponent', 'Rating', 'Record'].forEach((label) => {
            const th = document.createElement('th');
            th.textContent = label;
            headRow.appendChild(th);
          });
          thead.appendChild(headRow);
          table.appendChild(thead);

          const tbody = document.createElement('tbody');
          recent.forEach((g) => {
            const tr = document.createElement('tr');

            const wl = document.createElement('td');
            wl.textContent = g.won ? 'W' : 'L';
            wl.className = g.won ? 'history-wl win' : 'history-wl loss';

            const opp = document.createElement('td');
            opp.textContent = g.opponent;
            opp.className = 'history-opponent';

            const elo = document.createElement('td');
            elo.textContent = g.opponentRank == null ? '-' : String(Math.round(g.opponentRank));

            const record = document.createElement('td');
            record.textContent = g.opponentWins != null && g.opponentLosses != null
              ? `${g.opponentWins}-${g.opponentLosses}`
              : '-';

            tr.appendChild(wl);
            tr.appendChild(opp);
            tr.appendChild(elo);
            tr.appendChild(record);
            tbody.appendChild(tr);
          });
          table.appendChild(tbody);
          wrap.appendChild(table);
          historyPreview.appendChild(wrap);
        }
      }
    }

    const leaderboardPreview = document.getElementById('leaderboard-preview');
    if (leaderboardPreview && window.HoopState) {
      leaderboardPreview.innerHTML = '';
      const rows = window.HoopState.getLeaderboardRows();
      if (!rows.length) {
        leaderboardPreview.textContent = 'No players yet.';
        leaderboardPreview.className = 'list-empty';
      } else {
        leaderboardPreview.className = '';
        const wrap = document.createElement('div');
        wrap.className = 'home-table-wrap';

        const table = document.createElement('table');
        table.className = 'leaderboard-table home-leaderboard-table';

        const headRow = table.createTHead().insertRow();
        const tbody = table.createTBody();

        for (const label of ['Rank', 'Name', 'Rating', 'Solo']) {
          const heading = document.createElement('th');
          heading.scope = 'col';
          headRow.appendChild(heading);
          if (label === 'Rank' || label === 'Name') {
            heading.textContent = label;
            continue;
          }
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.sort = label.toLowerCase();
          button.textContent = label;
          const arrow = document.createElement('span');
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '↓';
          button.appendChild(arrow);
          button.addEventListener('click', () => {
            homeLeaderboardSort = button.dataset.sort;
            paintPreview();
          });
          heading.appendChild(button);
        }

        function paintPreview() {
          headRow.querySelectorAll('[data-sort]').forEach(button => {
            const selected = button.dataset.sort === homeLeaderboardSort;
            const heading = button.closest('th');
            if (selected) heading.setAttribute('aria-sort', 'descending');
            else heading.removeAttribute('aria-sort');
            button.querySelector('span').hidden = !selected;
          });

          const top = window.HoopLeaderboard.rankRows(rows, homeLeaderboardSort).slice(0, 10);
          tbody.replaceChildren();
          for (const row of top) {
            const tr = tbody.insertRow();
            if (row.isYou) tr.classList.add('leaderboard-row-you');
            tr.insertCell().textContent = String(row.rank);
            const name = tr.insertCell();
            name.textContent = row.username;
            name.className = row.isYou ? 'leaderboard-name leaderboard-name-you' : 'leaderboard-name';
            tr.insertCell().textContent = formatElo(row.elo);
            tr.insertCell().textContent = (row.practiceLongestChain || 0).toLocaleString();
          }
        }

        paintPreview();
        wrap.appendChild(table);
        leaderboardPreview.appendChild(wrap);
      }
    }

    const onlineEl = document.getElementById('online-count');
    if (onlineEl && !onlinePollTimer) {
      const updateOnline = () => {
        fetch('/api/online')
          .then((res) => (res.ok ? res.json() : null))
          .then((payload) => {
            const online = payload ? Number(payload.online) : NaN;
            onlineEl.textContent = Number.isFinite(online) && online >= 0 ? `${online} Online` : '0 Online';
          })
          .catch(() => {
            onlineEl.textContent = '0 Online';
          });
      };

      if (onlinePollTimer) {
        clearInterval(onlinePollTimer);
        onlinePollTimer = null;
      }
      updateOnline();
      onlinePollTimer = setInterval(updateOnline, 5000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) updateOnline();
      });
    }
  }

  function renderProfileChart(activeProfile) {
    const chartEl = document.getElementById('profile-elo-chart');
    if (!chartEl) return;

    const games = Array.isArray(activeProfile.games) ? activeProfile.games : [];
    lastProfileForChart = activeProfile;
    const now = Date.now();
    const rangeCutoff = profileChartRange === 'month'
      ? now - (30 * 24 * 60 * 60 * 1000)
      : profileChartRange === 'year'
        ? now - (365 * 24 * 60 * 60 * 1000)
        : null;
    const rankedGames = games
      .filter((g) => g && g.ranked === true)
      .filter((g) => Number.isFinite(Number(g.eloAfter)) && Number(g.eloAfter) > 0)
      .filter((g) => !rangeCutoff || !Number.isFinite(Number(g.at)) || Number(g.at) >= rangeCutoff)
      .slice()
      .sort((a, b) => {
        const aAt = Number.isFinite(Number(a.at)) ? Number(a.at) : 0;
        const bAt = Number.isFinite(Number(b.at)) ? Number(b.at) : 0;
        return aAt - bAt;
      });

    chartEl.innerHTML = '';
    if (!rankedGames.length) {
      chartEl.innerHTML = `
        <div class="profile-elo-chart-meta">
          <strong>Rating Progression</strong>
          <div class="profile-elo-range-tabs${profileChartCompactLayout ? ' is-compact' : ''}" role="tablist" aria-label="Rating progression range">
            <button class="btn btn-compact${profileChartRange === 'month' ? ' is-selected' : ''}" data-profile-range="month" type="button">Month</button>
            <button class="btn btn-compact${profileChartRange === 'year' ? ' is-selected' : ''}" data-profile-range="year" type="button">Year</button>
            <button class="btn btn-compact${profileChartRange === 'all' ? ' is-selected' : ''}" data-profile-range="all" type="button">All Time</button>
          </div>
        </div>
        <p class="list-empty">Play ranked account-vs-account games in this range to see your Rating progression.</p>
      `;
      wireProfileChartRangeButtons();
      updateProfileChartLayout();
      return;
    }

    const startValue = Number.isFinite(Number(rankedGames[0].eloBefore)) && Number(rankedGames[0].eloBefore) > 0
      ? Number(rankedGames[0].eloBefore)
      : Number(rankedGames[0].eloAfter);
    const values = [startValue, ...rankedGames.map((g) => Number(g.eloAfter))];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);
    const shellWidth = Math.max(320, Math.round(chartEl.clientWidth || 720));
    const width = Math.max(360, shellWidth - 12);
    const height = 200;
    const padX = 16;
    const padY = 16;
    const innerW = width - (padX * 2);
    const innerH = height - (padY * 2);

    const yFor = (v) => padY + innerH - (((v - min) / span) * innerH);
    const points = values.map((v, i) => {
      const x = padX + ((innerW * i) / Math.max(1, values.length - 1));
      const y = yFor(v);
      return `${x},${y}`;
    }).join(' ');

    const mid = Math.round((min + max) / 2);
    const ticks = [Math.round(max), mid, Math.round(min)];
    const gridLines = ticks.map((value) => {
      const y = yFor(value);
      return `
        <line x1="${padX}" y1="${y}" x2="${width - padX}" y2="${y}" stroke="var(--line)" stroke-width="1"></line>
      `;
    }).join('');

    chartEl.innerHTML = `
      <div class="profile-elo-chart-meta">
        <strong>Rating Progression</strong>
        <div class="profile-elo-range-tabs${profileChartCompactLayout ? ' is-compact' : ''}" role="tablist" aria-label="Rating progression range">
          <button class="btn btn-compact${profileChartRange === 'month' ? ' is-selected' : ''}" data-profile-range="month" type="button">Month</button>
          <button class="btn btn-compact${profileChartRange === 'year' ? ' is-selected' : ''}" data-profile-range="year" type="button">Year</button>
          <button class="btn btn-compact${profileChartRange === 'all' ? ' is-selected' : ''}" data-profile-range="all" type="button">All Time</button>
        </div>
      </div>
      <div class="profile-elo-chart-shell">
        <div class="profile-elo-axis" aria-hidden="true">
          <span>${Math.round(max)}</span>
          <span>${Math.round(mid)}</span>
          <span>${Math.round(min)}</span>
        </div>
        <svg viewBox="0 0 ${width} ${height}" class="profile-elo-svg" role="img" aria-label="Rating progression chart">
          ${gridLines}
          <polyline points="${points}" fill="none" stroke="var(--accent-blue)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>
        </svg>
      </div>
    `;
    wireProfileChartRangeButtons();
    updateProfileChartLayout();
  }

  function updateProfileChartLayout() {
    const chartEl = document.getElementById('profile-elo-chart');
    if (!chartEl) return;
    const meta = chartEl.querySelector('.profile-elo-chart-meta');
    const title = meta ? meta.querySelector('strong') : null;
    const tabs = meta ? meta.querySelector('.profile-elo-range-tabs') : null;
    if (!meta || !title || !tabs) return;

    meta.classList.remove('is-compact');
    tabs.classList.remove('is-compact');
    const tabsNaturalWidth = Math.min(360, Math.max(tabs.scrollWidth, tabs.offsetWidth));
    const compact = meta.clientWidth < (title.scrollWidth + tabsNaturalWidth + 28);
    profileChartCompactLayout = compact;
    meta.classList.toggle('is-compact', compact);
    tabs.classList.toggle('is-compact', compact);
  }

  function wireProfileChartRangeButtons() {
    document.querySelectorAll('[data-profile-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextRange = btn.dataset.profileRange;
        if (!nextRange || nextRange === profileChartRange) return;
        profileChartRange = nextRange;
        if (lastProfileForChart) renderProfileChart(lastProfileForChart);
      });
    });
  }

  function renderLeaderboard() {
    const container = document.getElementById('leaderboard-list');
    if (container && window.HoopState && window.HoopLeaderboard) {
      window.HoopLeaderboard.mount(container, window.HoopState.getLeaderboardRows());
    }
  }

  function renderHistory() {
    const activeProfile = window.HoopState ? window.HoopState.getProfile() : null;
    if (!activeProfile) return;
    const container = document.getElementById('history-list-page');
    if (!container) return;

    container.innerHTML = '';
    if (!activeProfile.signedIn) {
      const empty = document.createElement('p');
      empty.className = 'list-empty create-account-note';
      empty.textContent = 'Create an account to track games and stats.';
      container.appendChild(empty);
      return;
    }

    if (!activeProfile.games.length) {
      const empty = document.createElement('p');
      empty.className = 'list-empty';
      empty.textContent = 'No saved games yet.';
      container.appendChild(empty);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'page-table-wrap';
    const table = document.createElement('table');
    table.className = 'leaderboard-table history-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Result', 'Opponent', 'Rating', 'Record'].forEach((label) => {
      const th = document.createElement('th');
      th.textContent = label;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    activeProfile.games.forEach((g) => {
      const tr = document.createElement('tr');

      const wl = document.createElement('td');
      wl.textContent = g.won ? 'W' : 'L';
      wl.className = g.won ? 'history-wl win' : 'history-wl loss';

      const opp = document.createElement('td');
      opp.textContent = g.opponent;
      opp.className = 'history-opponent';

      const elo = document.createElement('td');
      elo.textContent = g.opponentRank == null ? '-' : String(Math.round(g.opponentRank));

      const record = document.createElement('td');
      record.textContent = g.opponentWins != null && g.opponentLosses != null
        ? `${g.opponentWins}-${g.opponentLosses}`
        : '-';

      tr.appendChild(wl);
      tr.appendChild(opp);
      tr.appendChild(elo);
      tr.appendChild(record);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    container.appendChild(wrap);
    const search=document.getElementById('history-search');
    if(search) {
      const filter=()=>{const key=search.value.trim().toLowerCase();let count=0;
        [...tbody.rows].forEach((row,index)=>{row.hidden=!activeProfile.games[index].opponent.toLowerCase().includes(key);if(!row.hidden)count++;});
        table.hidden=count===0;document.getElementById('history-search-empty').hidden=count!==0;
      };
      search.oninput=filter;filter();
    }
  }

  function renderProfile() {
    const activeProfile = window.HoopState ? window.HoopState.getProfile() : null;
    if (!activeProfile) return;
    setText('profile-page-title', activeProfile.signedIn ? activeProfile.username : 'Guest');
    setText('profile-joined', formatJoinedDate(activeProfile.joinedAt));
    const actions = document.getElementById('profile-account-actions');
    if (actions) actions.hidden = !activeProfile.signedIn;
    if (!activeProfile.signedIn) {
      setText('profile-rank', '-');
      setText('profile-peak-rank', '-');
      setText('profile-wl', '-');
      setText('profile-streak', '-');
      setText('profile-best-win', '-');
      setText('profile-longest-chain', '-');
    } else {
      setText('profile-rank', formatElo(activeProfile.elo));
      setText('profile-peak-rank', formatElo(activeProfile.peakElo));
      setText('profile-wl', `${activeProfile.wins}-${activeProfile.losses}`);
      setText('profile-streak', formatStreak(activeProfile.streak));
      setText('profile-best-win', formatBestWin(activeProfile.bestWin));
      setText('profile-longest-chain', Number(activeProfile.longestStreak) || 0);
    }
    renderProfileChart(activeProfile);
  }

  window.addEventListener('resize', () => {
    if (page === 'profile' && lastProfileForChart) {
      renderProfileChart(lastProfileForChart);
    }
  });

  function wirePresencePing() {
    if (!window.HoopState || typeof window.HoopState.getClientId !== 'function') return;
    const clientId = window.HoopState.getClientId();
    if (!clientId) return;

    const ping = () => {
      fetch('/api/online/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer '+(window.HoopState.getToken()||'') },
        body: JSON.stringify({ clientId })
      }).catch(() => {});
    };

    const bye = () => {
      try {
        if (navigator && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([JSON.stringify({ clientId })], { type: 'application/json' });
          navigator.sendBeacon('/api/online/bye', blob);
          return;
        }
      } catch (_) {
      }
      fetch('/api/online/bye', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
        keepalive: true
      }).catch(() => {});
    };

    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = null;
    }
    ping();
    presenceTimer = setInterval(ping, 5000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ping();
    });
    window.addEventListener('pagehide', bye);
    window.addEventListener('beforeunload', bye);
  }

  function wireViewportHeight() {
    let stableHeight = window.innerHeight;
    const setVh = () => {
      const inner = Math.max(0, Math.round(window.innerHeight || 0));
      const vv = window.visualViewport
        ? Math.max(0, Math.round((window.visualViewport.height || 0) + (window.visualViewport.offsetTop || 0)))
        : inner;
      const active = document.activeElement;
      const isTyping = Boolean(
        active
        && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')
      );
      const keyboardLikelyOpen = isTyping && inner - vv > 120;

      if (!keyboardLikelyOpen && inner > 0) {
        stableHeight = inner;
      }
      const h = keyboardLikelyOpen ? stableHeight : Math.max(inner, vv);
      document.documentElement.style.setProperty('--app-vh', `${h}px`);
    };
    window.HoopSetViewportHeight = setVh;
    setVh();
    window.addEventListener('resize', setVh);
    window.addEventListener('pageshow', setVh);
    window.addEventListener('orientationchange', () => setTimeout(setVh, 150));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', setVh);
      window.visualViewport.addEventListener('scroll', setVh);
    }
    document.addEventListener('focusin', () => {
      setTimeout(setVh, 60);
    });
    document.addEventListener('focusout', () => {
      setTimeout(setVh, 80);
      setTimeout(setVh, 260);
    });
  }

  function wireSignIn() {
    if (!window.HoopState) return;
    const signInButton = document.getElementById('signin-btn');
    const signUpButton = document.getElementById('signup-btn');
    const pageMode = signUpButton ? 'signup' : 'signin';
    const usernameInput = document.getElementById('signin-username');
    const passwordInput = document.getElementById('signin-password');
    const usernameError = document.getElementById('signin-username-error');
    const passwordError = document.getElementById('signin-password-error');
    const message = document.getElementById('signin-message');
    if (!usernameInput || !passwordInput) return;

    const passwordToggle = document.getElementById('password-toggle');
    passwordToggle?.addEventListener('click', () => {
      const show = passwordInput.type === 'password';
      passwordInput.type = show ? 'text' : 'password';
      passwordToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      passwordToggle.setAttribute('aria-pressed', String(show));
    });

    const activeProfile = window.HoopState.getProfile();
    if (activeProfile && activeProfile.signedIn && activeProfile.username && activeProfile.username !== 'Guest') {
      usernameInput.value = activeProfile.username;
    }

    const setMessage = (text) => {
      if (!message) return;
      message.textContent = text || '';
    };

    const setUsernameError = (text) => {
      if (!usernameError) return;
      usernameError.textContent = text || '';
    };

    const setPasswordError = (text) => {
      if (!passwordError) return;
      passwordError.textContent = text || '';
    };

    const clearFieldErrors = () => {
      setUsernameError('');
      setPasswordError('');
    };

    const setLoading = (loading) => {
      if (signInButton) signInButton.disabled = loading;
      if (signUpButton) signUpButton.disabled = loading;
    };

    const submitAuth = async (mode) => {
      const username = usernameInput.value.trim();
      const password = passwordInput.value;
      clearFieldErrors();
      setMessage('');
      if (mode === 'signup') {
        if (username.length < 2) {
          setUsernameError('Username must be at least 2 characters.');
          return;
        }
        if (!/^[A-Za-z0-9]+$/.test(username)) {
          setUsernameError('Username can only use letters and numbers.');
          return;
        }
        if (!password || password.length < 4 || password.length > 72) {
          setPasswordError('Password must be 4-72 characters.');
          return;
        }
        if (!/^[\x20-\x7E]+$/.test(password)) {
          setPasswordError('Password can only use standard keyboard characters.');
          return;
        }
      } else {
        if (username.length < 2) {
          setUsernameError('Enter a valid username.');
          return;
        }
        if (!password) {
          setPasswordError('Enter your password.');
          return;
        }
      }

      try {
        setLoading(true);
        setMessage(mode === 'signup' ? 'Creating account...' : 'Signing in...');
        if (mode === 'signup') {
          const verification = window.HoopSignupVerification.getToken();
          await window.HoopState.signUp(username, password, verification);
        } else {
          await window.HoopState.signIn(username, password);
        }
        window.location.href = '/profile';
      } catch (error) {
        const raw = error && error.message ? error.message : '';
        if (mode === 'signup') {
          window.HoopSignupVerification?.reset();
          if (/already taken/i.test(raw)) {
            setUsernameError('Username is already taken.');
            setMessage('');
          } else if (/username must be at least 2/i.test(raw)) {
            setUsernameError('Username must be at least 2 characters.');
            setMessage('');
          } else if (/username can only use letters and numbers/i.test(raw)) {
            setUsernameError('Username can only use letters and numbers.');
            setMessage('');
          } else if (/username is not allowed/i.test(raw)) {
            setUsernameError('That username is not allowed.');
            setMessage('');
          } else if (/password can only use standard keyboard characters/i.test(raw)) {
            setPasswordError('Password can only use standard keyboard characters.');
            setMessage('');
          } else if (/password must be 4-72/i.test(raw) || /password/i.test(raw)) {
            setPasswordError('Password must be 4-72 characters.');
            setMessage('');
          } else if (raw) {
            setMessage(raw);
          } else {
            setMessage('Could not create account.');
          }
        } else if (/invalid username or password/i.test(raw)) {
          setPasswordError('Invalid username or password.');
          setMessage('');
        } else if (raw) {
          setMessage(raw);
        } else {
          setMessage('Authentication failed.');
        }
      } finally {
        setLoading(false);
      }
    };

    if (signInButton) {
      signInButton.addEventListener('click', () => submitAuth('signin'));
    }
    if (signUpButton) {
      signUpButton.addEventListener('click', () => submitAuth('signup'));
    }
    usernameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        submitAuth(pageMode);
      }
    });
    passwordInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        submitAuth(pageMode);
      }
    });
  }

  function wireSignOut() {
    if (!window.HoopState) return;
    const signOutButton = document.getElementById('signout-btn');
    if (!signOutButton) return;
    signOutButton.addEventListener('click', async () => {
      if (!window.confirm('Are you sure you want to sign out?')) return;
      try {
        await window.HoopState.signOut();
        window.location.href = '/signin';
      } catch (error) {
        window.alert(error.message);
      }
    });
  }

  function wireDeleteAccount() {
    const button = document.getElementById('delete-account-btn');
    if (!button || !window.HoopState) return;
    button.addEventListener('click', async () => {
      if (!window.confirm('Permanently delete your account, game history, and friends list? This cannot be undone.')) return;
      button.disabled = true;
      try {
        await window.HoopState.deleteAccount();
        window.location.replace('/');
      } catch (error) {
        button.disabled = false;
        window.alert(error.message);
      }
    });
  }

  function wireHomeFindGame() {
    const findBtn = document.getElementById('find-game-home-btn');
    const overlay = document.getElementById('matchmaking-overlay');
    const cancelBtn = document.getElementById('cancel-matchmaking-btn');
    const status = document.getElementById('matchmaking-status');
    if (!findBtn || !overlay || !cancelBtn || !status) return;

    let matchmakingSocket = null;
    let isSearching = false;
    let ignoreNextDisconnect = false;
    let matched = false;
    let disconnectNoticeTimer = null;

    const clearDisconnectNotice = () => {
      if (disconnectNoticeTimer) {
        clearTimeout(disconnectNoticeTimer);
        disconnectNoticeTimer = null;
      }
    };

    const closeOverlay = () => {
      overlay.hidden = true;
      isSearching = false;
      matched = false;
      clearDisconnectNotice();
      ignoreNextDisconnect = true;
      if (matchmakingSocket) {
        matchmakingSocket.emit('matchmaking:leave');
        matchmakingSocket.disconnect();
        matchmakingSocket = null;
      }
    };

    findBtn.addEventListener('click', () => {
      if (isSearching) return;
      if (typeof io !== 'function' || !window.HoopState) {
        status.textContent = 'Matchmaking unavailable.';
        overlay.hidden = false;
        return;
      }

      isSearching = true;
      matched = false;
      clearDisconnectNotice();
      overlay.hidden = false;
      status.textContent = 'Connecting to matchmaking...';

      const profile = window.HoopState.getProfile();
      const playerId = window.HoopState.getClientId();
      const displayName = profile && profile.username ? profile.username : '';
      const token = window.HoopState.getToken ? (window.HoopState.getToken() || '') : '';

      matchmakingSocket = io({ auth: { playerId, token } });

      matchmakingSocket.on('connect', () => {
        clearDisconnectNotice();
        if (displayName) {
          matchmakingSocket.emit('user:set-name', displayName);
        }
        matchmakingSocket.emit('matchmaking:join');
      });

      matchmakingSocket.on('auth:invalid', () => {
        if (window.HoopState && typeof window.HoopState.signOut === 'function') {
          window.HoopState.signOut().catch(() => {});
        }
        status.textContent = 'Your session expired. Please sign in again.';
        isSearching = false;
      });

      matchmakingSocket.on('matchmaking:queued', () => {
        status.textContent = 'Searching for opponent...';
      });

      matchmakingSocket.on('game:state', () => {
        if (matched) return;
        matched = true;
        clearDisconnectNotice();
        status.textContent = 'Opponent found. Entering duel...';
        window.location.href = '/game';
      });

      matchmakingSocket.on('matchmaking:error', (msg) => {
        clearDisconnectNotice();
        status.textContent = msg || 'Matchmaking error.';
      });

      matchmakingSocket.on('disconnect', () => {
        if (ignoreNextDisconnect) {
          ignoreNextDisconnect = false;
        }
        clearDisconnectNotice();
      });

      matchmakingSocket.on('connect_error', () => {
        clearDisconnectNotice();
        if (isSearching && !matched) {
          status.textContent = 'Disconnected. Try again.';
          isSearching = false;
        }
      });
    });

    cancelBtn.addEventListener('click', closeOverlay);
  }

  function wirePracticeEntry() {
    const btn = document.getElementById('enter-practice-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      window.location.href = '/practice';
    });
  }

  function renderPage() {
    if (page === 'play') renderHome();
    if (page === 'leaderboard') renderLeaderboard();
    if (page === 'history' || page === 'profile') renderHistory();
    if (page === 'profile') renderProfile();
  }
  renderPage();
  document.documentElement.classList.add('app-ready');
  if (page === 'signin' || page === 'createaccount') wireSignIn();
  if (page === 'play') wireHomeFindGame();
  if (page === 'play') wirePracticeEntry();
  if (page === 'play' && !document.getElementById('find-game-home-btn')) {
  }
  wireSignOut();
  wireDeleteAccount();
  await initialization;
  renderAuthNav(Boolean(window.HoopState && window.HoopState.getProfile().signedIn));
  renderPage();
})();
