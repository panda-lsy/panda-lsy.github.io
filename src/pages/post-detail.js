import { fetchPost } from '../api/content.js';
import { renderMarkdown } from '../utils/markdown.js';
import { renderComments } from '../components/comments.js';
import { initScrollAnimations } from '../modules/scroll-animations.js';
import { stripExcerpt } from '../utils/excerpt.js';
import { publicTags } from '../utils/post-tags.js';

export async function renderPostDetail(app, { id }, params) {
  const back = params.size ? `#/posts?${escapeHtml(params.toString())}` : '#/posts';
  app.innerHTML = `
    <div class="page">
      <div class="container">
        <div class="loading">Loading...</div>
      </div>
    </div>
  `;

  const loading = app.querySelector('.loading');
  try {
    const post = await fetchPost(id);

    if (!loading.isConnected) return;
    const date = new Date(post.date).toLocaleDateString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const labelHtml = publicTags(post.labels)
      .map(tag => `<a class="tag" href="#/posts?tag=${encodeURIComponent(tag)}">${escapeHtml(tag)}</a>`)
      .join(' ');

    const bodyHtml = renderMarkdown(stripExcerpt(post.body));

    // Set page title
    document.title = `${post.title} - panda-lsy`;

    app.innerHTML = `
      <div class="page">
        <div class="container">
          <a href="${back}" class="post-detail__back">&larr; 返回文章列表</a>
          <article>
            <header class="post-detail__header">
              <h1 class="post-detail__title">${escapeHtml(post.title)}</h1>
              <div class="post-detail__meta">
                <span>${date}</span>
                <span>${escapeHtml(post.author)}</span>
                ${labelHtml}
              </div>
            </header>
            <div class="post-detail__body">${bodyHtml}</div>
          </article>
          <div id="comments-container"></div>
        </div>
      </div>
    `;

    // Load comments
    const commentsContainer = app.querySelector('#comments-container');
    await renderComments(commentsContainer, parseInt(id));

    // Animate article elements
    if (commentsContainer.isConnected) initScrollAnimations(app);

  } catch (err) {
    if (location.hash.split('?')[0] !== `#/posts/${id}`) return;
    app.innerHTML = `
      <div class="page">
        <div class="container">
          <a href="${back}" class="post-detail__back">&larr; 返回文章列表</a>
          <div class="error-state">
            <p class="error-state__message">Failed to load post #${id}.</p>
          </div>
        </div>
      </div>
    `;
    console.error('Post detail error:', err);
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
