import { fetchMedia, deleteMedia } from '../api/content.js';
import { imageTypes, uploadOptimized, fileSize, imageMarkdown } from '../utils/media.js';

function usedInBackup(key) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (/^post_editor_draft(:|$)/.test(name) && localStorage.getItem(name)?.includes(key)) return true;
    }
    return false;
  } catch {
    return null;
  }
}

function button(text, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'btn btn--sm';
  node.textContent = text;
  node.onclick = action;
  return node;
}

function image(item) {
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = item.name;
  img.src = item.url;
  img.decoding = 'async';
  return img;
}

export function initMediaLibrary(root, onInsert, picker = false) {
  root.classList.add('media-library');
  root.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">媒体库 <span class="moderation-count"></span></h2>
      <div class="media-actions">
        <button class="btn btn--sm" type="button" data-reload>刷新</button>
        ${picker ? '<button class="btn btn--sm" type="button" data-close>关闭</button>' : ''}
      </div>
    </div>
    <div class="media-drop">
      <div>
        <strong>拖放图片到这里，或点击上传</strong>
        <p>静态图片自动压缩 · 原图最多 32 MB，上传最多 10 MB / 张</p>
        <p>JPG、PNG、WebP、GIF、AVIF · 上传后可通过链接公开访问</p>
      </div>
      <input type="file" multiple hidden accept="${imageTypes.join(',')}">
      <button class="btn btn--primary" type="button" data-upload>＋ 上传图片</button>
    </div>
    <div class="media-bar">
      <input class="input" type="search" aria-label="搜索文件名" placeholder="搜索已加载的图片…">
      <span>Cloudflare R2</span>
    </div>
    <p role="status" class="media-status"></p>
    <div class="media-grid"></div>
    <button class="btn media-more" type="button" hidden>加载更多</button>
    <dialog class="media-preview" aria-label="图片预览">
      <div class="media-actions"><strong></strong><button class="btn btn--sm" type="button">关闭</button></div>
      <div class="media-full"></div>
      <div class="media-actions"></div>
      <p role="status"></p>
    </dialog>`;
  const find = selector => root.querySelector(selector);
  const input = find('[type=file]');
  const search = find('[type=search]');
  const grid = find('.media-grid');
  const status = find('.media-status');
  const more = find('.media-more');
  const reload = find('[data-reload]');
  const upload = find('[data-upload]');
  const drop = find('.media-drop');
  const preview = find('.media-preview');
  const previewStatus = preview.querySelector('[role=status]');
  let busy = false;
  let items = [];
  let cursor = null;

  function lock(value) {
    busy = value;
    for (const control of [reload, upload, more, ...root.querySelectorAll('[data-delete]')]) control.disabled = value;
  }

  function message(text, error = false) {
    const node = preview.open ? previewStatus : status;
    node.textContent = text;
    node.classList.toggle('media-error', error);
  }

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      message(label + '已复制');
    } catch {
      prompt('请手动复制' + label, value);
    }
  }

  async function remove(item) {
    if (busy) return;
    const used = usedInBackup(item.key);
    if (used) return message('本机文章备份仍在使用这张图片，请先移除引用。', true);
    const warning = used === null ? '无法检查本机备份。' : '';
    if (!confirm('从 R2 永久删除「' + item.name + '」？' + warning + '其他设备的本机备份和外部网站如有引用，图片将失效。')) return;
    lock(true);
    try {
      await deleteMedia(item);
      items = items.filter(entry => entry.key !== item.key);
      preview.close();
      render();
      message('已删除 ' + item.name);
    } catch (error) {
      message('删除失败，' + error.message, true);
    } finally {
      lock(false);
    }
  }

  function actions(item) {
    const insert = button(picker ? '插入正文' : '写新文章', () => {
      preview.close();
      onInsert(item);
    });
    const buttons = [button('复制链接', () => copy(item.url, '链接')), insert];
    if (!picker) {
      const del = button('删除', () => remove(item));
      del.dataset.delete = '';
      del.disabled = busy;
      buttons.push(del);
    }
    return buttons;
  }

  preview.querySelector('button').onclick = () => preview.close();
  preview.onclose = () => preview.querySelector('.media-full').replaceChildren();
  function view(item) {
    const full = image(item);
    full.loading = 'eager';
    previewStatus.textContent = '';
    full.onload = () => {
      if (preview.open && full.isConnected) message(full.naturalWidth + ' × ' + full.naturalHeight + ' · ' + fileSize(item.size));
    };
    full.onerror = () => { if (preview.open && full.isConnected) message('图片暂时无法加载', true); };
    preview.querySelector('strong').textContent = item.name;
    preview.querySelector('.media-full').replaceChildren(full);
    preview.querySelector('.media-actions:last-of-type').replaceChildren(
      button('复制 Markdown', () => copy(imageMarkdown(item), 'Markdown')), ...actions(item));
    preview.showModal();
  }

  function render() {
    const term = search.value.trim().toLowerCase();
    const filtered = items.filter(i => i.name.toLowerCase().includes(term));
    find('.moderation-count').textContent = (term ? filtered.length + ' / ' : '') + items.length + (cursor ? '+' : '');
    more.hidden = !cursor;
    grid.replaceChildren();
    if (!filtered.length) grid.textContent = term ? '已加载的图片中没有匹配项。' : '暂无图片。';
    for (const item of filtered) {
      const card = document.createElement('article');
      const thumb = button('', () => view(item));
      thumb.className = 'media-thumb';
      thumb.setAttribute('aria-label', '预览 ' + item.name);
      thumb.append(image(item));
      const title = document.createElement('h3');
      title.textContent = title.title = item.name;
      const info = document.createElement('p');
      info.textContent = fileSize(item.size) + ' · ' + new Date(item.uploaded).toLocaleDateString('zh-CN');
      const row = document.createElement('div');
      row.className = 'media-actions';
      row.append(...actions(item));
      card.append(thumb, title, info, row);
      grid.append(card);
    }
  }

  async function load(append = false) {
    if (busy) return;
    lock(true);
    message('正在读取 R2…');
    try {
      const page = await fetchMedia(append ? cursor : '');
      const merged = new Map((append ? items : []).map(item => [item.key, item]));
      for (const item of page.items) merged.set(item.key, item);
      items = [...merged.values()].sort((a, b) => Date.parse(b.uploaded) - Date.parse(a.uploaded));
      cursor = page.cursor;
      render();
      message('');
    } catch (error) {
      message('读取失败，请刷新重试。' + error.message, true);
    } finally {
      lock(false);
    }
  }

  async function uploadFiles(files) {
    if (busy || !files.length) return;
    lock(true);
    search.value = '';
    let saved = 0;
    let count = 0;
    const failures = [];
    try {
      for (const file of files) {
        if (!root.isConnected) break;
        message('正在处理 ' + (count + failures.length + 1) + ' / ' + files.length + ' · ' + file.name);
        try {
          const item = await uploadOptimized(file);
          saved += file.size - item.size;
          items.unshift(item);
          count++;
        } catch (error) {
          failures.push(file.name + ' · ' + error.message);
        }
      }
      render();
      const result = '已上传 ' + count + ' 张' + (saved ? '，节省 ' + fileSize(saved) : '');
      message([result, ...failures].join('\n'), !!failures.length);
    } finally {
      lock(false);
    }
  }

  upload.onclick = () => input.click();
  input.onchange = () => { uploadFiles([...input.files]); input.value = ''; };
  drop.ondragover = event => { event.preventDefault(); drop.classList.add('dragging'); };
  drop.ondragleave = () => drop.classList.remove('dragging');
  drop.ondrop = event => {
    event.preventDefault();
    drop.classList.remove('dragging');
    uploadFiles([...event.dataTransfer.files]);
  };
  search.oninput = render;
  reload.onclick = () => load();
  more.onclick = () => load(true);
  return { open: () => load() };
}

export function pickMedia(editor, insert) {
  const dialog = document.createElement('dialog');
  dialog.className = 'media-picker';
  dialog.setAttribute('aria-label', '从媒体库插入图片');
  editor.append(dialog);
  const library = initMediaLibrary(dialog, item => {
    dialog.close();
    insert(item);
  }, true);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclose = event => { if (event.target === dialog) dialog.remove(); };
  dialog.onkeydown = event => event.stopPropagation();
  dialog.showModal();
  library.open();
}
