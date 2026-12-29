import { fetchPublishedPosts } from '../api/content.js';
import { POSTS_PER_PAGE } from '../api/config.js';
import { getSiteValue } from '../api/site-config.js';
import { createPostCard } from '../components/post-card.js';
import { createPagination } from '../components/pagination.js';
import { calendar } from '../utils/calendar.js';
import { publicTags } from '../utils/post-tags.js';
import { stripExcerpt } from '../utils/excerpt.js';

function normalize(text) {
  return text.normalize('NFKC').toLowerCase();
}

function indexPost(post) {
  const tags = publicTags(post.labels);
  const body = stripExcerpt(post.body)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*`]+/g, '')
    .replace(/\s+/g, ' ').trim();
  return {
    id: post.id, title: post.title, tags,
    day: calendar.format(new Date(post.date)),
    excerpt: post.excerpt || (body.length > 120 ? body.slice(0, 120) + '…' : body),
    text: normalize([post.title, ...tags, post.excerpt, body].join(' ')),
  };
}

function buildFilters(posts, tags, archive, buttons) {
  const counts = new Map();
  const periods = new Map();
  for (const post of posts) {
    for (const tag of post.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    for (const key of [post.day.slice(0, 4), post.day.slice(0, 7)]) {
      periods.set(key, (periods.get(key) || 0) + 1);
    }
  }
  // Posts arrive newest first, so each year precedes its months.
  for (const [key, count] of periods) {
    const [year, month] = key.split('-');
    const label = month ? `${year}年${Number(month)}月` : `${year}年全年`;
    archive.add(new Option(`${label} (${count})`, key));
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  for (const [value, count] of [['', posts.length], ...ranked]) {
    const label = value || '全部标签';
    tags.add(new Option(`${label} (${count})`, value));
    const button = document.createElement('button');
    button.dataset.tag = value;
    button.textContent = label;
    const number = document.createElement('span');
    number.textContent = count;
    button.append(number);
    buttons.append(button);
  }
}

function initArchive(root, posts, params) {
  const input = root.querySelector('input');
  const tags = root.querySelector('.posts-tags');
  const archive = root.querySelector('.posts-archive');
  const buttons = root.querySelector('.posts-topics');
  const status = root.querySelector('[role="status"]');
  const reset = root.querySelector('.posts-reset');
  const list = root.querySelector('.posts-list');

  buildFilters(posts, tags, archive, buttons);
  input.value = params.get('q') || '';
  tags.value = params.get('tag') || '';
  archive.value = params.get('date') || '';
  if (!tags.value) tags.selectedIndex = 0;
  if (!archive.value) archive.selectedIndex = 0;
  root.querySelector('.posts-filters').hidden = false;
  root.querySelector('aside').hidden = false;

  function update(requestedPage = 1) {
    const q = input.value.trim();
    const tag = tags.value;
    const date = archive.value;
    const words = normalize(q).split(/\s+/);
    const results = posts.filter(post =>
      (!tag || post.tags.includes(tag)) && post.day.startsWith(date) &&
      words.every(word => post.text.includes(word))
    );
    const totalPages = Math.ceil(results.length / POSTS_PER_PAGE);
    const page = Math.max(1, Math.min(requestedPage, totalPages));
    const query = new URLSearchParams();
    if (q) query.set('q', q);
    if (tag) query.set('tag', tag);
    if (date) query.set('date', date);
    if (page > 1) query.set('page', page);
    const suffix = query.size ? `?${query}` : '';
    const hash = '#/posts' + suffix;
    if (location.hash !== hash) history.replaceState(history.state, '', hash);

    for (const button of buttons.children) {
      button.setAttribute('aria-pressed', String(tag === button.dataset.tag));
    }
    reset.hidden = !(q || tag || date);
    status.textContent = reset.hidden ? `共 ${posts.length} 篇文章` : `找到 ${results.length} 篇文章`;
    const offset = (page - 1) * POSTS_PER_PAGE;
    const visible = results.slice(offset, offset + POSTS_PER_PAGE);
    list.replaceChildren(...visible.map(post => createPostCard(post, suffix, tag)));
    if (!results.length) {
      list.innerHTML = posts.length
        ? '<p class="posts-empty">没有匹配的文章，试试其他关键词或清除筛选。</p>'
        : '<p class="posts-empty">还没有公开文章。</p>';
    }
    if (totalPages > 1) {
      list.append(createPagination({ page, totalPages, onChange: next => {
        update(next);
        showResults();
      }}));
    }
  }

  function showResults() {
    status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  input.addEventListener('input', event => {
    if (!event.isComposing) update();
  });
  input.addEventListener('compositionend', () => update());
  tags.onchange = archive.onchange = () => update();
  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-tag]');
    if (!button) return;
    const tag = button.dataset.tag;
    tags.value = tags.value === tag ? '' : tag;
    update();
    if (!button.isConnected || status.getBoundingClientRect().top < 70) showResults();
  });
  reset.onclick = () => {
    input.value = tags.value = archive.value = '';
    update();
    input.focus();
  };
  update(parseInt(params.get('page'), 10) || 1);
}

export function renderPosts(app, _, params) {
  document.title = `Posts - ${getSiteValue('siteName')}`;
  app.innerHTML = `
    <div class="page posts-page">
      <div class="container container--wide">
        <header class="posts-header">
          <h1>Posts</h1>
          <div class="posts-filters" role="search" hidden>
            <label class="posts-search">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
              </svg>
              <input type="search" placeholder="搜索标题、正文或标签" aria-label="搜索文章">
            </label>
            <select class="posts-tags" aria-label="按标签筛选"></select>
            <select class="posts-archive" aria-label="按时间归档">
              <option value="">全部时间</option>
            </select>
          </div>
        </header>
        <div class="posts-layout">
          <aside hidden>
            <h2>标签分类</h2>
            <div class="posts-topics"></div>
          </aside>
          <section aria-label="文章列表">
            <div class="posts-summary">
              <span role="status" tabindex="-1">正在加载文章…</span>
              <button class="posts-reset" hidden>清除筛选</button>
            </div>
            <div class="posts-list"></div>
          </section>
        </div>
      </div>
    </div>
  `;
  const root = app.querySelector('.posts-page');
  const status = root.querySelector('[role="status"]');
  const list = root.querySelector('.posts-list');
  async function load() {
    list.replaceChildren();
    status.textContent = '正在加载文章…';
    try {
      const posts = await fetchPublishedPosts();
      if (!root.isConnected || location.hash.split('?')[0] !== '#/posts') return;
      posts.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      initArchive(root, posts.map(indexPost), params);
    } catch (err) {
      status.textContent = '文章加载失败，请稍后重试。';
      list.innerHTML = '<button class="btn">重新加载</button>';
      list.querySelector('button').onclick = load;
      console.error('Posts page error:', err);
    }
  }
  load();
}
