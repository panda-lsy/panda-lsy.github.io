import { get } from '../utils/storage.js';
import { adminPath, readIdentity, signIn, startOAuth } from '../api/auth.js';
import { navigate } from '../router.js';

export function renderLogin(app, _, params) {
  const tab = params.get('return');
  const user = get('gh_pat') && get('gh_user');
  app.innerHTML = `
    <div class="page">
      <div class="login-page">
        <h1 class="login-page__title">${tab ? '登录管理后台' : '登录'}</h1>
        <div class="login-card">
          <h2 class="login-card__heading">GitHub</h2>
          <p class="login-card__desc">使用 GitHub 登录后即可发表评论。站长和仓库协作者可进入管理后台。</p>
          ${user ? '<a class="btn login-card__btn" href="#' + adminPath(tab) + '">使用当前账号进入 Admin</a>' : ''}
          <button type="button" id="github-login" class="btn btn--primary login-card__btn">${user ? '重新使用 GitHub 登录' : '使用 GitHub 登录'}</button>
        </div>
        <details class="login-card">
          <summary>使用 GitHub 个人访问令牌登录后台</summary>
          <form class="login-card__form" id="admin-login-form">
            <input type="password" class="input" placeholder="GitHub Personal Access Token" aria-label="GitHub 个人访问令牌" id="admin-pat-input" autocomplete="off" required />
            <button type="submit" class="btn login-card__btn">登录 Admin</button>
          </form>
        </details>
        <p class="login-message" role="alert"></p>
      </div>
    </div>`;
  const error = app.querySelector('[role=alert]');
  if (params.has('expired')) error.textContent = 'GitHub 登录已失效，请重新登录。';
  const github = app.querySelector('#github-login');
  github.onclick = async () => {
    github.disabled = true;
    try { await startOAuth(tab); }
    catch {
      error.textContent = '无法启动登录，请检查浏览器是否允许本站使用会话存储。';
      github.disabled = false;
    }
  };
  const form = app.querySelector('#admin-login-form');
  form.onsubmit = async event => {
    event.preventDefault();
    const token = form.querySelector('input').value.trim();
    const btn = form.querySelector('button');
    error.textContent = '';
    btn.disabled = true;
    try {
      const identity = await readIdentity(token);
      if (!form.isConnected) return;
      if (!identity) throw new Error('令牌无效或已过期，请重新登录。');
      if (!identity.admin) throw new Error(identity.login + ' 没有此站点的管理员权限。');
      signIn(token, identity);
      navigate(adminPath(tab));
    } catch (err) {
      error.textContent = err.message;
    } finally { btn.disabled = false; }
  };
}
