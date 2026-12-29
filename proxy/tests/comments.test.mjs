import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, Response } from 'miniflare';

test('public threads, authenticated likes and author permissions', async t => {
  const mf = new Miniflare({
    modules: true, scriptPath: 'worker.js', compatibilityDate: '2026-06-01',
    d1Databases: ['DB'], logRequests: false,
    outboundService(request) {
      const login = request.headers.get('Authorization')?.slice(7);
      if (new URL(request.url).pathname !== '/user' || !['alice', 'bob'].includes(login)) {
        return new Response(null, { status: 404 });
      }
      return Response.json({ id: login === 'alice' ? 1 : 2, login });
    },
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  async function migrate(name) {
    const sql = await readFile('migrations/' + name + '.sql', 'utf8');
    for (const statement of sql.split(';').filter(s => s.trim())) await db.prepare(statement).run();
  }
  await migrate('0001_initial');
  await db.prepare(`INSERT INTO posts(id, legacy_issue_number, title, is_draft, created_at, updated_at)
    VALUES (1,2,'First',0,'2026','2026'),(2,NULL,'Second',0,'2026','2026'),(3,NULL,'Draft',1,'2026','2026')`).run();
  await db.prepare(`INSERT INTO comments(post_id,body,author_login,created_at,updated_at)
    VALUES(1,'Original','alice','2026','2026')`).run();
  await migrate('0003_comment_threads');

  async function api(path, method = 'GET', login, data, status = 200) {
    const response = await mf.dispatchFetch('https://example.test/api/' + path, {
      method, headers: login ? { Authorization: 'Bearer ' + login } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    const result = status === 204 ? null : await response.json();
    assert.equal(response.status, status, method + ' ' + path + ' ' + JSON.stringify(result));
    return result;
  }
  const list = 'posts/1/comments';
  const like = 'comments/1/like';
  const reply = { body: '**reply**', parentId: 1 };
  assert.equal((await api(list))[0].body, 'Original');
  await api('posts/3/comments', 'GET', null, null, 404);
  await api(list, 'POST', null, reply, 401);
  await api('posts/2/comments', 'POST', 'bob', reply, 404);
  const child = await api(list, 'POST', 'bob', reply, 201);
  assert.equal(child.parentId, 1);
  await api(like, 'PUT', null, null, 401);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await api(like, 'PUT', 'bob'), { liked: true, likes: 1 });
  }
  assert.equal((await api(like, 'PUT', 'alice')).likes, 2);
  assert.equal((await api(list))[0].liked, false);
  assert.equal((await api(list, 'GET', 'bob'))[0].liked, true);
  assert.deepEqual(await api(like, 'DELETE', 'bob'), { liked: false, likes: 1 });
  await api('comments/1', 'DELETE', 'bob', null, 403);
  await api('comments/1', 'PATCH', 'alice', { body: 'Edited' });
  assert.equal((await api(list))[0].likes, 1);
  await api('comments/1', 'DELETE', 'alice', null, 204);
  await api(like, 'PUT', 'bob', null, 404);
  await api(list, 'POST', 'bob', reply, 404);
  assert.deepEqual(await api(list), [child]);
});
