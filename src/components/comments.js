import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { fetchComments, postComment, editComment, deleteComment, setCommentLike } from '../api/content.js';
import { get } from '../utils/storage.js';
import { showToast } from './toast.js';

export const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function renderBody(element, text, { images = true } = {}) {
  const content = DOMPurify.sanitize(marked.parse(text, { breaks: true, gfm: true }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['p', 'br', 'a', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'code', 'pre',
      'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'hr'],
    ALLOWED_ATTR: ['alt', 'src', 'href', 'title'],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: images ? [] : ['img'],
  });
  for (const link of content.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow ugc';
  }
  for (const image of content.querySelectorAll('img')) image.referrerPolicy = 'no-referrer';
  element.replaceChildren(content);
}

export function editor({ initial = '', submit, cancel, label, login }) {
  const form = document.createElement('form');
  form.className = 'comments__form';
  form.innerHTML = `
    <div class="comments__tabs">
      <button type="button" aria-pressed="true">撰写</button>
      <button type="button" aria-pressed="false">预览</button>
      <span>Markdown</span>
    </div>
    <textarea rows="4" placeholder="写下你的想法，支持 Markdown…"></textarea>
    <div class="comments__preview post-detail__body" hidden></div>
    <div class="comments__controls">
      <span role="status"></span>
      ${cancel ? '<button type="button" class="comments__cancel">取消</button>' : ''}
      ${login ? '<button class="btn btn--primary btn--sm" type="submit" disabled></button>'
        : '<a class="btn btn--primary btn--sm" href="#/login">登录后发表</a>'}
    </div>
  `;
  const textarea = form.querySelector('textarea');
  const preview = form.querySelector('.comments__preview');
  const submitButton = form.querySelector('[type="submit"]');
  const [write, view] = form.querySelectorAll('.comments__tabs button');
  const status = form.querySelector('[role="status"]');
  textarea.value = initial;
  textarea.setAttribute('aria-label', label);

  function switchMode(showPreview) {
    write.setAttribute('aria-pressed', String(!showPreview));
    view.setAttribute('aria-pressed', String(showPreview));
    textarea.hidden = showPreview;
    preview.hidden = !showPreview;
    if (showPreview) {
      if (textarea.value.trim()) renderBody(preview, textarea.value.trim());
      else preview.textContent = '写点内容再预览吧。';
    } else textarea.focus();
  }
  write.onclick = () => switchMode(false);
  view.onclick = () => switchMode(true);
  if (cancel) form.querySelector('.comments__cancel').onclick = cancel;
  if (!login) {
    form.onsubmit = event => event.preventDefault();
    form.querySelector('a').onclick = () => {
      try {
        sessionStorage.setItem('comment-return', JSON.stringify({ path: location.hash, body: textarea.value }));
      } catch { /* Storage may be disabled. */ }
    };
    return form;
  }

  submitButton.textContent = label;
  textarea.oninput = () => {
    submitButton.disabled = !textarea.value.trim();
    status.textContent = '';
  };
  textarea.oninput();
  textarea.onkeydown = event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submitButton.disabled) return;
    const controls = form.querySelectorAll('button, textarea');
    controls.forEach(control => { control.disabled = true; });
    status.textContent = '正在提交…';
    try {
      await submit(textarea.value.trim());
      textarea.value = '';
      status.textContent = '';
      if (form.isConnected) switchMode(false);
    } catch (err) {
      status.textContent = err.message.includes('token') ? '登录已失效，请重新登录。' : '提交失败，请重试。';
    } finally {
      controls.forEach(control => { control.disabled = false; });
      submitButton.disabled = !textarea.value.trim();
    }
  };
  return form;
}

export async function renderComments(container, postId) {
  const login = get('gh_pat') && get('gh_user')?.login;
  container.innerHTML = `
    <section class="comments" aria-label="文章评论">
      <h2>评论 <span aria-live="polite"></span></h2>
      <div class="comments__composer"></div>
      <div class="comments__list"><p role="status">正在加载评论…</p></div>
    </section>
  `;
  const count = container.querySelector('h2 span');
  const list = container.querySelector('.comments__list');
  const composer = container.querySelector('.comments__composer');
  let comments = [];

  function item(comment, parent) {
    const row = document.createElement('div');
    row.className = 'comments__item';
    if (comment.parentId) row.classList.add('comments__reply');
    row.dataset.commentId = comment.id;
    row.innerHTML = `
      <div class="comments__byline">
        <a target="_blank" rel="noopener noreferrer"></a>
        <time></time>
      </div>
      <div class="comments__body post-detail__body"></div>
      <div class="comments__actions">
        <button data-action="like">
          <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" aria-hidden="true">
            <path d="M12 21 3.6 12.6A5.9 5.9 0 0 1 12 4.3a5.9 5.9 0 0 1 8.4 8.3Z"/>
          </svg><span></span>
        </button>
        <button data-action="reply">回复</button>
        ${login === comment.user.login ? '<button data-action="edit">编辑</button><button data-action="delete">删除</button>' : ''}
      </div>
      <div class="comments__inline"></div>
    `;
    const author = row.querySelector('a');
    author.href = 'https://github.com/' + encodeURIComponent(comment.user.login);
    author.textContent = comment.user.login;
    if (comment.user.avatar_url?.startsWith('https://')) {
      const avatar = document.createElement('img');
      avatar.src = comment.user.avatar_url;
      avatar.alt = '';
      avatar.loading = 'lazy';
      author.prepend(avatar);
    }
    if (comment.parentId) {
      const target = document.createElement('span');
      target.textContent = parent ? '回复 @' + parent.user.login : '回复的评论已删除';
      author.after(target);
    }
    const time = row.querySelector('time');
    time.dateTime = comment.date;
    time.textContent = dateFormat.format(new Date(comment.date));
    const body = row.querySelector('.comments__body');
    renderBody(body, comment.body);
    const like = row.querySelector('[data-action="like"]');
    function updateLike() {
      like.setAttribute('aria-pressed', String(Boolean(comment.liked)));
      like.setAttribute('aria-label', (comment.liked ? '取消点赞，' : '点赞，') + (comment.likes || 0) + ' 人点赞');
      like.querySelector('span').textContent = comment.likes || '点赞';
    }
    updateLike();
    like.onclick = async () => {
      if (!login) return requireLogin();
      like.disabled = true;
      try {
        Object.assign(comment, await setCommentLike(comment.id, !comment.liked));
        updateLike();
      } catch {
        showToast('点赞操作失败，请重试。', 'error');
      } finally {
        like.disabled = false;
      }
    };

    const actions = row.querySelector('.comments__actions');
    const inline = row.querySelector('.comments__inline');
    function openEditor(editing) {
      if (!login) return requireLogin();
      actions.hidden = true;
      body.hidden = editing;
      const close = () => {
        inline.replaceChildren();
        actions.hidden = body.hidden = false;
      };
      const form = editor({
        login, cancel: close, initial: editing ? comment.body : '',
        label: editing ? '保存修改' : '发表回复',
        async submit(text) {
          if (editing) {
            const saved = await editComment(comment.id, text);
            comment.body = saved.body;
            renderBody(body, saved.body);
            close();
          } else {
            const child = await postComment(postId, text, comment.id);
            comments.push(child);
            close();
            row.after(item(child, comment));
            updateCount();
          }
        },
      });
      if (!editing) {
        const hint = document.createElement('p');
        hint.textContent = '回复 @' + comment.user.login;
        inline.append(hint);
      }
      inline.append(form);
      form.querySelector('textarea').focus();
    }
    row.querySelector('[data-action="reply"]').onclick = () => openEditor(false);
    if (login === comment.user.login) {
      row.querySelector('[data-action="edit"]').onclick = () => openEditor(true);
      row.querySelector('[data-action="delete"]').onclick = async event => {
        if (!confirm('确定删除这条评论吗？已收到的回复会保留。')) return;
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await deleteComment(comment.id);
          comments = comments.filter(entry => entry.id !== comment.id);
          renderList();
        } catch {
          button.disabled = false;
          showToast('删除失败，请重试。', 'error');
        }
      };
    }
    return row;
  }

  function requireLogin() {
    composer.querySelector('a').focus();
    showToast('请先登录，再回复或点赞。');
  }

  function updateCount() {
    count.textContent = comments.length;
  }

  function renderList() {
    updateCount();
    list.replaceChildren();
    if (!comments.length) {
      list.innerHTML = '<p>还没有评论，欢迎分享你的看法。</p>';
      return;
    }
    const byId = new Map(comments.map(comment => [comment.id, comment]));
    const children = new Map();
    for (const comment of comments) {
      const parent = byId.has(comment.parentId) ? comment.parentId : null;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(comment);
    }
    // Flatten each thread to one indent so deep conversations fit narrow screens.
    const stack = [...(children.get(null) || [])].reverse();
    while (stack.length) {
      const comment = stack.pop();
      list.append(item(comment, byId.get(comment.parentId)));
      for (const child of children.get(comment.id) || []) stack.push(child);
    }
  }

  async function load() {
    list.innerHTML = '<p role="status">正在加载评论…</p>';
    try {
      comments = await fetchComments(postId);
      if (!container.isConnected) return;
      renderList();
      let initial = '';
      if (login) {
        try {
          const draft = JSON.parse(sessionStorage.getItem('comment-return'));
          if (draft?.path === location.hash) {
            initial = draft.body || '';
            sessionStorage.removeItem('comment-return');
          }
        } catch { /* Storage may be disabled. */ }
      }
      composer.append(editor({
        login, initial, label: '发表评论',
        async submit(text) {
          const saved = await postComment(postId, text);
          if (!comments.length) list.replaceChildren();
          comments.push(saved);
          list.append(item(saved));
          updateCount();
          showToast('评论已发表');
        },
      }));
      if (initial) composer.querySelector('textarea').focus();
    } catch {
      list.innerHTML = '<p>评论暂时无法加载。 <button type="button">重试</button></p>';
      list.querySelector('button').onclick = load;
    }
  }
  await load();
}
