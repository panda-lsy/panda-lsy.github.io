import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, Response } from 'miniflare';

test('draft visibility and article state transitions', async t => {
  const mf = new Miniflare({
    modules: true, scriptPath: 'worker.js', compatibilityDate: '2026-06-01',
    d1Databases: ['DB'], logRequests: false,
    outboundService: () => Response.json({ id: 1, login: 'panda-lsy' }),
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const sql = await readFile('migrations/0001_initial.sql', 'utf8');
  for (const statement of sql.split(';').filter(s => s.trim())) await db.prepare(statement).run();
  async function api(path, method = 'GET', body, admin = true, status = 200) {
    const res = await mf.dispatchFetch('https://example.test/api/posts' + path, {
      method, headers: admin ? { Authorization: 'Bearer local' } : {},
      body: body && JSON.stringify(body),
    });
    assert.equal(res.status, status);
    return res.json();
  }
  const post = await api('', 'POST', { title: 'A', labels: ['Qwen'], isDraft: true }, true, 201);
  const path = '/' + post.id;
  assert.equal(post.isDraft, true);
  assert.equal((await api('?state=all')).total, 1);
  await api('?state=all', 'GET', null, false, 401);
  await api(path, 'PATCH', { isDraft: false }, false, 401);
  await api(path, 'GET', null, false, 404);
  await api(path, 'PATCH', { labels: ['new'], body: 'new text' });
  assert.equal((await api('', 'GET', null, false)).total, 0);
  const published = await api(path, 'PATCH', { isDraft: false });
  assert.deepEqual(published.labels, ['new']);
  assert.equal((await api(path, 'GET', null, false)).body, 'new text');
  assert.equal((await api('', 'GET', null, false)).total, 1);
  await api(path, 'PATCH', { isDraft: true });
  await api(path, 'PATCH', { state: 'closed' });
  assert.equal((await api(path, 'PATCH', { state: 'open' })).isDraft, true);
  await api(path, 'GET', null, false, 404);
  const legacy = await api('', 'POST', { title: 'Old', labels: ['draft'] }, true, 201);
  assert.equal(legacy.isDraft, true);
  await api(path, 'PATCH', { isDraft: 'false' }, true, 400);
});
