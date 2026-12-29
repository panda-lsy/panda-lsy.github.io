import { fetchPosts } from '../api/content.js';
import { getSiteValue } from '../api/site-config.js';
import { milestones } from '../data/milestones.js';

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});

async function loadArticles() {
  const articles = new Map();
  for (let page = 1; ; page++) {
    const { posts, hasMore } = await fetchPosts({ page, perPage: 100 });
    for (const post of posts) {
      const date = new Date(post.date);
      if (!Number.isSafeInteger(post.id) || !Number.isFinite(date.getTime())) continue;
      articles.set(post.id, {
        date: calendar.format(date), type: '文章', title: post.title,
        excerpt: post.excerpt, url: `#/posts/${post.id}`,
      });
    }
    if (!hasMore || !posts.length) return [...articles.values()];
  }
}

function entryLink(entry) {
  const link = document.createElement('a');
  link.className = 'timeline__item';
  link.href = entry.url;
  const external = entry.url.startsWith('https://');
  if (external) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }

  const time = document.createElement('time');
  time.className = 'timeline__day';
  time.dateTime = entry.date;
  time.textContent = entry.date.slice(8);
  time.setAttribute('aria-label', entry.date);

  const content = document.createElement('div');
  content.className = 'timeline__content';
  const type = document.createElement('span');
  type.className = 'timeline__type';
  type.textContent = entry.type;
  const title = document.createElement('h3');
  title.className = 'timeline__title';
  title.textContent = entry.title;
  content.append(type, title);
  if (entry.excerpt) {
    const excerpt = document.createElement('p');
    excerpt.className = 'timeline__excerpt';
    excerpt.textContent = entry.excerpt;
    content.append(excerpt);
  }
  const arrow = document.createElement('span');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.className = 'timeline__arrow';
  arrow.textContent = external ? '↗' : '→';
  link.append(time, content, arrow);
  return link;
}

function renderGroups(body, entries) {
  const groups = new Map();
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(entry);
  }

  body.replaceChildren();
  for (const [key, items] of groups) {
    const [year, month] = key.split('-');
    const group = document.createElement('section');
    group.className = 'timeline__group';
    const heading = document.createElement('h2');
    heading.className = 'timeline__marker';
    heading.textContent = month ? `${year} 年 ${Number(month)} 月` : `${year} 年`;
    const list = document.createElement('div');
    list.className = 'timeline__items';
    list.append(...items.map(entryLink));
    group.append(heading, list);
    body.append(group);
  }
}

export function renderTimeline(app) {
  app.innerHTML = `
    <div class="page timeline-page">
      <div class="container">
        <header class="timeline-header">
          <h1>Timeline</h1>
          <div class="timeline-filters" role="group" aria-label="按类别筛选"></div>
          <p class="timeline-status" role="status">正在加载文章…</p>
        </header>
        <div class="timeline"></div>
      </div>
    </div>
  `;
  document.title = `Timeline - ${getSiteValue('siteName')}`;
  const filters = app.querySelector('.timeline-filters');
  const body = app.querySelector('.timeline');
  const status = app.querySelector('.timeline-status');
  let selected = '全部';
  let entries = [...milestones];

  function update() {
    for (const button of filters.children) {
      const subset = button.value === '全部' ? entries : entries.filter(e => e.type === button.value);
      button.textContent = `${button.value} ${subset.length}`;
      button.disabled = !subset.length;
      button.setAttribute('aria-pressed', String(button.value === selected));
      if (button.value === selected) renderGroups(body, subset);
    }
  }

  for (const category of ['全部', '项目', '获奖', '参会', '开源', '文章']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = category;
    button.onclick = () => {
      selected = category;
      update();
    };
    filters.append(button);
  }
  entries.sort((a, b) => b.date.localeCompare(a.date));
  update();
  loadArticles().then(articles => {
    if (!body.isConnected) return;
    entries = [...milestones, ...articles].sort((a, b) => b.date.localeCompare(a.date));
    status.textContent = '';
    update();
  }).catch(() => {
    status.textContent = '文章暂时无法加载，其他记录仍可查看。';
  });
}
