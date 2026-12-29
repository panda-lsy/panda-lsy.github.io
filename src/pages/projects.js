import { REPO_OWNER } from '../api/config.js';
import { getSiteValue } from '../api/site-config.js';
import { get, set } from '../utils/storage.js';
import { projectIcon } from '../data/project-icons.js';

const GITHUB = `https://github.com/${REPO_OWNER}`;

const STARS_KEY = `project_stars:${REPO_OWNER}`;
const CACHE_TTL = 60 * 60 * 1000;

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function projectLink([label, url]) {
  const external = /^https?:/i.test(url);
  return `<a href="${escape(url)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(label)}<span aria-hidden="true">${external ? ' ↗' : ' →'}</span></a>`;
}

function projectCard(project, counts) {
  const { name, repo, stars, desc, stack, links = [] } = project;
  const icon = project.group === 'featured' && projectIcon(project.id);
  const count = counts?.[repo];
  const actions = repo ? [['GitHub', `${GITHUB}/${escape(repo)}`], ...links] : links;
  return `
    <article class="project-card">
      <div class="project-card__header">
        ${icon ? `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg>` : ''}
        <h3>${escape(name)}</h3>
        ${repo ? `<a class="project-card__stars" href="${GITHUB}/${escape(repo)}/stargazers" target="_blank" rel="noopener noreferrer" title="${escape(name)} · GitHub Stars">★ <span data-repo="${escape(repo)}">${Number.isSafeInteger(count) && count >= 0 ? count : Number(stars) || 0}</span></a>` : ''}
      </div>
      <p>${escape(desc)}</p>
      <div class="project-card__links">
        ${actions.map(projectLink).join('')}
        ${stack ? `<span class="project-card__stack">${escape(stack)}</span>` : ''}
      </div>
    </article>`;
}

async function refreshStars(page, signal) {
  try {
    const response = await fetch(`https://api.github.com/users/${REPO_OWNER}/repos?per_page=100&sort=pushed`, { signal });
    if (!response.ok) return;
    const repos = await response.json();
    if (!Array.isArray(repos)) return;
    const counts = {};
    for (const label of page.querySelectorAll('[data-repo]')) {
      const name = label.dataset.repo;
      const stars = repos.find(repo => repo.name === name)?.stargazers_count;
      if (Number.isSafeInteger(stars) && stars >= 0) {
        counts[name] = stars;
        label.textContent = stars;
      }
    }
    if (Object.keys(counts).length) set(STARS_KEY, { time: Date.now(), counts });
  } catch {
    // Keep the cached or bundled counts if GitHub is unavailable.
  }
}

export function renderProjects(app) {
  let controller;
  let previous;
  function draw() {
    const data = getSiteValue('projects');
    const key = JSON.stringify(data);
    if (key === previous) return;
    previous = key;
    controller?.abort();
    const cache = get(STARS_KEY);
    const card = project => projectCard(project, cache?.counts);
    app.innerHTML = `
      <div class="page projects-page">
        <div class="container container--wide">
          <header class="projects-header">
            <h1>Projects</h1>
            ${projectLink(['GitHub', GITHUB])}
          </header>
          <section>
            <h2>精选项目</h2>
            <div class="projects-grid">${data.filter(p => p.group === 'featured').map(card).join('')}</div>
          </section>
          <section>
            <h2>更多项目与文档</h2>
            <div class="projects-list">${data.filter(p => p.group === 'more').map(card).join('')}</div>
          </section>
          <section>
            <h2>开源贡献</h2>
            <ul class="projects-contributions">
              ${data.filter(p => p.group === 'contribution').map(p => `
                <li>${projectLink([p.name, p.links[0][1]])}<p>${escape(p.desc)}</p>
                  ${p.links.slice(1).map(projectLink).join(' ')}</li>`).join('')}
            </ul>
          </section>
        </div>
      </div>`;

    for (const section of app.querySelectorAll('.projects-page section')) {
      section.hidden = !section.lastElementChild.childElementCount;
    }
    if (!data.length) app.querySelector('.projects-header').insertAdjacentHTML('afterend', '<p>暂无项目。</p>');
    document.title = `Projects - ${getSiteValue('siteName')}`;
    if (cache?.counts && Date.now() - cache.time < CACHE_TTL) return;
    controller = new AbortController();
    refreshStars(app.firstElementChild, controller.signal);
  }
  draw();
  window.addEventListener('site-config-change', draw);
  return () => {
    controller?.abort();
    window.removeEventListener('site-config-change', draw);
  };
}
