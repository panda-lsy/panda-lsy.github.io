import { BLOG_API_URL, OAUTH_CLIENT_ID } from './config.js';
import { get, set } from '../utils/storage.js';
import { clearUser, renderHeader, setCachedUser } from '../components/header.js';

const sessionUrl = (BLOG_API_URL.endsWith('/api') ? BLOG_API_URL : BLOG_API_URL + '/api') + '/session';
const sections = ['dashboard', 'posts', 'settings', 'comments', 'projects', 'timeline', 'media'];

export function adminPath(tab) {
  return sections.includes(tab) ? '/admin?tab=' + tab : '/admin';
}

export function loginPath(tab) {
  return '/login?return=' + (sections.includes(tab) ? tab : 'dashboard');
}

export async function readIdentity(token) {
  const response = await fetch(sessionUrl, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('暂时无法连接 GitHub 验证身份，请稍后重试');
  const user = await response.json();
  if (!user?.login || typeof user.admin !== 'boolean') throw new Error('账号信息不完整，请重试');
  return user;
}

function displayIdentity(user) {
  if (user) setCachedUser(user);
  else clearUser();
  renderHeader(document.getElementById('header-mount'));
}

export function signIn(token, user) {
  set('gh_pat', token);
  if (get('gh_pat') !== token) throw new Error('浏览器无法保存登录状态，请允许本站使用本地存储');
  displayIdentity(user);
}

export async function refreshIdentity() {
  const token = get('gh_pat');
  if (!token) return null;
  const user = await readIdentity(token);
  if (token !== get('gh_pat')) return refreshIdentity();
  displayIdentity(user);
  return user;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function startOAuth(tab) {
  const state = crypto.randomUUID();
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const redirectUri = location.origin + '/';
  const params = new URLSearchParams({
    client_id: OAUTH_CLIENT_ID, redirect_uri: redirectUri, scope: 'read:user',
    state, code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(challenge)),
  });
  sessionStorage.setItem('github-login', JSON.stringify({ state, verifier, redirectUri, tab, time: Date.now() }));
  location.assign('https://github.com/login/oauth/authorize?' + params);
}
