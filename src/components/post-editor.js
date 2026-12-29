import { showToast } from './toast.js';
import { renderMarkdown } from '../utils/markdown.js';
import { get, set, remove } from '../utils/storage.js';
import { imageMarkdown, imageTypes, uploadOptimized } from '../utils/media.js';
import { pickMedia } from './media-library.js';
import { extractExcerpt, stripExcerpt, injectExcerpt } from '../utils/excerpt.js';

const AUTOSAVE_KEY = 'post_editor_draft';

const TOOLBAR_ITEMS = [
  { label: '媒体库', title: '从媒体库插入图片', action: 'media' },
  { label: '&#x21A9;', title: 'Undo (Ctrl+Z)', action: 'undo' },
  { label: '&#x21AA;', title: 'Redo (Ctrl+Y)', action: 'redo' },
  { label: 'B', title: 'Bold (Ctrl+B)', action: 'bold' },
  { label: 'I', title: 'Italic (Ctrl+I)', action: 'italic', style: 'font-style:italic' },
  { label: 'H', title: 'Heading', action: 'heading' },
  { label: '&mdash;', title: 'Divider', action: 'hr' },
  { label: '&ldquo;', title: 'Quote', action: 'quote' },
  { label: '&bull;', title: 'Unordered List', action: 'ul' },
  { label: '1.', title: 'Ordered List', action: 'ol' },
  { label: '&lt;/&gt;', title: 'Code', action: 'code' },
  { label: '[ ]', title: 'Link', action: 'link' },
  { label: '[ ! ]', title: 'Image', action: 'image' },
  { label: '↑', title: '上传并插入图片', action: 'upload-image' },
];

export function createPostEditor({ post, login, onSave, onCancel }) {
  const el = document.createElement('div');
  el.className = 'editor-full';

  const published = post?.status === 'published';
  const closed = post?.status === 'closed';
  const backupKey = `${AUTOSAVE_KEY}:${login}:${post?.id ?? 'new'}`;
  const legacy = !post && get(AUTOSAVE_KEY);
  const backup = get(backupKey) || legacy;
  const draft = backup && confirm('发现未提交的本机备份，是否恢复？取消将使用当前版本。') ? backup : null;
  const labels = (post?.labels || []).filter(l => !['post', 'site-config', 'draft'].includes(l)).join(', ');
  const initTitle = draft?.title ?? post?.title ?? '';
  const initBody = draft?.body ?? stripExcerpt(post?.body || '');
  const initLabels = draft?.labels ?? labels;
  const initExcerpt = draft?.excerpt ?? (extractExcerpt(post?.body || '') || post?.excerpt || '');
  let saving = false;
  let uploads = 0;
  let dirty = Boolean(draft);

  el.innerHTML = `
    <div class="editor-full__header">
      <div class="editor-full__header-left">
        <button class="btn btn--sm" id="editor-back">&larr; 返回</button>
        <span class="editor-full__status" id="editor-status" role="status">${draft ? '已恢复本机备份' : published ? '已发布' : closed ? '已关闭' : post ? '云端草稿' : '新文章'}</span>
      </div>
      <div class="editor-full__header-right">
        <button class="btn btn--sm" id="editor-discard">放弃修改</button>
        <button class="btn btn--sm" id="editor-draft">${published || closed ? '转为草稿' : '保存草稿'}</button>
        <button class="btn btn--primary btn--sm" id="editor-publish">${published ? '更新文章' : closed ? '保存修改' : '发布文章'}</button>
      </div>
    </div>

    <div class="editor-full__title-row">
      <input type="text" class="editor-full__title-input" id="editor-title"
        value="${escapeAttr(initTitle)}" aria-label="文章标题" placeholder="文章标题" />
    </div>

    <div class="editor-full__labels-row">
      <input type="text" class="input editor-full__labels-input" id="editor-labels"
        value="${escapeAttr(initLabels)}" aria-label="文章标签" placeholder="标签，用逗号分隔" />
    </div>

    <div class="editor-full__excerpt-row">
      <input type="text" class="input editor-full__excerpt-input" id="editor-excerpt"
        value="${escapeAttr(initExcerpt)}" aria-label="文章摘要" placeholder="摘要（选填，显示在文章列表）" />
    </div>

    <div class="editor-full__toolbar">
      ${TOOLBAR_ITEMS.map(item =>
        `<button class="editor-full__toolbar-btn" data-action="${item.action}" title="${item.title}"${item.style ? ` style="${item.style}"` : ''}>${item.label}</button>`
      ).join('')}
    </div>

    <div class="editor-modes" role="group" aria-label="编辑器视图">
      <button data-mode="edit">撰写</button>
      <button data-mode="split">分屏</button>
      <button data-mode="preview">预览</button>
      <span>Markdown · 实时预览</span>
    </div>
    <div class="editor-full__body">
    <input type="file" id="editor-image-input" accept="${imageTypes.join(',')}" style="display:none" />

      <div class="editor-full__pane editor-full__pane--edit">
        <textarea class="editor-full__textarea" id="editor-body" aria-label="Markdown 正文" placeholder="用 Markdown 开始写作…">${escapeText(initBody)}</textarea>
      </div>
      <div class="editor-full__pane editor-full__pane--preview">
        <div class="editor-full__preview">
          <h1 class="post-detail__title"></h1>
          <div class="post-detail__tags"></div>
          <div class="post-detail__body" id="editor-preview"></div>
        </div>
      </div>
    </div>
  `;

  const titleInput = el.querySelector('#editor-title');
  const bodyInput = el.querySelector('#editor-body');
  const labelsInput = el.querySelector('#editor-labels');
  const excerptInput = el.querySelector('#editor-excerpt');
  const previewEl = el.querySelector('#editor-preview');
  const statusEl = el.querySelector('#editor-status');
  // Image upload
  const imageInput = el.querySelector('#editor-image-input');
  const saveDraft = el.querySelector('#editor-draft');
  const publish = el.querySelector('#editor-publish');
  const modeButtons = el.querySelectorAll('[data-mode]');
  function setMode(mode) {
    el.dataset.view = mode;
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  for (const button of modeButtons) button.onclick = () => setMode(button.dataset.mode);
  setMode(matchMedia('(max-width: 600px)').matches ? 'edit' : 'split');

  el.insertImage = (item, range) => {
    snapshot();
    const start = range?.start ?? bodyInput.selectionStart;
    const end = range?.end ?? bodyInput.selectionEnd;
    bodyInput.setRangeText(imageMarkdown(item), start, end, 'end');
    bodyInput.focus();
    updatePreview();
    scheduleAutosave();
  };

  async function handleImageUpload(file) {
    if (!file || !file.type.startsWith('image/') || saving) return;
    const range = { start: bodyInput.selectionStart, end: bodyInput.selectionEnd };
    const before = bodyInput.value;
    uploads++;
    el.querySelector('[data-action=media]').disabled = true;
    saveDraft.disabled = publish.disabled = true;
    showToast('正在上传图片…', 'info');
    try {
      const item = await uploadOptimized(file);
      if (!el.isConnected) return;
      // Never overwrite text typed or selected while compression was in flight.
      const caret = bodyInput.selectionEnd;
      el.insertImage(item, before === bodyInput.value ? range : { start: caret, end: caret });
      showToast('图片已上传');
    } catch (err) {
      showToast('上传失败：' + err.message, 'error');
    } finally {
      uploads--;
      el.querySelector('[data-action=media]').disabled = uploads > 0;
      saveDraft.disabled = publish.disabled = uploads > 0;
    }
  }

  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0];
    if (file) handleImageUpload(file);
    imageInput.value = '';
  });

  bodyInput.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        handleImageUpload(item.getAsFile());
        return;
      }
    }
  });

  bodyInput.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  bodyInput.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageUpload(file);
  });

  function readTags() {
    return [...new Set(labelsInput.value.split(/[,，]/).map(s => s.trim())
      .filter(s => s && !['draft', 'post', 'site-config'].includes(s)))];
  }

  const previewTitle = el.querySelector('.post-detail__title');
  const previewTags = el.querySelector('.post-detail__tags');
  function updatePreview() {
    const title = titleInput.value.trim();
    previewTitle.textContent = title || '未命名文章';
    previewTags.replaceChildren(...readTags().map(tag => {
      const span = document.createElement('span');
      span.className = 'tag';
      span.textContent = tag;
      return span;
    }));
    previewEl.innerHTML = renderMarkdown(bodyInput.value);
    const first = previewEl.querySelector('h1,h2,h3,h4,h5,h6');
    if (first?.tagName === 'H1' && first.textContent.trim() === title) first.remove();
  }
  updatePreview();

  let timer;
  function backupLocal() {
    clearTimeout(timer);
    const draft = {
      title: titleInput.value, body: bodyInput.value, labels: labelsInput.value,
      excerpt: excerptInput.value, updatedAt: Date.now(),
    };
    set(backupKey, draft);
    const saved = get(backupKey)?.updatedAt === draft.updatedAt;
    statusEl.textContent = saved ? '已备份至本机' : '本机备份失败';
    return saved;
  }
  function scheduleAutosave() {
    dirty = true;
    clearTimeout(timer);
    statusEl.textContent = '正在备份…';
    timer = setTimeout(backupLocal, 350);
  }
  const flush = () => { if (dirty && !saving) backupLocal(); };
  window.addEventListener('pagehide', flush);
  el.dispose = () => {
    window.removeEventListener('pagehide', flush);
    clearTimeout(timer);
    el.remove();
  };
  el.leave = () => { flush(); el.dispose(); };

  for (const input of [titleInput, labelsInput, bodyInput, excerptInput]) {
    input.addEventListener('input', () => {
      if (input !== excerptInput) updatePreview();
      scheduleAutosave();
    });
  }

  // Undo/Redo stacks
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 100;

  function snapshot() {
    undoStack.push({
      value: bodyInput.value,
      start: bodyInput.selectionStart,
      end: bodyInput.selectionEnd,
    });
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push({
      value: bodyInput.value,
      start: bodyInput.selectionStart,
      end: bodyInput.selectionEnd,
    });
    const s = undoStack.pop();
    bodyInput.value = s.value;
    bodyInput.selectionStart = s.start;
    bodyInput.selectionEnd = s.end;
    updatePreview();
    scheduleAutosave();
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push({
      value: bodyInput.value,
      start: bodyInput.selectionStart,
      end: bodyInput.selectionEnd,
    });
    const s = redoStack.pop();
    bodyInput.value = s.value;
    bodyInput.selectionStart = s.start;
    bodyInput.selectionEnd = s.end;
    updatePreview();
    scheduleAutosave();
  }

  function applyWithHistory(textarea, action) {
    if (action === 'undo') { undo(); return; }
    if (action === 'redo') { redo(); return; }
    snapshot();
    applyAction(textarea, action);
    updatePreview();
    scheduleAutosave();
  }

  // Toolbar actions
  el.querySelector('.editor-full__toolbar').addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'media') {
      const range = { start: bodyInput.selectionStart, end: bodyInput.selectionEnd };
      pickMedia(el, item => el.insertImage(item, range));
      return;
    }
    if (btn.dataset.action === 'upload-image') {
      imageInput.click();
      return;
    }
    applyWithHistory(bodyInput, btn.dataset.action);
  });

  // Keyboard shortcuts
  bodyInput.addEventListener('keydown', e => {
    // Undo: only intercept when custom stack has entries
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey && undoStack.length) {
      e.preventDefault();
      undo();
      return;
    }
    // Redo
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey)) && redoStack.length) {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
      e.preventDefault();
      applyWithHistory(bodyInput, 'bold');
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
      e.preventDefault();
      applyWithHistory(bodyInput, 'italic');
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      snapshot();
      insertText(bodyInput, '  ');
      updatePreview();
      scheduleAutosave();
    }
  });

  function clearBackup() {
    clearTimeout(timer);
    try {
      remove(backupKey);
      if (draft && draft === legacy) remove(AUTOSAVE_KEY);
    } catch {
      showToast('当前浏览器无法清除本机备份', 'error');
    }
  }

  el.querySelector('#editor-back').onclick = () => {
    if (dirty && !backupLocal() && !confirm('本机备份失败。确定放弃修改并返回吗？')) return;
    onCancel();
  };
  el.querySelector('#editor-discard').onclick = () => {
    if ((dirty || backup) && !confirm('放弃本次修改并清除本机备份？云端内容会保留。')) return;
    clearBackup();
    onCancel();
  };

  async function submit(isDraft) {
    if (saving || uploads) return;
    const title = titleInput.value.trim();
    if (!title) {
      showToast('请填写文章标题', 'error');
      titleInput.focus();
      return;
    }
    if (!isDraft && labelsInput.value.split(/[,，]/).some(tag => tag.trim().toLowerCase() === 'draft')) {
      showToast('请使用「保存草稿」或移除 draft 标签后再发布', 'error');
      labelsInput.focus();
      return;
    }
    if (isDraft && published && !confirm('转为草稿后，读者将无法访问这篇文章。确定撤回吗？')) return;
    const excerpt = excerptInput.value.trim();
    const data = {
      title, body: injectExcerpt(bodyInput.value, excerpt), labels: readTags(), isDraft,
      state: !isDraft && closed ? 'closed' : 'open',
    };
    saving = true;
    backupLocal();
    const controls = el.querySelectorAll('input,textarea,button');
    for (const control of controls) control.disabled = true;
    statusEl.textContent = '正在保存…';
    try {
      await onSave(data);
      clearBackup();
      showToast(isDraft ? '草稿已保存到云端' : closed ? '修改已保存，文章仍为关闭状态' : '文章已发布');
      onCancel();
    } catch (err) {
      statusEl.textContent = '保存失败，请重试';
      showToast('保存失败：' + err.message, 'error');
    } finally {
      saving = false;
      for (const control of controls) control.disabled = false;
    }
  }
  saveDraft.onclick = () => submit(true);
  publish.onclick = () => submit(false);
  el.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (saving || e.repeat) return;
      if (!post || post.isDraft) saveDraft.click();
      else backupLocal();
    }
  });

  return el;
}

function applyAction(textarea, action) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.substring(start, end);

  const actions = {
    bold:       { before: '**',  after: '**',  placeholder: 'bold text' },
    italic:     { before: '*',   after: '*',   placeholder: 'italic text' },
    heading:    { before: '\n## ', after: '',  placeholder: 'heading' },
    hr:         { before: '\n\n---\n\n', after: '', placeholder: '' },
    quote:      { before: '\n> ', after: '',   placeholder: 'quote' },
    ul:         { before: '\n- ', after: '',   placeholder: 'list item' },
    ol:         { before: '\n1. ', after: '',  placeholder: 'list item' },
    code:       { before: selected.includes('\n') ? '```\n' : '`',
                  after: selected.includes('\n') ? '\n```' : '`',
                  placeholder: 'code' },
    link:       { before: '[', after: '](url)', placeholder: 'link text' },
    image:      { before: '![', after: '](url)', placeholder: 'alt text' },
  };

  const a = actions[action];
  if (!a) return;

  const text = selected || a.placeholder;
  const insert = `${a.before}${text}${a.after}`;
  textarea.setRangeText(insert, start, end, 'end');
  textarea.focus();

  // Select the placeholder text if nothing was selected
  if (!selected && a.placeholder) {
    textarea.selectionStart = start + a.before.length;
    textarea.selectionEnd = start + a.before.length + a.placeholder.length;
  }
}

function insertText(textarea, text) {
  const start = textarea.selectionStart;
  textarea.setRangeText(text, start, start, 'end');
}

function escapeAttr(str) {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeText(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
