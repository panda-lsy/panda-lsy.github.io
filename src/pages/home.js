import { fetchPosts } from '../api/content.js';
import { loadSiteConfig, getSiteValue, validLink } from '../api/site-config.js';
import { projectIcon } from '../data/project-icons.js';
import { calendar } from '../utils/calendar.js';
import farm from '../assets/summer-farm.webp';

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

function linkAttrs(url) {
  const target = /^https?:/i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
  return `href="${escapeText(url).replaceAll('"', '&quot;')}"${target}`;
}

function projectTile({ name, source, stack, summary, url }) {
  const project = getSiteValue('projects').find(p => p.id === source || (p.repo || p.name) === source);
  const icon = projectIcon(project?.id);
  return `<a class="home-project" ${linkAttrs(url)}>
    <div class="home-project__top">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>
      <span>${escapeText(stack)}</span><span aria-hidden="true">${url.startsWith('#') ? '→' : '↗'}</span>
    </div>
    <h3>${escapeText(name)}</h3>
    <p>${escapeText(summary)}</p>
  </a>`;
}

function row({ date, title, url, type }) {
  if (!/^\d{4}(-\d{2}-\d{2})?$/.test(date) || !validLink(url)) return '';
  return `<li><a ${linkAttrs(url)}>
    <time datetime="${date}">${date.replaceAll('-', '.')}</time>
    ${type ? `<span class="home-kind">${escapeText(type)}</span>` : ''}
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

  page.innerHTML = `
    <div class="container container--wide">
      <section class="home-hero">
        <div>
          <p class="home-handle"></p>
          <h1></h1>
          <p class="home-intro"></p>
          <div class="home-links"></div>
        </div>
        <img class="home-farm" src="${farm}" width="1672" height="941" fetchpriority="high" alt="" />
      </section>
      <section>
        ${sectionHeader('精选项目', '#/projects', '全部项目')}
        <div class="home-projects"></div>
      </section>
      <div class="home-columns">
        <section>
          ${sectionHeader('近期动态', '#/timeline', '时间轴')}
          <ul class="home-rows home-activity"></ul>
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
    page.querySelector('.home-handle').textContent = getSiteValue('heroHandle');
    const profiles = getSiteValue('socialLinks').filter(s => s && s.placement !== 'footer' && validLink(s.url, true));
    page.querySelector('.home-links').innerHTML = '<a href="#/about">关于我 →</a>' + profiles.map(s =>
      `<a ${linkAttrs(s.url)}>${escapeText(s.name)} ${s.url.startsWith('#') ? '→' : '↗'}</a>`).join('');
    const projects = page.querySelector('.home-projects');
    projects.innerHTML = getSiteValue('homeProjects').filter(p => validLink(p?.url)).map(projectTile).join('');
    projects.parentElement.hidden = !projects.childElementCount;
    const activity = page.querySelector('.home-activity');
    activity.innerHTML = getSiteValue('homeActivity').filter(Boolean).map(row).join('');
    activity.parentElement.hidden = !activity.childElementCount;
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
  window.addEventListener('site-config-change', applyConfig);
  loadSiteConfig();
  showPosts(page.querySelector('.home-posts ul'));
  return () => window.removeEventListener('site-config-change', applyConfig);
}
