import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, Response } from 'miniflare';

test('GitHub session, anonymous published page views, admin summaries and R2 usage', async t => {
  const mf = new Miniflare({
    modules: true, scriptPath: 'worker.js', compatibilityDate: '2026-06-01',
    d1Databases: ['DB'], r2Buckets: ['MEDIA_BUCKET'], logRequests: false,
    bindings: { GITHUB_CLIENT_ID: 'local', GITHUB_CLIENT_SECRET: 'test' },
    outboundService: async request => {
      const url = new URL(request.url);
      if (url.pathname === '/login/oauth/access_token') {
        const data = await request.json();
        assert.equal(data.code_verifier, 'verifier');
        assert.equal(data.redirect_uri, 'https://shengxia.me/');
        return Response.json({ access_token: 'test' });
      }
      const login = request.headers.get('Authorization').slice(7);
      if (login === 'expired') return new Response(null, { status: 401 });
      if (login === 'outage') return new Response(null, { status: 503 });
      if (url.pathname === '/user') return Response.json({ login });
      return new Response(null, { status: login === 'collab' ? 204 : 404 });
    },
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const bucket = await mf.getR2Bucket('MEDIA_BUCKET');
  for (const name of ['0001_initial', '0004_daily_views']) {
    const sql = await readFile('migrations/' + name + '.sql', 'utf8');
    for (const statement of sql.split(';').filter(s => s.trim())) await db.prepare(statement).run();
  }
  const api = async (path, user, status = 200, body, origin = 'https://shengxia.me') => {
    const headers = { Origin: origin };
    if (user) headers.Authorization = 'Bearer ' + user;
    const res = await mf.dispatchFetch('https://example.test/' + path, {
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers,
    });
    const text = await res.text();
    assert.equal(res.status, status, text);
    if (status === 200) assert.match(res.headers.get('cache-control'), /no-store/);
    if (text) return JSON.parse(text);
  };
  const owner = 'panda-lsy';
  assert.equal((await api('', null, 200, { code: 'test', verifier: 'verifier', redirectUri: 'https://shengxia.me/' })).access_token, 'test');
  await api('api/session', null, 401);
  await api('api/session', 'expired', 401);
  await api('api/session', 'outage', 503);
  assert.equal((await api('api/session', 'reader')).admin, false);
  assert.equal((await api('api/session', 'collab')).admin, true);
  assert.equal((await api('api/session', owner)).admin, true);
  const stats = 'api/admin/stats';
  await api(stats, null, 401);
  await api(stats, 'reader', 403);
  await api(stats + '?days=500', owner, 400);
  assert.equal((await api(stats, owner)).firstDay, null);
  await db.prepare(`INSERT INTO posts (title,is_draft,state,created_at,updated_at) VALUES
    ('one',0,'open','',''),('two',0,'open','',''),('draft',1,'open','',''),('closed',0,'closed','','')`).run();
  await db.prepare(`INSERT INTO comments(post_id,author_login,body,created_at,updated_at,deleted_at)
    VALUES (1,'u','a','','',NULL),(1,'u','b','','','today')`).run();
  await bucket.put('uploads/1791537797899-test.jpg', 'abc');
  await bucket.put('other', 'xyz');
  await api('api/views', null, 403, { path: '/' }, 'https://other.example');
  for (const path of ['/admin', '/login', '/posts?secret=value', '/posts/0']) {
    await api('api/views', null, 400, { path });
  }
  for (const path of ['/', '/posts', '/posts/1', '/posts/2', '/posts/1', '/posts/3', '/posts/4', '/posts/99']) {
    await api('api/views', null, 204, { path });
  }
  await db.prepare("INSERT INTO daily_views VALUES (date('now','+8 hours','-7 days'),'/posts/2',4)").run();
  const week = await api(stats, owner);
  assert.deepEqual(week.storage, { bytes: 6, mediaBytes: 3, objects: 2, images: 1 });
  assert.deepEqual([week.total, week.published, week.drafts, week.comments, week.views], [4, 2, 1, 1, 9]);
  assert.deepEqual(week.trend, [{ day: week.today, views: 5 }]);
  assert.deepEqual(week.popular.map(p => p.id), [1,2]);
  const month = await api(stats+'?days=30', owner);
  assert.equal(month.popular[0].views, 5);
  assert.equal(month.trend.length, 2);
  await db.prepare('UPDATE posts SET is_draft=1 WHERE id=1').run();
  assert.equal((await api(stats, owner)).popular.length, 1);
});
