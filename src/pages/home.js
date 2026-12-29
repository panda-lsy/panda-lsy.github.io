import { fetchPosts } from '../api/content.js';
import { loadSiteConfig, getSiteValue } from '../api/site-config.js';
import { featuredProjects } from '../data/featured-projects.js';
import { milestones } from '../data/milestones.js';
import { calendar } from '../utils/calendar.js';
import farm from '../assets/farm.svg?raw';

function escapeText(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node.innerHTML;
}

function friendLinks() {
  let links;
  try {
    links = JSON.parse(getSiteValue('friendsLinks'));
  } catch {
    return '';
  }
  if (!Array.isArray(links)) return '';
  return links.filter(f => f?.name && /^https?:\/\//i.test(f.url)).map(f =>
    `<a href="${escapeText(f.url).replaceAll('"', '&quot;')}" target="_blank" rel="noopener noreferrer">${escapeText(f.name)} ↗</a>`
  ).join('');
}

function sectionHeader(title, url, label) {
  return `<div class="home-heading">
    <h2>${escapeText(title)}</h2>
    <a href="${url}">${escapeText(label)} →</a>
  </div>`;
}

function projectTile({ name, icon, stack, summary, links }) {
  const [, url] = links[0];
  return `<a class="home-project" href="${url}" target="_blank" rel="noopener noreferrer">
    <div class="home-project__top">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>
      <span>${stack}</span><span aria-hidden="true">↗</span>
    </div>
    <h3>${name}</h3>
    <p>${summary}</p>
  </a>`;
}

function row({ date, title, url, type }) {
  const external = url.startsWith('https://');
  return `<li><a href="${url}" ${external ? 'target="_blank" rel="noopener noreferrer"' : ''}>
    <time datetime="${date}">${date.replaceAll('-', '.')}</time>
    ${type ? `<span class="home-kind">${type}</span>` : ''}
    <span class="home-row-title">${escapeText(title)}</span>
  </a></li>`;
}

async function showPosts(list) {
  try {
    const { posts } = await fetchPosts({ perPage: 5 });
    list.innerHTML = posts.filter(post => Number.isSafeInteger(post.id)).map(post => row({
      title: post.title, date: calendar.format(new Date(post.date)), url: `#/posts/${post.id}`,
    })).join('') || '<li>还没有文章。</li>';
  } catch {
    list.innerHTML = '<li>暂时无法加载文章。<button type="button">重试</button></li>';
    list.querySelector('button').onclick = () => {
      list.innerHTML = '<li>正在加载文章…</li>';
      showPosts(list);
    };
  }
}

export function renderHome(app) {
  const page = document.createElement('div');
  page.className = 'page home-page';
  app.append(page);
  const projects = featuredProjects.filter(project => project.summary);
  const activity = [...milestones].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  page.innerHTML = `
    <div class="container container--wide">
      <section class="home-hero">
        <div>
          <p class="home-handle">@panda-lsy</p>
          <h1></h1>
          <p class="home-intro"></p>
          <div class="home-links">
            <a href="#/about">关于我 →</a>
            <a href="https://github.com/panda-lsy" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
            <a href="https://www.modelscope.cn/profile/mcshengxia" target="_blank" rel="noopener noreferrer">魔搭社区 ↗</a>
          </div>
        </div>
        ${farm}
      </section>
      <section>
        ${sectionHeader('精选项目', '#/projects', '全部项目')}
        <div class="home-projects">${projects.map(projectTile).join('')}</div>
      </section>
      <div class="home-columns">
        <section>
          ${sectionHeader('近期动态', '#/timeline', '时间轴')}
          <ul class="home-rows home-activity">${activity.map(row).join('')}</ul>
        </section>
        <section class="home-posts">
          ${sectionHeader('', '#/posts', '')}
          <ul class="home-rows" aria-live="polite"><li>正在加载文章…</li></ul>
        </section>
      </div>
      <section class="home-friends" hidden></section>
    </div>`;

  function applyConfig() {
    document.title = getSiteValue('siteName');
    const name = document.querySelector('.site-header__name');
    if (name) name.textContent = document.title;
    page.querySelector('h1').textContent = getSiteValue('heroTitle');
    page.querySelector('.home-intro').textContent = getSiteValue('heroTagline');
    page.querySelector('.home-posts h2').textContent = getSiteValue('recentTitle');
    page.querySelector('.home-posts .home-heading a').textContent = getSiteValue('recentLink') + ' →';
    const friends = page.querySelector('.home-friends');
    const links = friendLinks();
    friends.hidden = !links;
    friends.innerHTML = `<h2>${escapeText(getSiteValue('friendsTitle'))}</h2>${links}`;
  }

  applyConfig();
  loadSiteConfig().then(() => {
    if (page.isConnected) applyConfig();
  });
  showPosts(page.querySelector('.home-posts ul'));
}
