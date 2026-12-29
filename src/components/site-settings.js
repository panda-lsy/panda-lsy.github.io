import { getSiteConfig, readSiteSettings, saveSiteConfig, validLink,
  projectSummary, activitySummary } from '../api/site-config.js';
import { refreshMusicPlayer } from './music-player.js';
import { showToast } from './toast.js';

const groups = [
  {
    key: 'intro', title: '个人介绍', hint: '显示在首页插画旁，简介支持换行。',
    fields: [['heroHandle', '账号标识'], ['heroTitle', '首页标题'], ['heroTagline', '个人简介', 'textarea']],
  },
  {
    key: 'homeProjects', title: '精选项目', hint: '默认跟随项目管理中的首页推荐。自定义后独立展示，恢复默认可重新同步。',
    options: config => config.projects.map(projectSummary),
    fields: [['name', '项目名称'], ['stack', '技术栈'], ['summary', '项目简介', 'textarea'], ['url', '项目链接']],
  },
  {
    key: 'homeActivity', title: '近期动态', hint: '默认显示时间轴前五条。自定义后按下方顺序展示。',
    options: config => config.timeline.map(activitySummary),
    fields: [['date', '日期'], ['type', '类别'], ['title', '动态标题'], ['url', '动态链接']],
  },
  {
    key: 'socialLinks', title: '社交链接', hint: '支持网页、站内路径和 mailto: 邮箱。显示位置可逐条设置。',
    fields: [['name', '链接名称'], ['placement', '显示位置', 'select'], ['url', '链接地址']],
  },
  {
    key: 'general', title: '全站与其他', hint: '站点名称与页脚显示在全站，关于页面支持 Markdown。',
    fields: [['siteName', '站点名称'], ['footerText', '页脚文字'], ['recentTitle', '最新文章栏目标题'],
      ['recentLink', '全部文章链接文字'], ['musicPlaylistId', '网易云音乐歌单 ID'], ['aboutContent', '关于页面正文', 'textarea']],
  },
];

function makeButton(text, click) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn--sm';
  button.textContent = text;
  button.onclick = click;
  return button;
}

function field([key, label, kind = 'input'], value, onChange) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const control = document.createElement(kind);
  control.className = 'input';
  control.name = key;
  if (kind === 'select') {
    for (const [code, name] of [['both', '首页和页脚'], ['home', '仅首页'], ['footer', '仅页脚']]) {
      control.add(new Option(name, code));
    }
  }
  if (kind === 'textarea') control.rows = key === 'aboutContent' ? 12 : 4;
  if (key === 'date') control.placeholder = 'YYYY-MM-DD 或 YYYY';
  if (key === 'url') control.placeholder = 'https://… 或 #/posts/1';
  control.value = value ?? '';
  control.oninput = () => {
    control.setCustomValidity('');
    onChange(control.value);
  };
  wrapper.append(control);
  return wrapper;
}

function validate(key, value, group) {
  if (['name', 'title', 'heroTitle', 'siteName', 'recentTitle', 'recentLink'].includes(key) && !value.trim()) {
    return '请填写此项';
  }
  if (key === 'url' && !validLink(value.trim(), group === 'socialLinks')) return '请填写有效的网页、站内路径或邮箱链接';
  if (key === 'date') {
    const date = value.trim();
    if (/^\d{4}$/.test(date)) return '';
    const parsed = new Date(date);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      return '请填写有效日期，例如 2026-09-24';
    }
  }
  return '';
}

export function initSiteSettings(panel) {
  panel.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">站点设置</h2>
      <a href="#/" target="_blank" rel="noopener">查看首页 ↗</a>
    </div>
    <div class="settings-loading" role="status"></div>
    <form class="site-settings" hidden>
      <fieldset>
        <div class="settings-layout">
          <div class="settings-nav" role="group" aria-label="设置分类"></div>
          <div class="settings-panels"></div>
        </div>
        <div class="settings-controls">
          <span role="status"></span>
          <button type="button" class="btn btn--sm" data-action="reload">重新加载</button>
          <button class="btn btn--primary" id="save-config-btn">保存设置</button>
        </div>
      </fieldset>
    </form>`;
  const loading = panel.querySelector('.settings-loading');
  const form = panel.querySelector('form');
  const fieldset = form.querySelector('fieldset');
  const panels = form.querySelector('.settings-panels');
  const nav = form.querySelector('.settings-nav');
  const status = form.querySelector('[role=status]');
  const save = form.querySelector('#save-config-btn');
  const sections = new Map();
  let current = 'intro';
  let snapshot;
  let draft;
  let defaults;
  let pending = false;
  const changed = new Set();

  function select(key) {
    current = key;
    for (const btn of nav.children) btn.setAttribute('aria-pressed', String(btn.dataset.group === key));
    for (const [name, section] of sections) section.hidden = name !== key;
  }
  for (const group of groups) {
    const tab = makeButton(group.title, () => {
      select(group.key);
      if (panels.getBoundingClientRect().top < 70) panels.scrollIntoView({ behavior: 'instant' });
    });
    tab.dataset.group = group.key;
    nav.append(tab);
    const section = document.createElement('section');
    section.dataset.group = group.key;
    panels.append(section);
    sections.set(group.key, section);
  }

  function mark(key) {
    changed.add(key);
    save.disabled = false;
    status.textContent = '有未保存的修改';
  }

  function draw(group) {
    const { key, fields, title } = group;
    const options = group.options?.(draft);
    const section = sections.get(key);
    section.innerHTML = `<h3>${title}</h3><p class="settings-hint">${group.hint}</p>`;
    if (!Array.isArray(draft[key])) {
      const grid = document.createElement('div');
      grid.className = 'settings-fields';
      for (const spec of fields) {
        const name = spec[0];
        const label = field(spec, draft[name], value => { draft[name] = value; mark(name); });
        label.lastElementChild.id = 'cfg-' + name;
        grid.append(label);
      }
      section.append(grid);
      return;
    }

    const entries = draft[key];
    const tools = document.createElement('div');
    tools.className = 'settings-tools';
    function redraw(focusIndex) {
      mark(key);
      draw(group);
      const node = section.querySelectorAll('.settings-entry')[focusIndex];
      node?.querySelector('input')?.focus();
    }
    if (options) {
      const picker = document.createElement('select');
      picker.className = 'input';
      picker.setAttribute('aria-label', '添加已有' + title);
      picker.add(new Option(key === 'homeProjects' ? '从 Projects 添加…' : '从 Timeline 添加…', ''));
      options.forEach((item, i) => picker.add(new Option(item.name || item.date + ' · ' + item.title, String(i))));
      picker.onchange = () => {
        if (!picker.value) return;
        entries.push({ ...options[Number(picker.value)] });
        redraw(entries.length - 1);
      };
      tools.append(picker);
    }
    tools.append(makeButton('＋ 手动添加', () => {
      const item = Object.fromEntries(fields.map(([name]) => [name, name === 'placement' ? 'both' : '']));
      if (key === 'homeProjects') item.source = '';
      entries.push(item);
      redraw(entries.length - 1);
    }), makeButton('恢复默认', () => {
      if (!confirm('恢复此栏目的默认内容？保存后才会生效。')) return;
      draft[key] = structuredClone(defaults[key]);
      redraw();
    }));
    section.append(tools);
    if (!entries.length) {
      section.insertAdjacentHTML('beforeend', '<p class="settings-hint">列表为空，保存后将隐藏该栏目。</p>');
    }
    entries.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'settings-entry';
      const actions = document.createElement('div');
      actions.className = 'settings-entry-actions';
      const number = document.createElement('span');
      number.textContent = String(index + 1).padStart(2, '0');
      actions.append(number);
      for (const [move, label] of [[-1, '上移'], [1, '下移']]) {
        const target = index + move;
        const btn = makeButton(label, () => {
          [entries[index], entries[target]] = [entries[target], entries[index]];
          redraw(target);
        });
        btn.disabled = target < 0 || target >= entries.length;
        actions.append(btn);
      }
      actions.append(makeButton('移除', () => { entries.splice(index, 1); redraw(); }));
      const grid = document.createElement('div');
      grid.className = 'settings-fields';
      for (const spec of fields) {
        grid.append(field(spec, item[spec[0]], value => { item[spec[0]] = value; mark(key); }));
      }
      card.append(actions, grid);
      section.append(card);
    });
  }

  function populate(data) {
    snapshot = data;
    defaults = getSiteConfig({ projects: data.config.projects, timeline: data.config.timeline });
    draft = structuredClone(getSiteConfig(data.config));
    changed.clear();
    for (const group of groups) draw(group);
    select(current);
    save.disabled = true;
    form.hidden = false;
    status.textContent = '保存后对所有访客生效';
  }

  async function load() {
    if (pending) return;
    pending = fieldset.disabled = true;
    loading.textContent = '正在读取站点设置…';
    try {
      const data = await readSiteSettings();
      populate(data);
      loading.textContent = '';
    } catch {
      loading.textContent = '读取失败，未用本地缓存覆盖设置。';
      loading.append(makeButton('重试', load));
    } finally {
      pending = fieldset.disabled = false;
    }
  }
  form.querySelector('[data-action=reload]').onclick = () => {
    if (!changed.size || confirm('重新加载会放弃所有未保存的修改，继续吗？')) load();
  };
  form.noValidate = true;
  form.onsubmit = async event => {
    event.preventDefault();
    if (!changed.size || pending) return;
    for (const [key, section] of sections) {
      for (const input of section.querySelectorAll('[name]')) {
        const error = validate(input.name, input.value, key);
        input.setCustomValidity(error);
        if (error) {
          select(key);
          input.reportValidity();
          status.textContent = error;
          return;
        }
      }
    }
    const updates = {};
    for (const key of changed) {
      if (!Array.isArray(draft[key])) {
        updates[key] = draft[key].trim();
        continue;
      }
      const items = draft[key].map(item => Object.fromEntries(
        Object.entries(item).map(([name, value]) => [name, value.trim()])
      ));
      updates[key] = JSON.stringify(items) === JSON.stringify(defaults[key]) ? null : items;
    }
    pending = fieldset.disabled = true;
    status.textContent = '正在保存…';
    try {
      const saved = await saveSiteConfig(updates, snapshot.revision);
      populate(saved);
      status.textContent = '已保存到云端';
      showToast('站点设置已更新');
      if ('musicPlaylistId' in updates) refreshMusicPlayer();
    } catch (error) {
      status.textContent = '保存失败，' + error.message;
    } finally {
      pending = fieldset.disabled = false;
    }
  };
  return { open() { if (!snapshot || !changed.size) load(); } };
}
