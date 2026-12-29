import { BLOG_API_URL } from './config.js';
import { get } from '../utils/storage.js';

// Content is now served only by the Cloudflare Worker backed by D1.
const API_ROOT = BLOG_API_URL.endsWith('/api') ? BLOG_API_URL : `${BLOG_API_URL}/api`;

function authHeaders(headers = {}) {
  const pat = get('gh_pat');
  return pat ? { ...headers, Authorization: `Bearer ${pat}` } : headers;
}

export function fetchStats(days) {
  return request('/admin/stats?days=' + days, { auth: true });
}

export function recordView(path) {
  if (location.origin !== 'https://shengxia.me') return;
  fetch(API_ROOT + '/views', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
    body: JSON.stringify({ path }),
  }).catch(() => {});
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const headers = authHeaders({ Accept: 'application/json' });
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && !headers.Authorization) throw new Error('Please log in first');

  const response = await fetch(`${API_ROOT}${path}`, {
    method,
    cache: auth || path.startsWith('/config') || path.startsWith('/uploads') ? 'no-store' : 'default',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = new Error(payload?.error || `Cloudflare API ${response.status}`);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

export async function fetchPosts({ page = 1, perPage = 10, state = 'open' } = {}) {
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage), state });
  return request(`/posts?${params}`);
}

// Use the same publication order for the archive, timeline and adjacent posts.
export async function fetchPublishedPosts() {
  const published = new Map();
  for (let page = 1; ; page++) {
    const { posts, hasMore } = await fetchPosts({ page, perPage: 100 });
    for (const post of posts) {
      if (Number.isSafeInteger(post.id) && Number.isFinite(Date.parse(post.date))) {
        published.set(post.id, post);
      }
    }
    if (!hasMore || !posts.length) {
      return [...published.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || b.id - a.id);
    }
  }
}

export async function fetchPost(number) {
  return request(`/posts/${encodeURIComponent(number)}`);
}

export async function createPost(data) {
  return request('/posts', { method: 'POST', body: data, auth: true });
}

export async function updatePost(number, data) {
  return request(`/posts/${encodeURIComponent(number)}`, {
    method: 'PATCH',
    body: data,
    auth: true,
  });
}

export async function closePost(number) {
  await updatePost(number, { state: 'closed' });
}

export async function reopenPost(number) {
  await updatePost(number, { state: 'open' });
}

export async function fetchAllPosts() {
  const posts = new Map();
  for (let page = 1; ; page++) {
    const result = await request(`/posts?state=all&per_page=100&page=${page}`, { auth: true });
    if (!Array.isArray(result.posts)) throw new Error('Invalid posts response');
    for (const post of result.posts) posts.set(post.id, post);
    if (!result.hasMore || !result.posts.length) return [...posts.values()];
  }
}

export async function fetchConfig() {
  return request('/config');
}

export async function fetchConfigSnapshot() {
  return request('/config?versioned=1');
}

export async function saveConfig(changes, revision) {
  return request('/config', { method: 'PATCH', body: { changes, revision }, auth: true });
}

export function fetchMedia(cursor = '') {
  return request('/uploads?' + new URLSearchParams({ cursor }), { auth: true });
}

export function deleteMedia({ key, etag }) {
  return request('/uploads', { method: 'DELETE', body: { key, etag }, auth: true });
}

export async function uploadImage(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${API_ROOT}/uploads`, {
    method: 'POST',
    headers: authHeaders({ Accept: 'application/json' }),
    body: form,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error || `Cloudflare API ${response.status}`);
  }
  return response.json();
}

export async function fetchAdminComments(page, q) {
  const params = new URLSearchParams({ page, q });
  return request(`/admin/comments?${params}`, { auth: true });
}

export async function fetchComments(postNumber) {
  return request(`/posts/${encodeURIComponent(postNumber)}/comments`);
}

export async function postComment(postNumber, body, parentId = null) {
  return request(`/posts/${encodeURIComponent(postNumber)}/comments`, {
    method: 'POST',
    body: { body, parentId },
    auth: true,
  });
}

export async function editComment(commentId, body) {
  return request(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: { body },
    auth: true,
  });
}

export async function setCommentLike(commentId, liked) {
  return request(`/comments/${encodeURIComponent(commentId)}/like`, {
    method: liked ? 'PUT' : 'DELETE',
    auth: true,
  });
}

export async function deleteComment(commentId) {
  return request(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    auth: true,
  });
}
