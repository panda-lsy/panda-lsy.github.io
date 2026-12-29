import { fetchAdminComments, postComment, deleteComment } from '../api/content.js';
import { dateFormat, editor, renderBody } from './comments.js';
import { createPagination } from './pagination.js';
import { showToast } from './toast.js';

export function initAdminComments(panel, login) {
  panel.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">评论 <span class="moderation-count"></span></h2>
      <form class="moderation-search" role="search">
        <input type="search" class="input" aria-label="搜索评论" placeholder="搜索作者、评论或文章标题">
        <button class="btn btn--sm">搜索</button>
        <button class="btn btn--sm" type="button">刷新</button>
      </form>
    </div>
    <p class="moderation-status" role="status"></p>
    <div class="moderation-list"></div>
    <div class="moderation-pages"></div>
  `;
  const search = panel.querySelector('form');
  const input = search.querySelector('input');
  const count = panel.querySelector('.moderation-count');
  const status = panel.querySelector('.moderation-status');
  const list = panel.querySelector('.moderation-list');
  const pages = panel.querySelector('.moderation-pages');
  const drafts = new Map();
  let query = '';
  let page = 1;
  let requestId = 0;
  let saving = false;

  function row(comment) {
    const { post, user, parent } = comment;
    const published = post.state === 'open';
    const entry = document.createElement('article');
    entry.className = 'moderation-entry comments';
    entry.dataset.commentId = comment.id;
    entry.innerHTML = `
      <div class="moderation-content">
        <header class="comments__byline">
          <strong></strong><time></time><span></span>
        </header>
        <blockquote hidden></blockquote>
        <div class="comments__body post-detail__body"></div>
        <div class="comments__actions">
          ${published ? '<button data-action="reply">回复</button>' : '<span>文章重新公开后可回复</span>'}
          <button data-action="delete">删除</button>
        </div>
        <div class="comments__inline"></div>
      </div>
      <div class="moderation-source"><span></span></div>
    `;
    entry.querySelector('strong').textContent = '@' + user.login;
    const time = entry.querySelector('time');
    time.dateTime = comment.date;
    time.textContent = dateFormat.format(new Date(comment.date));
    entry.querySelector('header span').textContent = `${comment.likes} 赞`;
    if (comment.parentId) {
      const quote = entry.querySelector('blockquote');
      quote.hidden = false;
      if (parent) {
        renderBody(quote, parent.excerpt, { images: false });
        quote.textContent = `回复 @${parent.login} · ${quote.textContent.trim() || '图片或附件'}`;
      } else quote.textContent = '原评论已删除';
    }
    renderBody(entry.querySelector('.comments__body'), comment.body);

    const source = entry.querySelector('.moderation-source');
    source.firstElementChild.textContent = published ? '所属文章' : post.state === 'draft' ? '草稿' : '已关闭';
    const title = document.createElement(published ? 'a' : 'p');
    title.textContent = post.title;
    if (published) {
      title.href = '#/posts/' + post.id;
      title.target = '_blank';
      title.rel = 'noopener';
    }
    source.append(title);

    const actions = entry.querySelector('.comments__actions');
    const inline = entry.querySelector('.comments__inline');
    const reply = actions.querySelector('[data-action="reply"]');
    if (reply) reply.onclick = () => {
      actions.hidden = true;
      const close = () => {
        drafts.delete(comment.id);
        inline.replaceChildren();
        actions.hidden = false;
        reply.focus({ preventScroll: true });
      };
      const hint = document.createElement('p');
      hint.textContent = '公开回复 @' + user.login;
      const form = editor({
        login, initial: drafts.get(comment.id), label: '发表回复', cancel: close,
        async submit(body) {
          if (saving) throw new Error('Busy');
          saving = true;
          try {
            await postComment(post.id, body, comment.id);
            close();
            showToast('回复已发表');
          } finally {
            saving = false;
          }
          await refresh();
        },
      });
      inline.append(hint, form);
      const textarea = form.querySelector('textarea');
      textarea.addEventListener('input', () => drafts.set(comment.id, textarea.value));
      textarea.focus();
    };
    const remove = actions.querySelector('[data-action="delete"]');
    remove.onclick = async () => {
      if (saving || !confirm(`删除 @${user.login} 在《${post.title}》下的这条评论？已有回复会保留。\n\n${comment.body.slice(0, 120)}`)) return;
      saving = remove.disabled = true;
      try {
        await deleteComment(comment.id);
        drafts.delete(comment.id);
        showToast('评论已删除');
      } catch {
        showToast('删除失败，请刷新后重试。', 'error');
        return;
      } finally {
        saving = remove.disabled = false;
      }
      await refresh();
    };
    return entry;
  }

  async function refresh(target = page) {
    if (saving || !panel.isConnected) return;
    page = target;
    const current = ++requestId;
    list.replaceChildren();
    pages.replaceChildren();
    count.textContent = '';
    status.textContent = '正在加载评论…';
    try {
      const { comments, perPage, total } = await fetchAdminComments(page, query);
      if (current !== requestId || !panel.isConnected) return;
      const totalPages = Math.max(1, Math.ceil(total / perPage));
      if (page > totalPages) return refresh(totalPages);
      count.textContent = total;
      status.textContent = total ? '' : query ? '没有匹配的评论，请更换关键词。' : '还没有评论。读者留言后会显示在这里。';
      list.append(...comments.map(row));
      if (totalPages > 1) pages.append(createPagination({
        page, totalPages, label: '评论翻页',
        onChange(next) {
          refresh(next);
          panel.scrollIntoView({ block: 'start', behavior: 'instant' });
        },
      }));
    } catch {
      if (current !== requestId) return;
      status.textContent = '评论加载失败，请检查管理员登录状态后刷新。';
    }
  }

  search.onsubmit = event => {
    event.preventDefault();
    if (saving) return;
    query = input.value.trim();
    refresh(1);
  };
  input.oninput = () => {
    if (!input.value && query) search.requestSubmit();
  };
  search.querySelector('[type="button"]').onclick = () => {
    input.value = query;
    refresh();
  };
  return { refresh };
}
