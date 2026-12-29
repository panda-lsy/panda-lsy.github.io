import { get } from '../utils/storage.js';
import { loginPath, refreshIdentity } from '../api/auth.js';
import { showToast } from '../components/toast.js';
import { initStats } from '../components/admin-stats.js';
import { initAdminPosts } from '../components/admin-posts.js';
import { initAdminComments } from '../components/admin-comments.js';
import { initMediaLibrary } from '../components/media-library.js';
import { initCatalog } from '../components/admin-catalog.js';
import { initSiteSettings } from '../components/site-settings.js';
import { clearUser, renderHeader } from '../components/header.js';
import { navigate } from '../router.js';
import { getSiteValue } from '../api/site-config.js';

export async function renderAdmin(app, _, params) {
  const login = loginPath(params.get('tab'));
  if (!get('gh_pat')) return navigate(login);
  app.innerHTML = '<div class="page"><div class="loading">正在验证管理员权限…</div></div>';
  const loading = app.firstElementChild;
  let user;
  try { user = await refreshIdentity(); }
  catch { user = undefined; }
  if (!loading.isConnected || location.hash.split('?')[0] !== '#/admin') return;
  if (user === null) return navigate(login + '&expired=1');
  if (user?.admin) return renderDashboard(app, user, params);

  app.innerHTML = `
    <div class="page">
      <div class="admin-login">
        <h1 class="admin-login__title">${user ? '当前账号没有管理员权限' : '暂时无法验证权限'}</h1>
        <p>${user ? '已登录 ' + escapeHtml(user.login) + '，请使用站长或仓库协作者账号。' : '登录状态已保留。请检查网络后重试。'}</p>
        <div class="session-actions">
          <button class="btn" type="button">重新验证</button>
          <a href="#${login}" class="btn">切换账号</a>
        </div>
      </div>
    </div>`;
  app.querySelector('button').onclick = () => location.reload();
}

function renderDashboard(app, user, params) {
  document.title = `Admin - ${getSiteValue('siteName')}`;
  app.innerHTML = `
    <div class="page admin-dashboard">
      <div class="container container--wide">
        <div class="admin-topbar">
          <h1 class="admin-topbar__title">Admin</h1>
          <div class="admin-account">
            <a href="#/user">
              <img width="24" height="24" alt="" />
              <span>${escapeHtml(user.login)}</span>
            </a>
            <button class="btn btn--sm" id="logout-btn">退出</button>
          </div>
        </div>

        <nav class="admin-nav" aria-label="后台导航">
          <button data-section="dashboard">数据概览</button>
          <button data-section="posts">文章管理</button>
          <button data-section="media">媒体库</button>
          <button data-section="comments">评论管理</button>
          <button data-section="projects">项目管理</button>
          <button data-section="timeline">时间轴管理</button>
          <button data-section="settings">站点设置</button>
        </nav>

        <section class="admin-section" id="admin-dashboard"></section>
        <section class="admin-section" id="admin-posts" hidden></section>

        <section class="admin-section" id="admin-media" hidden></section>
        <section class="admin-section" id="admin-comments" hidden></section>
        <section class="admin-section" id="admin-projects" hidden></section>
        <section class="admin-section" id="admin-timeline" hidden></section>
        <section class="admin-section" id="admin-settings" hidden></section>
      </div>
    </div>
  `;

  const stats = initStats(app.querySelector('#admin-dashboard'));
  const posts = initAdminPosts(app.querySelector('#admin-posts'), user.login);
  const media = initMediaLibrary(app.querySelector('#admin-media'), item => posts.writeWithImage(item));
  const avatar = app.querySelector('.admin-account img');
  if (user.avatar_url) avatar.src = user.avatar_url;
  else avatar.remove();
  const tabs = [...app.querySelectorAll('.admin-nav button')];
  const comments = initAdminComments(app.querySelector('#admin-comments'), user.login);
  const settings = initSiteSettings(app.querySelector('#admin-settings'));
  const projects = initCatalog(app.querySelector('#admin-projects'), 'projects');
  const timeline = initCatalog(app.querySelector('#admin-timeline'), 'timeline');
  let postsLoaded = false;
  function select(section) {
    for (const tab of tabs) {
      const selected = tab.dataset.section === section;
      tab.setAttribute('aria-pressed', String(selected));
      app.querySelector('#admin-' + tab.dataset.section).hidden = !selected;
    }
    if (section === 'dashboard') stats.open();
    if (section === 'media') media.open();
    if (section === 'comments') comments.refresh();
    if (section === 'projects') projects.open();
    if (section === 'timeline') timeline.open();
    if (section === 'settings') settings.open();
    if (section === 'posts' && !postsLoaded) {
      postsLoaded = true;
      posts.refresh();
    }
  }
  for (const tab of tabs) {
    tab.onclick = () => {
      const section = tab.dataset.section;
      const url = section === 'dashboard' ? '#/admin' : '#/admin?tab=' + section;
      history.replaceState(history.state, '', url);
      select(section);
    };
  }
  select(tabs.some(tab => tab.dataset.section === params.get('tab')) ? params.get('tab') : 'dashboard');

  app.querySelector('#logout-btn').addEventListener('click', () => {
    clearUser();
    showToast('Logged out');
    renderHeader(document.getElementById('header-mount'));
    navigate('/login');
  });

  // The settings panel keeps unsaved edits when switching tabs.
  return posts.cleanup;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
