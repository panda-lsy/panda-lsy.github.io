import { OAUTH_PROXY_URL } from '../api/config.js';
import { adminPath, loginPath, readIdentity, signIn } from '../api/auth.js';
import { navigate } from '../router.js';

export async function renderAuthCallback(app, _, params) {
  const code = params.get('code');
  const state = params.get('state');
  history.replaceState(null, '', '#/auth/callback');
  app.innerHTML = '<div class="page"><div class="loading" role="status">正在验证 GitHub 身份…</div></div>';
  const status = app.querySelector('[role=status]');
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem('github-login'));
    if (!state || state !== pending?.state || Date.now() - pending.time > 600000) {
      throw new Error('登录请求已失效，请在同一标签页重新登录。');
    }
    sessionStorage.removeItem('github-login');
    if (!code) throw new Error('GitHub 授权未完成。');
    const { verifier, redirectUri, tab } = pending;
    const res = await fetch(OAUTH_PROXY_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, verifier, redirectUri }), signal: AbortSignal.timeout(20000),
    });
    const token = (await res.json()).access_token;
    if (!res.ok || !token) throw new Error('GitHub 授权码兑换失败，请重新登录。');
    const user = await readIdentity(token);
    if (!status.isConnected) return;
    if (!user) throw new Error('GitHub 凭据已失效，请重新登录。');
    signIn(token, user);
    let destination = (tab || user.admin) ? adminPath(tab) : '/user';
    if (!tab) {
      try {
        const draft = JSON.parse(sessionStorage.getItem('comment-return'));
        if (/^#\/posts\/\d+(?:\?[^#]*)?$/.test(draft?.path)) destination = draft.path;
      } catch { /* Invalid local draft. */ }
    }
    navigate(destination);
  } catch (error) {
    status.textContent = error.message + ' ';
    const retry = document.createElement('a');
    retry.href = pending?.tab ? '#' + loginPath(pending.tab) : '#/login';
    retry.className = 'btn';
    retry.textContent = '重新登录';
    status.append(retry);
  }
}
