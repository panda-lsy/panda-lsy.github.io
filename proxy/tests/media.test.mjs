import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Miniflare, Response } from 'miniflare';

test('admin R2 library scopes, verifies, lists and protects referenced media', async t => {
  const mf = new Miniflare({
    modules: true, scriptPath: 'worker.js', compatibilityDate: '2026-06-01',
    d1Databases: ['DB'], r2Buckets: ['MEDIA_BUCKET'], logRequests: false,
    outboundService: request => new URL(request.url).pathname === '/user'
      ? Response.json({ login: request.headers.get('Authorization').slice(7) })
      : new Response(null, { status: 404 }),
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const bucket = await mf.getR2Bucket('MEDIA_BUCKET');
  const sql = await readFile('migrations/0001_initial.sql', 'utf8');
  for (const statement of sql.split(';').filter(s => s.trim())) await db.prepare(statement).run();
  const origin = 'https://example.test';
  const endpoint = origin + '/api/uploads';
  const headers = { Authorization: 'Bearer panda-lsy' };
  const check = async (method, body, status, auth = headers, path = endpoint) => {
    if (body instanceof FormData) {
      const multipart = new Request(path, { method, body });
      auth = { ...auth, 'Content-Type': multipart.headers.get('Content-Type') };
      body = await multipart.arrayBuffer();
    }
    const res = await mf.dispatchFetch(path, { method, body, headers: auth });
    const text = await res.text();
    assert.equal(res.status, status, text);
    if (status === 200 && method === 'GET') assert.match(res.headers.get('Cache-Control'), /no-store/);
    if (text) return JSON.parse(text);
  };
  const upload = (bytes, type = 'image/png') => {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type }), '风景 [1].png');
    return form;
  };
  for (const method of ['GET', 'POST', 'DELETE']) {
    await check(method, undefined, 401, {});
    await check(method, undefined, 403, { Authorization: 'Bearer reader' });
  }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5kAAAAASUVORK5CYII=', 'base64');
  await check('POST', upload('<svg/>'), 415);
  await check('POST', upload(png, 'image/jpeg'), 415);
  await check('POST', upload(Buffer.alloc(10 * 1024 * 1024 + 1)), 413);
  const other = await bucket.put('other/private.jpg', png);
  await bucket.put('uploads/notes.txt', 'unrelated');
  const legacy = 'uploads/1791537797899-old.jpg';
  await bucket.put(legacy, png);
  const item = await check('POST', upload(png), 200);
  assert.equal(item.name, '风景 [1].png');
  assert.equal(item.url, origin + '/media/' + item.key);
  const page = await check('GET', undefined, 200);
  assert.deepEqual(page.items.map(i => i.key), [item.key, legacy]);
  assert.deepEqual(page.items[0], item);
  const read = await mf.dispatchFetch(item.url);
  assert.equal(read.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), png);
  const remove = (data, status) => check('DELETE', JSON.stringify({ key: data.key, etag: data.etag }), status);
  await remove(other, 400);
  await remove({ key: 'uploads/../private.png' }, 400);
  await remove({ ...item, etag: 'old' }, 409);
  await db.prepare("INSERT INTO posts(title,body,is_draft,created_at,updated_at) VALUES('草稿',?,1,'','')").bind(item.url).run();
  await remove(item, 409);
  await db.prepare("UPDATE posts SET is_draft=0").run();
  await remove(item, 409);
  await db.prepare("UPDATE posts SET body=''").run();
  await db.prepare("INSERT INTO site_config VALUES(1,?, '')").bind(JSON.stringify({ aboutContent: item.url })).run();
  await remove(item, 409);
  await db.prepare('DELETE FROM site_config').run();
  await db.prepare("INSERT INTO comments(post_id,author_login,body,created_at,updated_at) VALUES(1,'reader',?,'','')").bind(item.url).run();
  await remove(item, 409);
  await db.prepare("UPDATE comments SET deleted_at='today'").run();
  for (let i = 0; i < 60; i++) await bucket.put('uploads/1791537797899-' + i + '.png', png);
  const first = await check('GET', undefined, 200);
  assert.ok(first.cursor);
  const second = await check('GET', undefined, 200, headers, endpoint + '?cursor=' + encodeURIComponent(first.cursor));
  assert.equal(new Set([...first.items, ...second.items].map(i => i.key)).size, 62);
  await remove(item, 204);
  await remove(item, 404);
  assert.equal((await mf.dispatchFetch(item.url)).status, 404);
  assert.ok(await bucket.head(other.key));
});
