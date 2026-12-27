const crypto = require('crypto');

// Anonymous browser-day identifiers expire with the 90-day retention window.
class Analytics {
  constructor(pool) { this.pool = pool; }
  async init() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS analytics_visitors (day DATE NOT NULL, browser_hash TEXT NOT NULL, PRIMARY KEY(day,browser_hash))`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS analytics_daily (day DATE PRIMARY KEY, solo_starts BIGINT NOT NULL DEFAULT 0)`);
  }
  async visit(id) {
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return false;
    const day = new Date().toISOString().slice(0,10);
    const hash = crypto.createHash('sha256').update(day + ':' + id).digest('hex');
    await this.pool.query('INSERT INTO analytics_visitors(day,browser_hash) VALUES($1,$2) ON CONFLICT DO NOTHING',[day,hash]);
    return true;
  }
  async soloStart() {
    await this.pool.query("INSERT INTO analytics_daily(day,solo_starts) VALUES((now() AT TIME ZONE 'UTC')::date,1) ON CONFLICT(day) DO UPDATE SET solo_starts=analytics_daily.solo_starts+1");
  }
  async summary() {
    const rows = await this.pool.query(`SELECT to_char(d.day,'YYYY-MM-DD') AS day, COALESCE(v.visitors,0)::int AS visitors, COALESCE(a.solo_starts,0)::int AS solo_starts FROM generate_series((now() AT TIME ZONE 'UTC')::date-29,(now() AT TIME ZONE 'UTC')::date,interval '1 day') d(day) LEFT JOIN (SELECT day,COUNT(*) AS visitors FROM analytics_visitors GROUP BY day) v ON v.day=d.day LEFT JOIN analytics_daily a ON a.day=d.day ORDER BY d.day DESC`);
    return rows.rows;
  }
  async prune() {
    await this.pool.query("DELETE FROM analytics_visitors WHERE day < (now() AT TIME ZONE 'UTC')::date - 90");
    await this.pool.query("DELETE FROM analytics_daily WHERE day < (now() AT TIME ZONE 'UTC')::date - 90");
  }
}
function isAnalyticsOwner(user, owner) {
  return /^[1-9][0-9]*$/.test(owner || '') && Boolean(user) && String(user.id) === owner;
}
module.exports = { Analytics, isAnalyticsOwner };
