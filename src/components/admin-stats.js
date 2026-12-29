import { fetchStats } from '../api/content.js';

const number = value => value.toLocaleString('zh-CN');

function size(bytes) {
  if (!bytes) return '0 B';
  const unit = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
  return Number((bytes / 1024 ** unit).toFixed(2)) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][unit];
}

function series(data, days) {
  const byDay = new Map(data.trend.map(entry => [entry.day, entry.views]));
  const end = Date.parse(data.today);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(end - (days - i - 1) * 86400000).toISOString().slice(0, 10);
    return { date, views: byDay.get(date) || 0, active: !!data.firstDay && date >= data.firstDay };
  });
}

export function initStats(panel) {
  panel.classList.add('stats');
  panel.innerHTML = `
    <div class="admin-section__header">
      <h2 class="admin-section__title">数据概览</h2>
      <div class="stats-controls">
        <button type="button" data-days="7" aria-pressed="true">近 7 天</button>
        <button type="button" data-days="30" aria-pressed="false">近 30 天</button>
        <button type="button" class="btn btn--sm">刷新</button>
      </div>
    </div>
    <p role="status"></p>
    <div class="stats-content" hidden>
      <div class="stats-cards"></div>
      <div class="stats-columns">
        <section>
          <h3>访问趋势 <span></span></h3>
          <p class="stats-point" aria-live="polite"></p>
          <div class="stats-bars" role="group" aria-label="每日浏览量"></div>
          <div class="stats-dates"></div>
        </section>
        <section>
          <h3>热门文章 <span>浏览量</span></h3>
          <ol></ol>
        </section>
      </div>
      <p class="stats-note"></p>
    </div>`;
  const find = selector => panel.querySelector(selector);
  const content = find('.stats-content');
  const status = find('[role=status]');
  const controls = [...panel.querySelectorAll('.stats-controls button')];
  let days = 7;
  let pending = false;

  function draw(data) {
    const values = series(data, days);
    const total = values.reduce((sum, p) => sum + p.views, 0);
    const storage = data.storage;
    const cards = find('.stats-cards');
    cards.replaceChildren();
    const metrics = [
      ['文章总数', number(data.total), `已发布 ${data.published} · 草稿 ${data.drafts} · 已关闭 ${data.total - data.published - data.drafts}`],
      ['评论总数', number(data.comments), '含回复，已排除删除记录'],
      ['累计浏览量', number(data.views), `今天 ${number(values.at(-1).views)} · 近 ${days} 天 ${number(total)}`],
      ['R2 存储用量', storage ? size(storage.bytes) : '暂不可用',
        storage ? `全桶 ${number(storage.objects)} 个文件 · 媒体库 ${number(storage.images)} 张 / ${size(storage.mediaBytes)}` : '请稍后刷新'],
    ];
    for (const [label, value, note] of metrics) {
      const card = document.createElement('section');
      card.innerHTML = '<h3></h3><strong></strong><p></p>';
      card.children[0].textContent = label;
      card.children[1].textContent = value;
      card.children[2].textContent = note;
      cards.append(card);
    }

    const bars = find('.stats-bars');
    bars.replaceChildren();
    const max = Math.max(1, ...values.map(point => point.views));
    find('.stats-columns h3 span').textContent = '近 ' + days + ' 天 · ' + number(total) + ' 次';
    const describe = p => p.date + '　' + (p.active ? number(p.views) + ' 次浏览' : '暂无统计');
    values.forEach(point => {
      const bar = document.createElement('button');
      bar.type = 'button';
      bar.title = describe(point);
      bar.setAttribute('aria-label', bar.title);
      if (!point.active) bar.className = 'untracked';
      bar.style.setProperty('--bar', point.views ? Math.max(2, point.views / max * 100) + '%' : '2px');
      bar.onfocus = bar.onpointerenter = bar.onclick = () => {
        for (const other of bars.children) other.setAttribute('aria-pressed', String(other === bar));
        find('.stats-point').textContent = bar.title;
      };
      bars.append(bar);
    });
    bars.lastElementChild.click();
    const dates = find('.stats-dates');
    dates.replaceChildren();
    for (const index of [0, Math.floor(days / 2), days - 1]) {
      const label = document.createElement('span');
      label.textContent = values[index].date.slice(5).replace('-', '/');
      dates.append(label);
    }
    const list = find('ol');
    list.replaceChildren();
    for (const [index, item] of data.popular.entries()) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = '#/posts/' + item.id;
      link.textContent = item.title;
      const count = document.createElement('strong');
      count.textContent = number(item.views);
      li.append('0' + (index + 1), link, count);
      list.append(li);
    }
    if (!list.children.length) {
      const empty = document.createElement('li');
      empty.className = 'stats-empty';
      empty.textContent = '近 ' + days + ' 天暂无公开文章浏览记录。';
      list.append(empty);
    }
    find('.stats-note').textContent = '按北京时间统计公开页面浏览次数（PV），不含后台与登录页。'
      + (data.firstDay ? '首条记录为 ' + data.firstDay + '，此前无数据。' : '等待首次访问，历史浏览量未采集。');
  }

  async function open() {
    if (pending) return;
    pending = true;
    for (const button of controls) {
      button.disabled = true;
      if (button.dataset.days) button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
    }
    status.textContent = '正在读取统计…';
    try {
      const data = await fetchStats(days);
      draw(data);
      content.hidden = false;
      status.textContent = '';
    } catch (error) {
      content.hidden = true;
      status.textContent = '暂时无法加载统计。' + error.message + '，请刷新重试。';
      if (error.status === 401) {
        const login = document.createElement('a');
        login.href = '#/login?return=dashboard&expired=1';
        login.textContent = '重新登录';
        status.append(login);
      }
    } finally {
      pending = false;
      for (const button of controls) button.disabled = false;
    }
  }
  for (const button of controls) button.onclick = () => {
    days = Number(button.dataset.days) || days;
    open();
  };
  return { open };
}
