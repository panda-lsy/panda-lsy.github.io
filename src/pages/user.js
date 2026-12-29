import { get } from '../utils/storage.js';
import { refreshIdentity } from '../api/auth.js';
import { clearUser, renderHeader } from '../components/header.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../router.js';

export async function renderUser(app) {
  let user;
  const pat = get('gh_pat');

  if (!pat) {
    app.innerHTML = `
      <div class="page">
        <div class="user-page">
          <p style="color:var(--color-text-secondary)">Not logged in.</p>
          <a href="#/login" class="btn" style="margin-top:var(--space-4)">Login</a>
        </div>
      </div>
    `;
    return;
  }

  try { user = await refreshIdentity(); }
  catch {
    if (location.hash !== '#/user') return;
    app.innerHTML = '<div class="page"><div class="user-page"><p>GitHub 验证暂时不可用，已保留登录。</p><a class="btn" href="#/admin">重试进入 Admin</a> <a class="btn" href="#/login">重新登录</a></div></div>';
    return;
  }
  if (location.hash !== '#/user') return;
  if (!user) return navigate('/login?expired=1');
  const isAdmin = user.admin;

  app.innerHTML = `
    <div class="page">
      <div class="user-page">
        <img class="user-page__avatar" src="${user.avatar_url}" alt="${user.login}" />
        <h1 class="user-page__name">${user.login}</h1>
        <span class="user-page__role">${isAdmin ? 'Admin' : 'User'}</span>

        <div class="user-page__links">
          <a href="https://github.com/${user.login}" target="_blank" rel="noopener noreferrer" class="user-page__link">
            github.com/${user.login}
          </a>
        </div>

        <div class="user-page__actions">
          ${isAdmin ? `<a href="#/admin" class="btn btn--primary user-page__btn">Admin 管理后台</a>` : ''}
          <button class="btn user-page__btn" id="user-logout">Logout</button>
        </div>
      </div>
    </div>
  `;

  app.querySelector('#user-logout').addEventListener('click', () => {
    clearUser();
    renderHeader(document.getElementById('header-mount'));
    showToast('Logged out');
    window.location.hash = '#/';
  });
}
