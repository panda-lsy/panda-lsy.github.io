import { get, remove } from '../utils/storage.js';
import { checkAdminAccess } from '../api/auth.js';
import { fetchAllPosts, createPost, updatePost, closePost, reopenPost } from '../api/content.js';
import { showToast } from '../components/toast.js';
import { createPostEditor } from '../components/post-editor.js';
import { initAdminComments } from '../components/admin-comments.js';
import { refreshMusicPlayer } from '../components/music-player.js';
import { clearUser, renderHeader } from '../components/header.js';
import { renderFooter } from '../components/footer.js';
import { navigate } from '../router.js';
import { loadSiteConfig, getSiteValue, saveSiteConfig } from '../api/site-config.js';

export async function renderAdmin(app, _, params) {
  const pat = get('gh_pat');

  if (!pat) {
    navigate(params.get('tab') === 'comments' ? '/login?return=comments' : '/login');
    return;
  }

  const user = await checkAdminAccess(pat).catch(() => null);
  if (location.hash.split('?')[0] !== '#/admin') return;
  if (user) {
    renderDashboard(app, user, params);
    return;
  }

  // Logged in but not admin
  renderUnauthorized(app);
}

function renderUnauthorized(app) {
  const user = get('gh_user');
  app.innerHTML = `
    <div class="page">
      <div class="admin-login">
        <h1 class="admin-login__title">Access Denied</h1>
        <p style="color:var(--color-text-secondary);margin-bottom:var(--space-6)">
          ${user ? `Logged in as <strong>${escapeHtml(user.login)}</strong>. ` : ''}
          Only the repository owner or collaborators can access the admin dashboard.
        </p>
        <div style="display:flex;gap:var(--space-3);justify-content:center">
          <a href="#/user" class="btn">View Profile</a>
          <button class="btn" id="unauthorized-logout">Logout</button>
        </div>
      </div>
    </div>
  `;
  app.querySelector('#unauthorized-logout').addEventListener('click', () => {
    clearUser();
    renderHeader(document.getElementById('header-mount'));
    showToast('Logged out');
    navigate('/login');
  });
}

async function renderDashboard(app, user, params) {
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
          <button data-section="posts">文章管理</button>
          <button data-section="comments">评论管理</button>
          <button data-section="settings">站点设置</button>
        </nav>

        <section class="admin-section" id="admin-posts">
          <div class="admin-section__header">
            <h2 class="admin-section__title">文章</h2>
            <button class="btn btn--primary btn--sm" id="new-post-btn">新建文章</button>
          </div>
          <div class="admin-post-list" id="admin-post-list">
            <div class="loading">Loading...</div>
          </div>
        </section>

        <section class="admin-section" id="admin-comments" hidden></section>
        <section class="admin-section" id="admin-settings" hidden>
          <h2 class="admin-section__title">站点设置</h2>
          <div class="admin-settings">
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-siteName">站点名称</label>
                <input type="text" class="input" id="cfg-siteName" placeholder="panda-lsy" />
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-heroTitle">首页标题</label>
                <input type="text" class="input" id="cfg-heroTitle" placeholder="你好，我是盛夏" />
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-heroTagline">首页个人简介</label>
                <input type="text" class="input" id="cfg-heroTagline" placeholder="首页个人简介" />
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-recentTitle">最新文章栏目标题</label>
                <input type="text" class="input" id="cfg-recentTitle" placeholder="最新文章" />
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-footerText">页脚文字</label>
                <input type="text" class="input" id="cfg-footerText" placeholder="Built with simplicity." />
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-aboutContent">关于页面正文（Markdown）</label>
                <textarea class="admin-editor__textarea" id="cfg-aboutContent" style="min-height:200px" placeholder="Write your about page in Markdown..."></textarea>
              </div>
            </div>
            <div class="admin-settings__row">
              <div style="flex:1">
                <label class="admin-editor__label" for="cfg-musicPlaylistId">网易云音乐歌单 ID</label>
                <input type="text" class="input" id="cfg-musicPlaylistId" placeholder="e.g. 123456789" />
              </div>
            </div>
            <div class="admin-settings__row">
              <button class="btn btn--primary btn--sm" id="save-config-btn">保存设置</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  const postListEl = app.querySelector('#admin-post-list');
  const avatar = app.querySelector('.admin-account img');
  if (user.avatar_url) avatar.src = user.avatar_url;
  else avatar.remove();
  const tabs = [...app.querySelectorAll('.admin-nav button')];
  const comments = initAdminComments(app.querySelector('#admin-comments'), user.login);
  let postsLoaded = false;
  function select(section) {
    for (const tab of tabs) {
      const selected = tab.dataset.section === section;
      tab.setAttribute('aria-pressed', String(selected));
      app.querySelector('#admin-' + tab.dataset.section).hidden = !selected;
    }
    if (section === 'comments') comments.refresh();
    if (section === 'posts' && !postsLoaded) {
      postsLoaded = true;
      loadPosts(postListEl);
    }
  }
  for (const tab of tabs) {
    tab.onclick = () => {
      const section = tab.dataset.section;
      const url = section === 'posts' ? '#/admin' : '#/admin?tab=' + section;
      history.replaceState(history.state, '', url);
      select(section);
    };
  }
  select(tabs.some(tab => tab.dataset.section === params.get('tab')) ? params.get('tab') : 'posts');

  app.querySelector('#logout-btn').addEventListener('click', () => {
    clearUser();
    showToast('Logged out');
    renderHeader(document.getElementById('header-mount'));
    navigate('/login');
  });

  app.querySelector('#new-post-btn').addEventListener('click', () => {
    openEditor(null, () => loadPosts(postListEl));
  });

  app.querySelector('#save-config-btn').addEventListener('click', async () => {
    const updates = {};
    ['siteName', 'heroTitle', 'heroTagline', 'recentTitle', 'footerText', 'aboutContent', 'musicPlaylistId'].forEach(key => {
      const input = app.querySelector(`#cfg-${key}`);
      if (input) updates[key] = input.value.trim();
    });

    try {
      await saveSiteConfig(updates);
      showToast('Settings saved');
      // Refresh components that depend on config
      renderHeader(document.getElementById('header-mount'));
      renderFooter(document.getElementById('footer-mount'));
      if (updates.musicPlaylistId !== undefined) await refreshMusicPlayer();
    } catch (err) {
      showToast('Failed to save: ' + err.message, 'error');
    }
  });

  // Load current config values into form
  await loadSiteConfig();
  ['siteName', 'heroTitle', 'heroTagline', 'recentTitle', 'footerText', 'aboutContent', 'musicPlaylistId'].forEach(key => {
    const input = app.querySelector(`#cfg-${key}`);
    if (input) input.value = getSiteValue(key);
  });

  async function loadPosts(listEl) {
    listEl.innerHTML = '<div class="loading">Loading...</div>';
    try {
      const posts = await fetchAllPosts();
      if (posts.length === 0) {
        listEl.innerHTML = '<p style="color:var(--color-text-muted)">No posts yet.</p>';
        return;
      }

      listEl.innerHTML = posts.map(post => {
        const date = new Date(post.date).toLocaleDateString('zh-CN');
        const isClosed = post.state === 'closed';
        const labels = post.labels.filter(l => l !== 'post' && l !== 'site-config');
        return `
          <div class="admin-post-item" data-number="${post.id}">
            <span class="admin-post-item__title" style="${isClosed ? 'opacity:0.5' : ''}">
              ${escapeHtml(post.title)}
              ${labels.map(l => `<span class="tag" style="margin-left:4px">${escapeHtml(l)}</span>`).join('')}
              ${isClosed ? '<span class="tag" style="margin-left:4px;color:#999">closed</span>' : ''}
            </span>
            <span class="admin-post-item__date">${date}</span>
            <div class="admin-post-item__actions">
              <button class="btn btn--sm" data-edit="${post.id}">编辑</button>
              ${isClosed
                ? `<button class="btn btn--sm" data-reopen="${post.id}">重新发布</button>`
                : `<button class="btn btn--sm" data-close="${post.id}">关闭</button>`
              }
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
          const num = parseInt(btn.dataset.edit);
          const post = posts.find(p => p.id === num);
          openEditor(post, () => loadPosts(listEl));
        });
      });

      listEl.querySelectorAll('[data-close]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const num = parseInt(btn.dataset.close);
          try {
            await closePost(num);
            showToast('Post closed');
            loadPosts(listEl);
          } catch (err) {
            showToast('Failed: ' + err.message, 'error');
          }
        });
      });

      listEl.querySelectorAll('[data-reopen]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const num = parseInt(btn.dataset.reopen);
          try {
            await reopenPost(num);
            showToast('Post reopened');
            loadPosts(listEl);
          } catch (err) {
            showToast('Failed: ' + err.message, 'error');
          }
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="error-state"><p>Failed to load posts.</p></div>`;
      console.error('Admin posts error:', err);
    }
  }

  function openEditor(post, onSave) {
    const editorEl = createPostEditor({
      post,
      onSave: async (data) => {
        try {
          if (post) {
            await updatePost(post.id, data);
            showToast('Post updated');
          } else {
            await createPost(data);
            showToast('Post created');
          }
          editorEl.remove();
          onSave();
        } catch (err) {
          showToast('Failed: ' + err.message, 'error');
        }
      },
      onCancel: () => {
        editorEl.remove();
      },
    });
    document.body.appendChild(editorEl);
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
