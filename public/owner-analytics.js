(async function () {
  const status = document.getElementById('status');
  const content = document.getElementById('content');
  async function refresh() {
    const token = window.HoopState && window.HoopState.getToken();
    if (!token) { status.textContent = 'Sign in with the owner account to view this dashboard.'; content.hidden = true; return; }
    try {
      const response = await fetch('/api/analytics/summary', {headers:{Authorization:'Bearer ' + token},cache:'no-store'});
      if (!response.ok) { status.textContent = response.status === 403 ? 'This dashboard is available only to the owner account.' : 'Activity is temporarily unavailable or not configured.'; content.hidden = true; return; }
      const data = await response.json();
      const rows = data.days;
      document.getElementById('visitors').textContent = rows[0].visitors.toLocaleString();
      document.getElementById('solo').textContent = rows[0].solo_starts.toLocaleString();
      const body = document.getElementById('days');
      body.replaceChildren();
      for (const day of rows) {
        const row = document.createElement('tr');
        for (const value of [day.day, day.visitors.toLocaleString(), day.solo_starts.toLocaleString()]) {
          const cell = document.createElement('td'); cell.textContent = value; row.appendChild(cell);
        }
        body.appendChild(row);
      }
      content.hidden = false;
      status.textContent = 'Updated ' + new Date().toLocaleTimeString();
    } catch (_) { status.textContent = 'Could not load activity. Try refreshing.'; }
  }
  document.getElementById('refresh').addEventListener('click', refresh);
  await refresh();
  setInterval(refresh, 60000);
})();
