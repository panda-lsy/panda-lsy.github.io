import { readSiteSettings, saveSiteConfig, validLink } from '../api/site-config.js';
import { showToast } from './toast.js';

const groups = { featured: '精选项目', more: '更多项目与文档', contribution: '开源贡献' };
const types = ['项目', '获奖', '参会', '开源'];

function button(label, click, disabled = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'btn btn--sm';
  el.textContent = label;
  el.onclick = click;
  el.disabled = disabled;
  return el;
}

function input(name, label, value, options = {}) {
  const node = document.createElement('label');
  node.textContent = label;
  const el = document.createElement(options.choices ? 'select' : options.long ? 'textarea' : 'input');
  el.name = name;
  el.className = 'input';
  if (options.long) el.rows = 3;
  if (options.choices) {
    for (const [id, text] of Object.entries(options.choices)) el.add(new Option(text, id));
  }
  el.placeholder = options.hint || '';
  el.required = !options.optional;
  el.value = value ?? '';
  el.oninput = () => el.setCustomValidity('');
  node.append(el);
  return node;
}

function validate(el, problem) {
  el.setCustomValidity(problem);
  el.reportValidity();
  return false;
}

export function initCatalog(panel, key) {
  const projects = key === 'projects';
  const noun = projects ? '项目' : '动态';
  const title = projects ? '项目管理' : '时间轴管理';
  panel.classList.add('catalog');
  panel.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">${title} <span class="moderation-count"></span></h2>
      <a href="#/${key}" target="_blank" rel="noopener">查看${projects ? '项目' : '时间轴'} ↗</a>
    </div>
    <fieldset disabled>
      <div class="settings-tools">
        <button type="button" class="btn btn--primary">＋ 新增${noun}</button>
        ${projects ? '' : '<button type="button" class="btn btn--sm" data-sort>按日期倒序</button>'}
      </div>
      <p class="settings-hint"></p>
      <div class="catalog-list"></div>
    </fieldset>
    <div class="catalog-status" role="status"></div>
    <dialog aria-labelledby="${key}-heading">
      <form>
        <fieldset>
          <h3 id="${key}-heading"></h3>
          <div class="settings-fields"></div>
          <div class="catalog-extra"></div>
          <div role="alert"></div>
          <div class="settings-controls">
            <button type="button" class="btn">取消</button>
            <button class="btn btn--primary">保存${noun}</button>
          </div>
        </fieldset>
      </form>
    </dialog>`;
  const tools = panel.querySelector('fieldset');
  const list = panel.querySelector('.catalog-list');
  const status = panel.querySelector('.catalog-status');
  const dialog = panel.querySelector('dialog');
  const form = dialog.querySelector('form');
  const fields = form.querySelector('.settings-fields');
  const extra = form.querySelector('.catalog-extra');
  const alert = form.querySelector('[role=alert]');
  const controls = form.querySelector('fieldset');
  let data;
  let busy = false;
  let editing;

  function render(snapshot) {
    data = snapshot;
    const items = data.config[key];
    const custom = Array.isArray(data.config[projects ? 'homeProjects' : 'homeActivity']);
    panel.querySelector('.moderation-count').textContent = items.length;
    panel.querySelector('.settings-hint').textContent = (projects
      ? '分组内排序，调整后立即保存。'
      : '调整后立即保存。文章按发布日期自动插入，请在文章管理中修改。')
      + (custom ? '首页已单独设置，恢复默认后可同步。' : projects ? '勾选首页推荐即可同步到首页。' : '前五条同步到首页。');
    list.replaceChildren();
    if (!items.length) list.textContent = '暂无' + noun + '，可从上方新增。';
    const sections = projects ? Object.entries(groups) : [['', '']];
    for (const [group, heading] of sections) {
      const rows = projects ? items.filter(p => p.group === group) : items;
      if (heading && rows.length) {
        const h = document.createElement('h3');
        h.textContent = heading + ' · ' + rows.length;
        list.append(h);
      }
      rows.forEach((item, index) => {
        const row = document.createElement('article');
        row.dataset.id = item.id;
        const meta = document.createElement('span');
        meta.textContent = projects
          ? [String(index + 1).padStart(2, '0'), item.stack || item.repo, item.home && '首页推荐'].filter(Boolean).join(' · ')
          : item.date + ' · ' + item.type;
        const name = document.createElement('h4');
        name.textContent = item.name || item.title;
        const actions = document.createElement('div');
        actions.className = 'settings-tools';
        const move = target => {
          const next = [...items];
          const from = items.indexOf(item);
          const to = items.indexOf(rows[target]);
          next.splice(from, 1);
          next.splice(to, 0, item);
          save(next, item.id);
        };
        actions.append(button('置顶', () => move(0), !index),
          button('上移', () => move(index - 1), !index),
          button('下移', () => move(index + 1), index === rows.length - 1),
          button('编辑', () => edit(item)),
          button('删除', () => {
            if (confirm('确定删除「' + name.textContent + '」？此操作将从云端移除这条记录。')) {
              save(items.filter(entry => entry !== item));
            }
          }));
        row.append(meta, name, actions);
        list.append(row);
      });
    }
  }

  function lock(value) {
    busy = tools.disabled = controls.disabled = value;
  }

  function failure(message) {
    const target = dialog.open ? alert : status;
    target.textContent = message + ' ';
    target.append(button('重新加载', () => {
      if (dialog.open && !confirm('重新加载将放弃当前编辑，继续吗？')) return;
      dialog.close();
      open();
    }));
    if (!dialog.open) showToast(message);
  }

  async function open() {
    if (busy) return;
    lock(true);
    status.textContent = '正在读取…';
    try {
      const snapshot = await readSiteSettings();
      if (!Array.isArray(snapshot.config[key])) throw new Error('尚未初始化云端列表');
      render(snapshot);
      status.textContent = '';
    } catch (error) {
      failure('读取失败，' + error.message);
    } finally {
      lock(false);
      if (!data) tools.disabled = true;
    }
  }

  async function save(items, focusId) {
    if (busy) return;
    lock(true);
    const target = dialog.open ? alert : status;
    target.textContent = '正在保存…';
    try {
      const result = await saveSiteConfig({ [key]: items }, data.revision);
      dialog.close();
      render(result);
      status.textContent = '';
      showToast('已保存到云端');
      if (focusId && !panel.hidden) {
        list.querySelector('[data-id="' + focusId + '"]')?.scrollIntoView({ block: 'nearest' });
      }
    } catch (error) {
      failure('保存失败，' + error.message);
    } finally {
      lock(false);
    }
  }

  function addLink([label, url] = []) {
    const row = document.createElement('div');
    row.className = 'catalog-link';
    row.append(input('label', '链接名称', label), input('url', '链接地址', url, { hint: 'https://… 或 #/posts/1' }),
      button('移除', () => row.remove()));
    extra.querySelector('.catalog-links').append(row);
    return row;
  }

  function edit(item) {
    editing = item;
    alert.textContent = '';
    form.querySelector('h3').textContent = (item ? '编辑' : '新增') + noun;
    fields.replaceChildren();
    extra.replaceChildren();
    const entry = item || {};
    const optional = { optional: true };
    if (projects) {
      fields.append(input('name', '项目名称', entry.name),
        input('group', '分组', entry.group || 'featured', { choices: groups }),
        input('desc', '项目介绍', entry.desc, { long: true }),
        input('repo', 'GitHub 仓库名（可选）', entry.repo, { ...optional, hint: 'panda-lsy 名下的仓库名' }),
        input('stars', '备用 Stars', entry.stars ?? 0, optional),
        input('stack', '技术栈（可选）', entry.stack, optional),
        input('summary', '首页简介（留空沿用项目介绍）', entry.summary, { ...optional, long: true }));
      extra.innerHTML = `<label><input type="checkbox" name="home"> 首页推荐</label>
        <p class="settings-hint">第一条链接用于首页和开源贡献。未填仓库名或选择开源贡献时，至少添加一条链接。</p>
        <div class="catalog-links"></div>`;
      form.elements.home.checked = !!entry.home;
      entry.links?.forEach(addLink);
      extra.append(button('＋ 添加链接', () => addLink().querySelector('input').focus()));
    } else {
      fields.append(input('title', '动态标题', entry.title),
        input('date', '日期', entry.date, { hint: 'YYYY-MM-DD 或 YYYY' }),
        input('type', '类别', entry.type || types[0], { choices: Object.fromEntries(types.map(t => [t, t])) }),
        input('excerpt', '说明（可选）', entry.excerpt, { ...optional, long: true }),
        input('url', '详情链接', entry.url, { hint: 'https://… 或 #/posts/1' }));
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    fields.querySelector('input').focus();
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (busy) return;
    const item = { id: editing?.id || crypto.randomUUID() };
    for (const el of fields.querySelectorAll('[name]')) {
      const value = el.value.trim();
      if (el.required && !value) return validate(el, '请填写此项');
      item[el.name] = value;
    }
    const els = form.elements;
    if (projects) {
      if (item.repo && !/^(?!\.{1,2}$)[a-z0-9._-]+$/i.test(item.repo)) return validate(els.repo, '只填写仓库名');
      if (!/^\d*$/.test(item.stars) || !Number.isSafeInteger(Number(item.stars))) return validate(els.stars, '请填写非负整数');
      item.stars = Number(item.stars);
      item.home = els.home.checked;
      item.links = [];
      if ((!item.repo || item.group === 'contribution') && !extra.querySelector('.catalog-link')) addLink();
      for (const row of extra.querySelectorAll('.catalog-link')) {
        const [label, url] = row.querySelectorAll('input');
        if (!label.value.trim()) return validate(label, '请填写链接名称');
        if (!validLink(url.value.trim())) return validate(url, '请填写有效链接');
        item.links.push([label.value.trim(), url.value.trim()]);
      }
    } else {
      if (!/^\d{4}$/.test(item.date) && (!Number.isFinite(Date.parse(item.date))
          || new Date(item.date).toISOString().slice(0, 10) !== item.date)) {
        return validate(els.date, '请填写有效日期，例如 2026-09-24');
      }
      if (!validLink(item.url)) return validate(els.url, '请填写有效链接');
    }
    const items = [...data.config[key]];
    if (editing) items[items.indexOf(editing)] = item;
    else items.unshift(item);
    save(items, item.id);
  };
  form.querySelector('[type=button]').onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  tools.querySelector('.btn--primary').onclick = () => edit();
  if (!projects) tools.querySelector('[data-sort]').onclick = () => {
    if (confirm('按日期从新到旧重新排序并保存？同日记录保留当前顺序。')) {
      save([...data.config.timeline].sort((a, b) => b.date.localeCompare(a.date)));
    }
  };
  return { open };
}
