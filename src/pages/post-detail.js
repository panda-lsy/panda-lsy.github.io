import { fetchPost, fetchPublishedPosts, recordView } from '../api/content.js';
import { getSiteValue } from '../api/site-config.js';
import { renderMarkdown } from '../utils/markdown.js';
import { renderComments } from '../components/comments.js';
import { initReading } from '../modules/reading.js';
import { calendar } from '../utils/calendar.js';
import { stripExcerpt } from '../utils/excerpt.js';
import { publicTags } from '../utils/post-tags.js';

async function renderNeighbors(nav, id, query) {
  try {
    const posts = await fetchPublishedPosts();
    if (!nav.isConnected) return;
    const index = posts.findIndex(post => post.id === id);
    if (index === -1) return;

    // The public archive is newest first. Read forward in publication order.
    for (const [post, rel, label] of [
      [posts[index + 1], 'prev', '← 上一篇'],
      [posts[index - 1], 'next', '下一篇 →'],
    ]) {
      if (!post) continue;
      const link = document.createElement('a');
      link.href = `#/posts/${post.id}${query}`;
      link.rel = rel;
      const direction = document.createElement('span');
      direction.textContent = label;
      link.append(direction, post.title);
      nav.append(link);
      nav.hidden = false;
    }
  } catch (err) {
    console.warn('Could not load adjacent posts:', err);
  }
}

export function renderPostDetail(app, { id }, params) {
  const query = params.size ? `?${params}` : '';
  app.innerHTML = `
    <div class="page post-detail">
      <div class="container">
        <a class="post-detail__back">← 返回文章列表</a>
        <div class="loading" role="status">正在加载文章…</div>
      </div>
    </div>
  `;
  const root = app.firstElementChild;
  const container = root.querySelector('.container');
  container.querySelector('a').href = '#/posts' + query;
  const loading = container.querySelector('.loading');
  const controller = new AbortController();

  async function load() {
    const post = await fetchPost(id);
    if (controller.signal.aborted || !root.isConnected) return;
    const bodyHtml = renderMarkdown(stripExcerpt(post.body));
    document.title = `${post.title} - ${getSiteValue('siteName')}`;
    loading.outerHTML = `
      <div class="reading-progress" role="progressbar" aria-label="阅读进度" aria-valuenow="0"></div>
      <div class="post-detail__layout">
        <header class="post-detail__header">
          <div class="post-detail__meta"><time></time><span></span></div>
          <h1 class="post-detail__title"></h1>
          <div class="post-detail__tags"></div>
        </header>
        <nav class="post-toc" aria-label="文章目录" hidden>
          <h2>文章目录</h2>
          <button class="post-toc__toggle" aria-controls="post-sections" aria-expanded="false">文章目录</button>
          <ol id="post-sections"></ol>
        </nav>
        <article class="post-detail__body">${bodyHtml}</article>
      </div>
      <nav class="post-detail__nav" aria-label="相邻文章" hidden></nav>
      <div id="comments-container"></div>
    `;
    const time = root.querySelector('time');
    time.dateTime = time.textContent = calendar.format(new Date(post.date));
    root.querySelector('.post-detail__meta span').textContent = post.author;
    root.querySelector('h1').textContent = post.title;
    const tags = root.querySelector('.post-detail__tags');
    for (const tag of publicTags(post.labels)) {
      const link = document.createElement('a');
      link.href = '#/posts?tag=' + encodeURIComponent(tag);
      link.textContent = tag;
      tags.append(link);
    }

    const body = root.querySelector('article');
    // Imported articles sometimes start with an attribution before the title.
    const title = body.querySelector('h1,h2,h3,h4,h5,h6');
    if (title?.tagName === 'H1') {
      const original = title.textContent.trim();
      const published = post.title.trim();
      const shortVariant = original.length >= 32 && published.startsWith(original + ' ')
        && original.length >= published.length * 0.9;
      if (original === published || shortVariant) {
        title.remove();
      }
    }
    if (post.state === 'open' && !post.isDraft) recordView('/posts/' + post.id);
    initReading(root, body, controller.signal);
    renderNeighbors(root.querySelector('.post-detail__nav'), post.id, query);
    renderComments(root.querySelector('#comments-container'), post.id);
  }

  load().catch(err => {
    if (controller.signal.aborted) return;
    loading.textContent = '文章加载失败，请稍后重试。';
    console.error('Post detail error:', err);
  });
  return () => controller.abort();
}
