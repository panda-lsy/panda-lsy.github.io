import './styles/reset.css';
import './styles/variables.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/header.css';
import './styles/footer.css';
import './styles/components.css';
import './styles/home.css';
import './styles/posts.css';
import './styles/admin.css';
import './styles/stats.css';
import './styles/catalog.css';
import './styles/media.css';
import './styles/music-player.css';
import './styles/login.css';
import './styles/user.css';
import './styles/comments.css';
import './styles/animations.css';
import './styles/timeline.css';
import './styles/pages.css';

import { refreshIdentity } from './api/auth.js';
import { get } from './utils/storage.js';
import { addRoute, initRouter } from './router.js';
import { renderHeader } from './components/header.js';
import { renderFooter } from './components/footer.js';
import { renderHome } from './pages/home.js';
import { renderPosts } from './pages/posts.js';
import { renderPostDetail } from './pages/post-detail.js';
import { renderAdmin } from './pages/admin.js';
import { renderAuthCallback } from './pages/auth-callback.js';
import { renderLogin } from './pages/login.js';
import { renderUser } from './pages/user.js';
import { renderTimeline } from './pages/timeline.js';
import { renderAbout } from './pages/about.js';
import { renderProjects } from './pages/projects.js';
import { initMusicPlayer } from './components/music-player.js';
import { getSiteValue, loadSiteConfig } from './api/site-config.js';

addRoute(/^\/$/, renderHome);
addRoute(/^\/posts$/, renderPosts);
addRoute(/^\/posts\/(?<id>\d+)$/, renderPostDetail);
addRoute(/^\/timeline$/, renderTimeline);
addRoute(/^\/about$/, renderAbout);
addRoute(/^\/projects$/, renderProjects);
addRoute(/^\/admin$/, renderAdmin);
addRoute(/^\/auth\/callback$/, renderAuthCallback);
addRoute(/^\/login$/, renderLogin);
addRoute(/^\/user$/, renderUser);

function bootstrap() {
  // Rewrite the callback before installing the router, without a second hashchange.
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error') && query.has('state')) {
    history.replaceState(null, '', location.pathname + '#/auth/callback?' + query);
  }

  renderHeader(document.getElementById('header-mount'));
  renderFooter(document.getElementById('footer-mount'));
  window.addEventListener('site-config-change', ({ detail }) => {
    const name = getSiteValue('siteName');
    const brand = document.querySelector('.site-header__name');
    if (brand) brand.textContent = name;
    const suffix = ' - ' + detail.previousName;
    if (document.title.endsWith(suffix)) document.title = document.title.slice(0, -suffix.length) + ' - ' + name;
    renderFooter(document.getElementById('footer-mount'));
  });
  window.addEventListener('storage', e => {
    if (e.key === 'gh_user' || e.key === 'gh_pat') renderHeader(document.getElementById('header-mount'));
    if (e.key === 'site_config_cache') loadSiteConfig();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadSiteConfig();
  });
  window.addEventListener('hashchange', () => {
    if (/^#\/(projects|timeline)(\?|$)/.test(location.hash)) loadSiteConfig();
  });
  if (location.hash && location.hash !== '#/') loadSiteConfig();
  if (get('gh_pat') && !/^#\/(admin|user|auth|login)/.test(location.hash) && get('gh_user')?.admin == null) {
    refreshIdentity().catch(() => {});
  }
  initRouter();
  initMusicPlayer(document.getElementById('music-player-mount'));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
