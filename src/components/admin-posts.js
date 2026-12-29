import { fetchAllPosts, createPost, updatePost } from '../api/content.js';
import { calendar } from '../utils/calendar.js';
import { publicTags } from '../utils/post-tags.js';
import { createPagination } from './pagination.js';
import { createPostEditor } from './post-editor.js';
import { showToast } from './toast.js';
import { POSTS_PER_PAGE } from '../api/config.js';

const statuses = { all: '全部', published: '已发布', draft: '草稿', closed: '已关闭' };
const normalize = text => text.normalize('NFKC').toLowerCase();

function indexPost(post) {
  const tags = publicTags(post.labels);
  const isDraft = post.isDraft ?? post.labels.includes('draft');
  return {
    ...post, tags, isDraft,
    status: isDraft ? 'draft' : post.state === 'closed' ? 'closed' : 'published',
    text: normalize([post.title, post.excerpt, ...tags, post.body].join(' ')),
  };
}

export function initAdminPosts(panel, login) {
  panel.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">文章 <span class="moderation-count"></span></h2>
      <button class="btn btn--primary" id="new-post-btn">＋ 新建文章</button>
    </div>
    <div class="admin-post-filters">
      <div class="admin-post-status" role="group" aria-label="文章状态"></div>
      <div class="admin-post-search" role="search">
        <input type="search" class="input" placeholder="搜索标题、摘要、正文或标签" aria-label="搜索文章">
        <select class="input" aria-label="按标签筛选"></select>
      </div>
    </div>
    <div class="admin-post-summary">
      <span role="status"></span>
      <button class="admin-post-clear" hidden>清除筛选</button>
      <button class="admin-post-refresh">刷新</button>
    </div>
    <div id="admin-post-list"></div>
    <div class="admin-post-pages"></div>
  `;
  const count = panel.querySelector('.moderation-count');
  const status = panel.querySelector('[role=status]');
  const states = panel.querySelector('.admin-post-status');
  const input = panel.querySelector('input');
  const tags = panel.querySelector('select');
  const clear = panel.querySelector('.admin-post-clear');
  const reload = panel.querySelector('.admin-post-refresh');
  const list = panel.querySelector('#admin-post-list');
  const pages = panel.querySelector('.admin-post-pages');
  let posts = [];
  let selected = 'all';
  let page = 1;
  let editor;
  let busy = false;

  function render(target = 1) {
    page = target;
    const words = normalize(input.value.trim()).split(/\s+/);
    const matches = posts.filter(post => (!tags.value || post.tags.includes(tags.value)) &&
      words.every(word => post.text.includes(word)));
    for (const button of states.children) {
      const key = button.dataset.status;
      const n = key === 'all' ? matches.length : matches.filter(post => post.status === key).length;
      button.textContent = `${statuses[key]} ${n}`;
      button.setAttribute('aria-pressed', String(selected === key));
    }
    const results = matches.filter(post => selected === 'all' || post.status === selected);
    const totalPages = Math.ceil(results.length / POSTS_PER_PAGE);
    page = Math.max(1, Math.min(page, totalPages));
    const offset = (page - 1) * POSTS_PER_PAGE;
    count.textContent = posts.length;
    clear.hidden = !input.value && !tags.value && selected === 'all';
    status.textContent = results.length ? `${results.length} 篇 · 按最近更新排序`
      : posts.length ? '没有匹配的文章' : '还没有文章';
    list.replaceChildren(...results.slice(offset, offset + POSTS_PER_PAGE).map(row));
    pages.replaceChildren();
    if (totalPages > 1) pages.append(createPagination({
      page, totalPages, onChange(next) {
        render(next);
        panel.scrollIntoView({ behavior: 'instant' });
      },
    }));
  }

  function setPosts(items) {
    posts = items.sort((a, b) => Date.parse(b.updatedAt || b.date) - Date.parse(a.updatedAt || a.date) || b.id - a.id);
    const previous = tags.value;
    const names = [...new Set(posts.flatMap(post => post.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    tags.replaceChildren(new Option('全部标签', ''), ...names.map(name => new Option(name, name)));
    if (names.includes(previous)) tags.value = previous;
    render(page);
  }

  async function refresh() {
    if (busy) return;
    busy = reload.disabled = true;
    status.textContent = '正在加载文章…';
    try {
      const data = await fetchAllPosts();
      if (panel.isConnected) setPosts(data.map(indexPost));
    } catch {
      status.textContent = '加载失败，请检查登录状态后刷新。';
    } finally {
      busy = reload.disabled = false;
    }
  }

  function remember(saved) {
    const post = indexPost(saved);
    setPosts([post, ...posts.filter(item => item.id !== post.id)]);
  }

  function openEditor(post, image) {
    if (editor) return;
    if (busy) return showToast('正在加载文章，请稍后再试');
    editor = createPostEditor({
      post, login,
      async onSave(data) {
        const saved = post ? await updatePost(post.id, data) : await createPost(data);
        if (panel.isConnected) {
          if (!post) {
            selected = data.isDraft ? 'draft' : 'published';
            tags.value = input.value = '';
            page = 1;
          }
          remember(saved);
        }
      },
      onCancel() {
        editor?.dispose();
        editor = null;
      },
    });
    document.body.append(editor);
    if (image) editor.insertImage(image);
    else editor.querySelector('#editor-title').focus();
  }

  function row(post) {
    const entry = document.createElement('article');
    entry.className = 'admin-post-item';
    entry.dataset.number = post.id;
    entry.innerHTML = `
      <div class="admin-post-content">
        <div class="admin-post-meta"><span></span><time></time></div>
        <h3></h3>
        <div class="admin-post-tags"></div>
      </div>
      <div class="admin-post-item__actions">
        <button class="btn btn--sm" data-edit="${post.id}">编辑</button>
      </div>
    `;
    entry.querySelector('span').textContent = statuses[post.status];
    const time = entry.querySelector('time');
    time.dateTime = post.updatedAt || post.date;
    time.textContent = calendar.format(new Date(time.dateTime));
    const heading = entry.querySelector('h3');
    if (post.status === 'published') {
      const link = document.createElement('a');
      link.href = '#/posts/' + post.id;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = post.title;
      heading.append(link);
    } else heading.textContent = post.title;
    for (const tag of post.tags) {
      const button = document.createElement('button');
      button.textContent = tag;
      button.setAttribute('aria-pressed', String(tags.value === tag));
      button.onclick = () => {
        tags.value = tags.value === tag ? '' : tag;
        render();
        panel.scrollIntoView({ behavior: 'instant' });
      };
      entry.querySelector('.admin-post-tags').append(button);
    }
    const actions = entry.querySelector('.admin-post-item__actions');
    actions.querySelector('button').onclick = () => openEditor(post);
    function action(label, changes) {
      const button = document.createElement('button');
      button.className = 'btn btn--sm';
      button.textContent = label;
      button.onclick = async () => {
        if (busy || !confirm(`确定将《${post.title}》${label}吗？`)) return;
        busy = button.disabled = true;
        try {
          remember(await updatePost(post.id, changes));
          showToast('文章状态已更新');
        } catch {
          showToast('操作失败，请刷新后重试。', 'error');
        } finally {
          busy = button.disabled = false;
        }
      };
      actions.append(button);
    }
    if (post.status === 'published') {
      action('转为草稿', { isDraft: true });
      action('关闭', { state: 'closed' });
    } else {
      action(post.isDraft ? '公开发布' : '重新发布', { isDraft: false, state: 'open' });
      if (!post.isDraft) action('转为草稿', { isDraft: true, state: 'open' });
    }
    return entry;
  }

  for (const key of Object.keys(statuses)) {
    const button = document.createElement('button');
    button.textContent = statuses[key];
    button.dataset.status = key;
    button.onclick = () => { selected = key; render(); };
    states.append(button);
  }
  input.oninput = tags.onchange = () => render();
  clear.onclick = () => {
    selected = 'all';
    input.value = tags.value = '';
    render();
  };
  reload.onclick = refresh;
  panel.querySelector('#new-post-btn').onclick = () => openEditor(null);
  return { refresh, writeWithImage: image => openEditor(null, image), cleanup: () => editor?.leave() };
}
