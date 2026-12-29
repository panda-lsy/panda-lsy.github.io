// Cloudflare Worker for the blog API and the existing GitHub OAuth exchange.
//
// Required secrets:
//   GITHUB_CLIENT_ID
//   GITHUB_CLIENT_SECRET
//
// Required binding after D1 is provisioned:
//   DB (D1 database)
//
// Required binding for Admin media uploads:
//   MEDIA_BUCKET (R2 bucket)

const API_PREFIX = '/api';
const GITHUB_API = 'https://api.github.com';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/media/')) {
      return handleMedia(request, env, url);
    }

    if (url.pathname === API_PREFIX || url.pathname.startsWith(`${API_PREFIX}/`)) {
      if (request.method === 'OPTIONS') return corsResponse(new Response(null, { status: 204 }));

      try {
        const response = await handleApi(request, env, url);
        return corsResponse(response);
      } catch (error) {
        console.error('API error:', error);
        const status = error instanceof HttpError ? error.status : 500;
        const message = error instanceof HttpError ? error.message : 'Internal server error';
        return corsResponse(jsonResponse({ error: message }, status));
      }
    }

    if (request.method === 'OPTIONS') {
      return corsResponse(new Response(null, { status: 204 }));
    }

    // Keep the existing OAuth proxy contract intact.
    if (request.method === 'GET') {
      return jsonResponse({
        status: 'ok',
        hasClientId: Boolean(env.GITHUB_CLIENT_ID),
        hasClientSecret: Boolean(env.GITHUB_CLIENT_SECRET),
        hasD1: Boolean(env.DB),
      });
    }

    if (request.method === 'POST') {
      return exchangeOAuthCode(request, env);
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  },
};

async function handleApi(request, env, url) {
  if (url.pathname === `${API_PREFIX}/health`) {
    return jsonResponse({ status: 'ok', hasD1: Boolean(env.DB) });
  }

  const db = requireDatabase(env);
  const parts = url.pathname.slice(`${API_PREFIX}/`.length).split('/').filter(Boolean);

  if (url.pathname === '/api/views') return recordView(request, db);
  if (url.pathname === '/api/admin/stats') return dashboard(request, env, db, url);
  if (url.pathname === '/api/session' && request.method === 'GET') {
    const user = await requireUser(request);
    const admin = await isAdmin(user, request, env);
    return privateResponse({ login: user.login, avatar_url: user.avatar_url, admin });
  }

  if (url.pathname === '/api/admin/comments') {
    await requireAdmin(request, env);
    if (request.method !== 'GET') throw new HttpError('Method not allowed', 405);
    return listAdminComments(db, url);
  }

  if (parts[0] === 'posts') {
    if (!parts[1]) return handlePostsCollection(request, env, db, url);

    const post = await findPost(db, parts[1]);
    if (!post) throw new HttpError('Post not found', 404);

    if (parts[2] === 'comments') {
      return handlePostComments(request, env, db, post);
    }

    return handlePost(request, env, db, post);
  }

  if (parts[0] === 'comments' && parts[1]) {
    if (parts.length === 3 && parts[2] === 'like') return handleLike(request, db, parts[1]);
    if (parts.length !== 2) throw new HttpError('Not found', 404);
    return handleComment(request, env, db, parts[1]);
  }

  if (parts[0] === 'config') {
    return handleConfig(request, env, db);
  }

  if (url.pathname === '/api/uploads') {
    return handleUploads(request, env, db, url);
  }

  throw new HttpError('Not found', 404);
}

const publicRoutes = new Set(['/', '/posts', '/projects', '/timeline', '/about']);

async function recordView(request, db) {
  if (request.method !== 'POST') throw new HttpError('Method not allowed', 405);
  if (request.headers.get('Origin') !== 'https://shengxia.me') throw new HttpError('Forbidden', 403);
  const { path } = await readJson(request) || {};
  if (typeof path !== 'string' || path.length > 25) throw new HttpError('Invalid page', 400);
  const match = /^\/posts\/([1-9]\d{0,14})$/.exec(path);
  if (!publicRoutes.has(path) && !match) throw new HttpError('Invalid page', 400);
  await db.prepare(`
    INSERT INTO daily_views(day, path, views)
    SELECT date('now', '+8 hours'), ?1, 1
    WHERE ?2 IS NULL OR EXISTS(SELECT 1 FROM posts WHERE id = ?2 AND state = 'open' AND is_draft = 0)
    ON CONFLICT(day, path) DO UPDATE SET views = views + 1
  `).bind(path, match ? Number(match[1]) : null).run();
  return new Response(null, { status: 204 });
}

async function storageUsage(bucket) {
  if (!bucket) return null;
  let cursor;
  let bytes = 0, objects = 0, mediaBytes = 0, images = 0;
  do {
    const page = await bucket.list({ limit: 1000, cursor });
    for (const obj of page.objects) {
      bytes += obj.size;
      objects++;
      if (imageKey.test(obj.key)) {
        mediaBytes += obj.size;
        images++;
      }
    }
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  return { bytes, objects, mediaBytes, images };
}

async function dashboard(request, env, db, url) {
  if (request.method !== 'GET') throw new HttpError('Method not allowed', 405);
  await requireAdmin(request, env);
  const days = Number(url.searchParams.get('days') || 7);
  if (![7, 30].includes(days)) throw new HttpError('请选择近 7 天或 30 天', 400);
  const since = '-' + (days - 1) + ' days';
  const [batch, storage] = await Promise.all([
    db.batch([
      db.prepare(`SELECT date('now','+8 hours') AS today, COUNT(*) AS total,
        COUNT(*) FILTER(WHERE is_draft = 1) AS drafts,
        COUNT(*) FILTER(WHERE state='open' AND is_draft=0) AS published,
        (SELECT COUNT(*) FROM comments WHERE deleted_at IS NULL) AS comments,
        (SELECT IFNULL(SUM(views),0) FROM daily_views) AS views,
        (SELECT MIN(day) FROM daily_views) AS firstDay FROM posts`),
      db.prepare(`SELECT day, SUM(views) AS views FROM daily_views
        WHERE day >= date('now','+8 hours',?) GROUP BY day ORDER BY day`).bind(since),
      db.prepare(`SELECT p.id, p.title, SUM(v.views) AS views FROM daily_views v
        JOIN posts p ON v.path = '/posts/' || p.id
        WHERE v.day >= date('now','+8 hours',?) AND p.state='open' AND p.is_draft=0
        GROUP BY p.id ORDER BY views DESC, p.id DESC LIMIT 5`).bind(since),
    ]),
    storageUsage(env.MEDIA_BUCKET).catch(() => null),
  ]);
  const [summary, trend, popular] = batch.map(result => result.results);
  return privateResponse({ ...summary[0], trend, popular, storage });
}

function privateResponse(data) {
  const response = jsonResponse(data);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function handlePostsCollection(request, env, db, url) {
  if (request.method === 'GET') {
    const state = url.searchParams.get('state') || 'open';
    const isAdminRequest = state === 'all' || state === 'closed';
    if (isAdminRequest) await requireAdmin(request, env);

    const page = Math.max(1, toInteger(url.searchParams.get('page'), 1));
    const perPage = Math.min(100, Math.max(1, toInteger(url.searchParams.get('per_page'), 10)));
    const offset = (page - 1) * perPage;

    let where = 'state = ? AND is_draft = 0';
    const bindings = ['open'];
    if (state === 'all') {
      where = '1 = 1';
      bindings.length = 0;
    } else if (state === 'closed') {
      where = 'state = ?';
      bindings[0] = 'closed';
    }

    const [countResult, dataResult] = await db.batch([
      db.prepare(`SELECT COUNT(*) AS total FROM posts WHERE ${where}`).bind(...bindings),
      db.prepare(`
        SELECT * FROM posts
        WHERE ${where}
        ORDER BY datetime(created_at) DESC, id DESC
        LIMIT ? OFFSET ?
      `).bind(...bindings, perPage, offset),
    ]);

    const posts = (dataResult.results || []).map(toPost);
    const total = Number(countResult.results?.[0]?.total || 0);
    const response = jsonResponse({
      posts,
      hasMore: offset + posts.length < total,
      total,
      page,
      perPage,
    });
    if (isAdminRequest) response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  if (request.method === 'POST') {
    await requireAdmin(request, env);
    const data = await readJson(request);
    const title = String(data.title || '').trim();
    const body = String(data.body || '');
    if (!title) throw new HttpError('Title is required', 400);

    const now = new Date().toISOString();
    const { labels, draft } = postLabels(data);
    const result = await db.prepare(`
      INSERT INTO posts
        (title, body, excerpt, labels_json, author_login, state, is_draft, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      title,
      body,
      String(data.excerpt || extractExcerpt(body)),
      JSON.stringify(labels),
      String(data.author || env.ADMIN_GITHUB_LOGIN || 'panda-lsy'),
      data.state === 'closed' ? 'closed' : 'open',
      draft ? 1 : 0,
      now,
      now,
    ).run();

    const created = await findPost(db, String(result.meta.last_row_id));
    return jsonResponse(toPost(created), 201);
  }

  throw new HttpError('Method not allowed', 405);
}

async function handlePost(request, env, db, post) {
  if (request.method === 'GET') {
    if ((post.state !== 'open' || post.is_draft) && !(await isAdminRequest(request, env))) {
      throw new HttpError('Post not found', 404);
    }
    const response = jsonResponse(toPost(post));
    if (post.is_draft || post.state !== 'open') response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  if (request.method === 'PATCH') {
    await requireAdmin(request, env);
    const data = await readJson(request);
    const updates = [];
    const bindings = [];

    if (data.title !== undefined) {
      const title = String(data.title).trim();
      if (!title) throw new HttpError('Title is required', 400);
      updates.push('title = ?');
      bindings.push(title);
    }
    if (data.body !== undefined) {
      const body = String(data.body);
      updates.push('body = ?', 'excerpt = ?');
      bindings.push(body, String(data.excerpt || extractExcerpt(body)));
    }
    if (data.labels !== undefined || data.isDraft !== undefined) {
      const { labels, draft } = postLabels(data, post);
      updates.push('labels_json = ?', 'is_draft = ?');
      bindings.push(JSON.stringify(labels), draft ? 1 : 0);
    }
    if (data.state !== undefined) {
      if (!['open', 'closed'].includes(data.state)) throw new HttpError('Invalid post state', 400);
      updates.push('state = ?');
      bindings.push(data.state);
    }

    if (!updates.length) return jsonResponse(toPost(post));
    updates.push('updated_at = ?');
    bindings.push(new Date().toISOString(), post.id);
    await db.prepare(`UPDATE posts SET ${updates.join(', ')} WHERE id = ?`).bind(...bindings).run();

    const updated = await findPost(db, String(post.id));
    return jsonResponse(toPost(updated));
  }

  throw new HttpError('Method not allowed', 405);
}

async function listAdminComments(db, url) {
  const page = Math.min(1000000, Math.max(1, toInteger(url.searchParams.get('page'), 1)));
  const perPage = Math.min(50, Math.max(1, toInteger(url.searchParams.get('per_page'), 10)));
  const q = (url.searchParams.get('q') || '').trim();
  const from = `FROM comments c JOIN posts p ON p.id = c.post_id`;
  const filter = `WHERE c.deleted_at IS NULL` + (q ? ` AND (
    instr(lower(c.author_login), lower(?)) OR instr(lower(c.body), lower(?))
    OR instr(lower(p.title), lower(?))
  )` : '');
  const args = q ? [q, q, q] : [];
  const [count, items] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS total ${from} ${filter}`).bind(...args),
    db.prepare(`
      SELECT c.*, p.title, p.state, p.is_draft,
        parent.author_login AS parent_login, substr(parent.body, 1, 160) AS parent_excerpt,
        (SELECT COUNT(*) FROM comment_likes WHERE comment_id = c.id) AS likes
      ${from}
      LEFT JOIN comments parent ON parent.id = c.parent_id
        AND parent.post_id = c.post_id AND parent.deleted_at IS NULL
      ${filter}
      ORDER BY datetime(c.created_at) DESC, c.id DESC LIMIT ? OFFSET ?
    `).bind(...args, perPage, (page - 1) * perPage),
  ]);
  const comments = items.results.map(row => ({
    ...toComment(row),
    post: { id: row.post_id, title: row.title, state: row.is_draft ? 'draft' : row.state },
    parent: row.parent_login ? { login: row.parent_login, excerpt: row.parent_excerpt } : null,
  }));
  const response = jsonResponse({ comments, page, perPage, total: count.results[0].total });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

async function handlePostComments(request, env, db, post) {
  if (post.state !== 'open' || post.is_draft) throw new HttpError('Post not found', 404);
  if (request.method === 'GET') {
    const token = getBearerToken(request);
    const viewer = token ? await fetchGithubUser(token).catch(() => null) : null;
    const result = await db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM comment_likes WHERE comment_id = c.id) AS likes,
        EXISTS(SELECT 1 FROM comment_likes WHERE comment_id = c.id AND github_id = ?) AS liked
      FROM comments c
      WHERE c.post_id = ? AND c.deleted_at IS NULL
      ORDER BY datetime(c.created_at) ASC, c.id ASC
    `).bind(viewer?.id ?? null, post.id).all();
    const response = jsonResponse(result.results.map(toComment));
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  if (request.method === 'POST') {
    const user = await requireUser(request);
    const data = await readJson(request);
    const body = String(data.body || '').trim();
    if (!body) throw new HttpError('Comment body is required', 400);
    const parent = data.parentId ?? null;
    if (parent !== null && (!Number.isSafeInteger(parent) || parent < 1)) {
      throw new HttpError('Invalid parent comment', 400);
    }

    const now = new Date().toISOString();
    const comment = await db.prepare(`
      INSERT INTO comments
        (post_id, body, author_login, avatar_url, created_at, updated_at, parent_id)
      SELECT ?, ?, ?, ?, ?, ?, ?
      WHERE ? IS NULL OR EXISTS (
        SELECT 1 FROM comments WHERE id = ? AND post_id = ? AND deleted_at IS NULL
      )
      RETURNING *
    `).bind(post.id, body, user.login, user.avatar_url || '', now, now, parent, parent, parent, post.id).first();
    if (!comment) throw new HttpError('Parent comment not found', 404);
    return jsonResponse(toComment(comment), 201);
  }

  throw new HttpError('Method not allowed', 405);
}

async function handleLike(request, db, rawId) {
  if (!['PUT', 'DELETE'].includes(request.method)) throw new HttpError('Method not allowed', 405);
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError('Invalid comment id', 400);
  const user = await requireUser(request);
  const visible = `SELECT c.id FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE c.id = ? AND c.deleted_at IS NULL AND p.state = 'open' AND p.is_draft = 0`;
  const write = request.method === 'PUT'
    ? db.prepare(`INSERT OR IGNORE INTO comment_likes (github_id, comment_id) SELECT ?, id FROM (${visible})`)
    : db.prepare(`DELETE FROM comment_likes WHERE github_id = ? AND comment_id IN (${visible})`);
  const [, state] = await db.batch([
    write.bind(user.id, id),
    db.prepare(`
      SELECT (SELECT COUNT(*) FROM comment_likes WHERE comment_id = ?) AS likes,
        EXISTS(SELECT 1 FROM comment_likes WHERE comment_id = ? AND github_id = ?) AS liked
      FROM (${visible})
    `).bind(id, id, user.id, id),
  ]);
  const row = state.results[0];
  if (!row) throw new HttpError('Comment not found', 404);
  return jsonResponse({ likes: row.likes, liked: Boolean(row.liked) });
}

async function handleComment(request, env, db, rawId) {
  const id = toInteger(rawId, 0);
  if (!id) throw new HttpError('Invalid comment id', 400);
  const comment = await db.prepare(`SELECT c.*, p.state, p.is_draft FROM comments c
    JOIN posts p ON p.id = c.post_id WHERE c.id = ?`).bind(id).first();
  if (!comment || comment.deleted_at) throw new HttpError('Comment not found', 404);

  if (comment.state !== 'open' || comment.is_draft) {
    if (request.method !== 'DELETE') throw new HttpError('Comment not found', 404);
    await requireAdmin(request, env);
  } else {
    if (request.method === 'GET') return jsonResponse(toComment(comment));
    const user = await requireUser(request);
    if (comment.author_login !== user.login && !(await isAdmin(user, request, env))) throw new HttpError('Forbidden', 403);
  }

  if (request.method === 'PATCH') {
    const data = await readJson(request);
    const body = String(data.body || '').trim();
    if (!body) throw new HttpError('Comment body is required', 400);
    await db.prepare('UPDATE comments SET body = ?, updated_at = ? WHERE id = ?')
      .bind(body, new Date().toISOString(), id).run();
    const updated = await db.prepare('SELECT * FROM comments WHERE id = ?').bind(id).first();
    return jsonResponse(toComment(updated));
  }

  if (request.method === 'DELETE') {
    const now = new Date().toISOString();
    await db.batch([
      db.prepare('UPDATE comments SET deleted_at = ?, updated_at = ? WHERE id = ?').bind(now, now, id),
      db.prepare('DELETE FROM comment_likes WHERE comment_id = ?').bind(id),
    ]);
    return new Response(null, { status: 204 });
  }

  throw new HttpError('Method not allowed', 405);
}

function validCatalogUrl(url) {
  return typeof url === 'string' && (/^#\/[a-z0-9/?&=_.%+-]*$/i.test(url)
    || (/^https?:\/\//i.test(url) && URL.canParse(url)));
}

function validateCatalog(key, entries) {
  const seen = new Set();
  const projects = key === 'projects';
  const fields = projects ? ['name', 'desc', 'stack', 'summary', 'repo', 'group'] : ['title', 'date', 'type', 'excerpt', 'url'];
  const allowed = new Set(['id', ...fields, ...(projects ? ['home', 'stars', 'links'] : [])]);
  if (!Array.isArray(entries)) throw new HttpError('列表格式无效', 400);
  for (const item of entries) {
    if (typeof item?.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(item.id) || seen.has(item.id)
        || Object.keys(item).some(k => !allowed.has(k))
        || fields.some(k => k in item && typeof item[k] !== 'string')) {
      throw new HttpError('条目字段或编号无效', 400);
    }
    seen.add(item.id);
    if (projects) {
      if (!item.name?.trim() || !item.desc?.trim() || typeof item.home !== 'boolean'
          || !['featured', 'more', 'contribution'].includes(item.group)
          || (item.repo && !/^(?!\.{1,2}$)[a-z0-9._-]+$/i.test(item.repo))
          || ('stars' in item && (!Number.isSafeInteger(item.stars) || item.stars < 0))
          || !Array.isArray(item.links) || ((!item.repo || item.group === 'contribution') && !item.links.length)
          || item.links.some(pair => !Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string'
            || !pair[0].trim() || !validCatalogUrl(pair[1]))) {
        throw new HttpError('请检查项目名称、介绍、仓库与链接', 400);
      }
    } else {
      const date = item.date;
      const validDate = /^\d{4}$/.test(date) || (/^\d{4}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date);
      if (!validDate || !item.title?.trim() || !['项目', '获奖', '参会', '开源'].includes(item.type)
          || !validCatalogUrl(item.url)) throw new HttpError('请检查动态标题、日期、类别与链接', 400);
    }
  }
}

function validateConfigChanges(changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
    throw new HttpError('设置格式无效', 400);
  }
  const lists = {
    homeProjects: ['name', 'summary', 'stack', 'url', 'source'],
    homeActivity: ['title', 'date', 'type', 'url'],
    socialLinks: ['name', 'url', 'placement'],
  };
  const strings = ['siteName', 'heroHandle', 'heroTitle', 'heroTagline', 'recentTitle', 'recentLink',
    'friendsTitle', 'friendsLinks', 'footerText', 'aboutContent', 'musicPlaylistId'];
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'projects' || key === 'timeline') {
      validateCatalog(key, value);
      continue;
    }
    if (strings.includes(key) && typeof value === 'string') continue;
    if (!Object.hasOwn(lists, key)) throw new HttpError('设置字段无效', 400);
    if (value === null) continue;
    if (!Array.isArray(value)) throw new HttpError('列表格式无效', 400);
    for (const item of value) {
      if (!item || lists[key].some(field => typeof item[field] !== 'string') ||
          !(item.title || item.name)?.trim()) throw new HttpError('请填写完整的条目信息', 400);
      const url = item.url;
      const email = key === 'socialLinks' && /^mailto:[^\s@]+@[^\s@]+$/i.test(url);
      const internal = /^#\/[a-z0-9/?&=_.%+-]*$/i.test(url);
      const web = /^https?:\/\//i.test(url) && URL.canParse(url);
      if (!web && !internal && !email) throw new HttpError('链接格式无效', 400);
      if (key === 'socialLinks' && !['home', 'footer', 'both'].includes(item.placement)) {
        throw new HttpError('请选择社交链接显示位置', 400);
      }
      if (key === 'homeActivity' && !/^\d{4}(-\d{2}-\d{2})?$/.test(item.date)) {
        throw new HttpError('动态日期格式无效', 400);
      }
    }
  }
}

async function handleConfig(request, env, db) {
  const method = request.method;
  if (!['GET', 'PUT', 'PATCH'].includes(method)) throw new HttpError('Method not allowed', 405);
  if (method !== 'GET') await requireAdmin(request, env);
  const row = await db.prepare('SELECT config_json, updated_at FROM site_config WHERE id = 1').first();
  let config = row ? JSON.parse(row.config_json) : {};
  let revision = row?.updated_at ?? null;
  const versioned = new URL(request.url).searchParams.has('versioned') || method === 'PATCH';
  if (method !== 'GET') {
    const data = await readJson(request);
    const changes = method === 'PATCH' ? data?.changes : data;
    validateConfigChanges(changes);
    if (method === 'PUT' && ('projects' in changes || 'timeline' in changes)) {
      throw new HttpError('请通过带版本号的请求保存列表', 400);
    }
    const conflict = '设置已在其他窗口更新，请重新加载后再保存。';
    if (method === 'PATCH' && data.revision !== revision) throw new HttpError(conflict, 409);
    config = { ...config, ...changes };
    const now = new Date(Math.max(Date.now(), (Date.parse(revision) || 0) + 1)).toISOString();
    const saved = await db.prepare(`
      INSERT INTO site_config (id, config_json, updated_at) VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at
      WHERE site_config.updated_at = ?
    `).bind(JSON.stringify(config), now, revision).run();
    if (!saved.meta.changes) throw new HttpError(conflict, 409);
    revision = now;
  }
  const response = jsonResponse(versioned ? { config, revision } : config);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

// Only manage blog image keys. Other prefixes in this shared bucket stay out of the library.
const imageKey = /^uploads\/(?:\d{13}-[a-zA-Z0-9._-]+|0\d{13}-[a-f0-9-]{36})\.(?:jpe?g|png|webp|gif|avif)$/i;
const maxImageSize = 10 * 1024 * 1024;

function imageFormat(bytes) {
  const magic = String.fromCharCode(...bytes.subarray(0, 32));
  if (magic.startsWith('\xff\xd8\xff')) return 'jpeg';
  if (magic.startsWith('\x89PNG\r\n\x1a\n')) return 'png';
  if (/^GIF8[79]a/.test(magic)) return 'gif';
  if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') return 'webp';
  if (/^ftyp(avi[fs])/.test(magic.slice(4))) return 'avif';
  throw new HttpError('不支持此图片格式', 415);
}

function mediaInfo(object, base) {
  const { key, etag, size, uploaded } = object;
  let name = key.replace(/^uploads\/\d+-/, '');
  if (object.customMetadata?.filename) {
    try { name = decodeURIComponent(object.customMetadata.filename); } catch { /* fall back to key */ }
  }
  return { key, name, url: base + '/media/' + key, size, uploaded, etag };
}

async function handleUploads(request, env, db, url) {
  await requireAdmin(request, env);
  const bucket = env.MEDIA_BUCKET;
  if (!bucket) throw new HttpError('未连接 R2 媒体库', 503);
  const base = String(env.MEDIA_PUBLIC_URL || url.origin).replace(/\/$/, '');
  if (request.method === 'GET') {
    const cursor = url.searchParams.get('cursor') || undefined;
    const page = await bucket.list({ prefix: 'uploads/', limit: 60, cursor, include: ['customMetadata'] });
    const items = page.objects.filter(obj => imageKey.test(obj.key)).map(obj => mediaInfo(obj, base));
    const response = jsonResponse({ items, cursor: page.truncated ? page.cursor : null });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  if (request.method === 'DELETE') {
    const { key, etag } = await readJson(request) || {};
    if (typeof key !== 'string' || !imageKey.test(key)) throw new HttpError('无效的媒体库图片', 400);
    const current = await bucket.head(key);
    if (!current) throw new HttpError('图片不存在，请刷新媒体库', 404);
    if (etag !== current.etag) throw new HttpError('图片已变更，请刷新后重试', 409);
    // Check all post states, including unpublished drafts, before removing a public URL.
    const usage = await db.prepare(`
      SELECT '文章《' || title || '》' AS location FROM posts WHERE instr(body, ?1) OR instr(excerpt, ?1)
      UNION ALL SELECT '评论' FROM comments WHERE deleted_at IS NULL AND instr(body, ?1)
      UNION ALL SELECT '站点设置' FROM site_config WHERE instr(config_json, ?1)
      LIMIT 1
    `).bind(key).first();
    if (usage) throw new HttpError(usage.location + '仍在使用这张图片，请先移除引用', 409);
    await bucket.delete(key);
    return new Response(null, { status: 204 });
  }

  if (request.method !== 'POST') throw new HttpError('Method not allowed', 405);
  if (Number(request.headers.get('content-length')) > maxImageSize + 65536) {
    throw new HttpError('压缩后图片不能超过 10 MB', 413);
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file?.size || typeof file.arrayBuffer !== 'function') throw new HttpError('请上传图片文件', 400);
  if (file.size > maxImageSize) throw new HttpError('压缩后图片不能超过 10 MB', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = imageFormat(bytes);
  if (file.type !== 'image/' + format) throw new HttpError('图片类型与文件内容不符', 415);
  const extension = format === 'jpeg' ? 'jpg' : format;
  // R2 lists keys lexicographically. New images come before the legacy timestamp keys.
  const key = 'uploads/0' + (9999999999999 - Date.now()) + '-' + crypto.randomUUID() + '.' + extension;
  const stem = file.name.replace(/\.[^.]+$/, '').replace(/[\\/\x00-\x1f]/g, '').trim();
  const name = Array.from(stem || 'image').slice(0, 64).join('') + '.' + extension;
  const object = await bucket.put(key, bytes, {
    httpMetadata: { contentType: 'image/' + format },
    customMetadata: { filename: encodeURIComponent(name) },
  });
  return jsonResponse(mediaInfo(object, base));
}

async function handleMedia(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }
  if (!env.MEDIA_BUCKET) return new Response('Not found', { status: 404 });

  let key;
  try { key = decodeURIComponent(url.pathname.slice('/media/'.length)); }
  catch { return new Response('Not found', { status: 404 }); }
  if (!key || key.includes('..')) return new Response('Not found', { status: 404 });
  const object = await env.MEDIA_BUCKET.get(key);
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('etag', object.httpEtag);
  return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}

async function findPost(db, identifier) {
  const number = toInteger(identifier, 0);
  if (!number) return null;
  return db.prepare('SELECT * FROM posts WHERE id = ? OR legacy_issue_number = ? ORDER BY (id = ?) DESC LIMIT 1')
    .bind(number, number, number).first();
}

function toPost(row) {
  if (!row) return null;
  let labels = [];
  try { labels = JSON.parse(row.labels_json || '[]'); } catch { labels = []; }
  return {
    number: row.legacy_issue_number ?? row.id,
    id: row.id,
    title: row.title,
    body: row.body || '',
    excerpt: row.excerpt || extractExcerpt(row.body || ''),
    date: row.created_at,
    updatedAt: row.updated_at,
    labels,
    author: row.author_login || 'unknown',
    state: row.state,
    isDraft: Boolean(row.is_draft),
  };
}

function toComment(row) {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    likes: row.likes ?? 0,
    liked: Boolean(row.liked),
    body: row.body,
    date: row.created_at,
    user: {
      login: row.author_login,
      avatar_url: row.avatar_url || '',
    },
  };
}

// Keep the legacy marker in sync, but editing tags alone must never publish a draft.
function postLabels(data, post) {
  if (data.isDraft !== undefined && typeof data.isDraft !== 'boolean') {
    throw new HttpError('Invalid draft flag', 400);
  }
  const values = data.labels === undefined && post ? toPost(post).labels : data.labels;
  const labels = normalizeLabels(values);
  const draft = data.isDraft ?? (Boolean(post?.is_draft) || labels.includes('draft'));
  const tags = labels.filter(label => label !== 'draft');
  if (draft) tags.push('draft');
  return { labels: tags, draft };
}

function normalizeLabels(labels) {
  if (Array.isArray(labels)) return [...new Set(labels.map(String).map(s => s.trim()).filter(Boolean))];
  return String(labels || '').split(',').map(s => s.trim()).filter(Boolean);
}

function extractExcerpt(body) {
  const explicit = String(body).match(/<!--\s*excerpt:\s*([\s\S]*?)\s*-->/i);
  if (explicit) return explicit[1].trim();
  return String(body)
    .replace(/<!--[^]*?-->/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[\*_`>#\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

async function requireUser(request) {
  const token = getBearerToken(request);
  if (!token) throw new HttpError('Authentication required', 401);
  const user = await fetchGithubUser(token);
  if (!user) throw new HttpError('Invalid GitHub token', 401);
  return user;
}

async function requireAdmin(request, env) {
  const user = await requireUser(request);
  if (!(await isAdmin(user, request, env))) throw new HttpError('Admin access required', 403);
  return user;
}

async function isAdminRequest(request, env) {
  const token = getBearerToken(request);
  if (!token) return false;
  const user = await fetchGithubUser(token);
  return user ? isAdmin(user, request, env) : false;
}

async function isAdmin(user, request, env) {
  const owner = env.ADMIN_GITHUB_LOGIN || 'panda-lsy';
  if (user.login.toLowerCase() === owner.toLowerCase()) return true;

  const repoOwner = env.GITHUB_REPO_OWNER || owner;
  const repoName = env.GITHUB_REPO_NAME || 'panda-lsy.github.io';
  const token = getBearerToken(request);
  if (!token) return false;
  try {
    const response = await fetch(
      `${GITHUB_API}/repos/${repoOwner}/${repoName}/collaborators/${encodeURIComponent(user.login)}`,
      {
        headers: {
          Accept: 'application/vnd.github.v3+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'panda-lsy-blog-worker',
        },
      },
    );
    if (response.status === 204) return true;
    if (response.status === 404) return false;
    throw new Error();
  } catch {
    throw new HttpError('GitHub 暂时无法确认协作者权限，请稍后重试', 503);
  }
}

async function fetchGithubUser(token) {
  try {
    const response = await fetch(`${GITHUB_API}/user`, {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'panda-lsy-blog-worker',
      },
    });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error();
    const user = await response.json();
    if (!user?.login) throw new Error();
    return user;
  } catch {
    throw new HttpError('GitHub 身份验证服务暂时不可用，请稍后重试', 503);
  }
}

function requireDatabase(env) {
  if (!env.DB) throw new HttpError('D1 binding DB is not configured', 503);
  return env.DB;
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError('Invalid JSON body', 400);
  }
}

function getBearerToken(request) {
  const value = request.headers.get('Authorization') || '';
  return value.replace(/^Bearer\s+/i, '').trim() || null;
}

function toInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? number : fallback;
}

async function exchangeOAuthCode(request, env) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return jsonResponse({ error: 'Server misconfigured: missing OAuth secrets' }, 500);
  }

  try {
    const { code, verifier, redirectUri } = await request.json();
    if (!code) return jsonResponse({ error: 'Missing code parameter' }, 400);

    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'panda-lsy-blog-worker',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        ...(verifier ? { code_verifier: verifier, redirect_uri: redirectUri } : {}),
      }),
    });
    const data = await response.json();
    if (data.error) {
      return jsonResponse({
        error: data.error_description || data.error,
        error_uri: data.error_uri || null,
      }, 400);
    }
    if (!response.ok || !data.access_token) return jsonResponse({ error: 'GitHub 授权失败，请重试' }, 502);
    return privateResponse({ access_token: data.access_token });
  } catch (error) {
    return jsonResponse({ error: `Internal error: ${error.message}` }, 500);
  }
}

function corsResponse(response) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  return new Response(response.body, { status: response.status, headers });
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
