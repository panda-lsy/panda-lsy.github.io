import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, Response } from 'miniflare';

test('site settings persist across clients, preserve unrelated values and reject stale edits', async t => {
  const mf = new Miniflare({
    modules: true, scriptPath: 'worker.js', compatibilityDate: '2026-06-01',
    d1Databases: ['DB'], logRequests: false,
    outboundService: request => new URL(request.url).pathname === '/user'
      ? Response.json({ login: request.headers.get('Authorization').slice(7) })
      : new Response(null, { status: 404 }),
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const sql = await readFile('migrations/0001_initial.sql', 'utf8');
  for (const statement of sql.split(';').filter(s => s.trim())) await db.prepare(statement).run();
  async function api({ method = 'GET', user, data, versioned = false, status = 200 } = {}) {
    const res = await mf.dispatchFetch('https://example.test/api/config' + (versioned ? '?versioned=1' : ''), {
      method, headers: user ? { Authorization: 'Bearer ' + user } : {},
      body: data && JSON.stringify(data),
    });
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result));
    if (method === 'GET') assert.equal(res.headers.get('cache-control'), 'no-store');
    return result;
  }
  const user = 'panda-lsy';
  const method = 'PATCH';
  const data = { changes: { heroTitle: '新标题' }, revision: null };
  await api({ method, data, status: 401 });
  await api({ method, data, user: 'reader', status: 403 });
  assert.deepEqual(await api({ versioned: true }), { config: {}, revision: null });
  await api({ method: 'PUT', user, data: { footerText: 'Original', friendsLinks: '[]' } });
  const { revision } = await api({ versioned: true });
  const changes = {
    heroHandle: '@test', heroTitle: '标题', heroTagline: '第一行\n第二行',
    homeProjects: [{ name: 'Project', stack: 'JS', source: '', url: '#/projects', summary: 'Project notes' }],
    homeActivity: [{ title: 'Activity', date: '2026-09-24', type: '参会', url: 'https://example.org/' }],
    socialLinks: [{ name: '邮箱', url: 'mailto:hello@example.org', placement: 'both' }],
  };
  const saved = await api({ method, user, data: { changes, revision } });
  assert.notEqual(saved.revision, revision);
  await api({ method, user, data: { changes: data.changes, revision }, status: 409 });
  assert.deepEqual(await api(), { footerText: 'Original', friendsLinks: '[]', ...changes });
  const row = await db.prepare('SELECT config_json FROM site_config WHERE id=1').first();
  assert.deepEqual(JSON.parse(row.config_json), saved.config);
  const invalid = { ...changes.socialLinks[0], url: 'javascript:void(0)' };
  await api({ method, user, data: { changes: { socialLinks: [invalid] }, revision: saved.revision }, status: 400 });
  await api({ method, user, data: { changes: { homeActivity: null, homeProjects: [] }, revision: saved.revision } });
  assert.equal((await api()).homeActivity, null);
  assert.deepEqual((await api()).homeProjects, []);

  const catalog = JSON.parse(await readFile('../src/data/catalog.json', 'utf8'));
  const before = await api({ versioned: true });
  const seeded = await api({ method, user, data: { changes: catalog, revision: before.revision } });
  assert.deepEqual(seeded.config.projects, catalog.projects);
  assert.deepEqual(seeded.config.timeline, catalog.timeline);
  const p = catalog.projects[0];
  const event = catalog.timeline[0];
  for (const invalid of [
    { projects: [p, p] }, { projects: [{ ...p, links: [['Click', 'javascript:alert(1)']] }] },
    { projects: [{ ...p, repo: '../invalid' }] }, { projects: [{ ...p, stars: -1 }] },
    { timeline: [{ ...event, date: '2026-02-29' }] }, { timeline: [{ ...event, type: '文章' }] },
    { timeline: [{ ...event, url: 'data:text/html,bad' }] }, { timeline: null },
  ]) {
    await api({ method, user, data: { changes: invalid, revision: seeded.revision }, status: 400 });
  }
  await api({ method: 'PUT', user, data: catalog, status: 400 });
  const reordered = [...catalog.timeline].reverse();
  const sorted = await api({ method, user, data: { changes: { timeline: reordered }, revision: seeded.revision } });
  await api({ method, user, data: { changes: { projects: [] }, revision: seeded.revision }, status: 409 });
  await api({ method, user, data: { changes: { projects: [] }, revision: sorted.revision } });
  const final = await api();
  assert.deepEqual(final.projects, []);
  assert.deepEqual(final.timeline, reordered);
  assert.equal(final.heroTitle, changes.heroTitle);
});
