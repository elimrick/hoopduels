const {DatabaseSync} = require('node:sqlite');
const {parentPort, workerData} = require('node:worker_threads');
const {PlayerStore} = require('./player-store');

const store = new PlayerStore({dbPath: workerData.dbPath});
store.startPlayerAllowlist = workerData.startPlayerAllowlist;
store.db = new DatabaseSync(workerData.dbPath);
try {
  store.db.exec('PRAGMA busy_timeout = 5000;');
  store.replaceFromData(workerData.data);
} finally {
  store.db.close();
}

const {playersByKey, teammatesByKey, looseKeyIndex, loosePreferredKey, allStarKeys} = store;
parentPort.postMessage({playersByKey, teammatesByKey, looseKeyIndex, loosePreferredKey, allStarKeys});
