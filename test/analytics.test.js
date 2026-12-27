const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Analytics, isAnalyticsOwner } = require('../lib/analytics');

test('owner checks require a configured immutable user id', () => {
  assert.equal(isAnalyticsOwner({ id: 7 }, '7'), true);
  for (const [user, owner] of [[null,'7'],[{id:8},'7'],[{id:7},''],[{id:7},'007']]) assert.equal(isAnalyticsOwner(user, owner), false);
});
test('visitor recording accepts only a daily UUID and never stores the raw identifier', async () => {
  const calls=[]; const a=new Analytics({query:async (...args)=>calls.push(args)});
  assert.equal(await a.visit('bad'),false); assert.equal(calls.length,0);
  const id='123e4567-e89b-42d3-a456-426614174000';
  assert.equal(await a.visit(id),true); assert.equal(calls.length,1);
  assert.match(calls[0][1][0],/^\d{4}-\d{2}-\d{2}$/);
  assert.match(calls[0][1][1],/^[a-f0-9]{64}$/);
  assert.notEqual(calls[0][1][1],id);
  assert.match(calls[0][0],/ON CONFLICT DO NOTHING/);
});
test('solo starts are incremented atomically', async () => {
  let q=''; const a=new Analytics({query:async sql=>{q=sql}});
  await a.soloStart(); assert.match(q,/ON CONFLICT\(day\) DO UPDATE/);
});
