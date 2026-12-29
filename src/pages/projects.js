import { REPO_OWNER, REPO_NAME } from '../api/config.js';
import { getSiteValue } from '../api/site-config.js';
import { get, set } from '../utils/storage.js';
import { featuredProjects } from '../data/featured-projects.js';

const GITHUB = `https://github.com/${REPO_OWNER}`;

export const MORE = [
  {
    name: 'ChainGuard · 链智护',
    desc: '面向 AI 训练数据的版权保护系统，支持作品登记、图像特征提取和侵权检测，提供 Web、Windows 与 Android 客户端。',
    links: [['在线体验', 'https://chainguard.qzz.io/'], ['特征提取组件', `${GITHUB}/gradio-ChainGuard-feature_extractor`]],
  },
  {
    name: '积存金交易模拟器',
    repo: 'gold-trading', stars: 2,
    desc: '在模拟行情旁嵌入本地 AI 侧边栏，用语音提问、分析 K 线截图并听取行情播报。',
    links: [['构建实录', '#/posts/7']],
  },
  {
    name: 'ChemVision Skill',
    repo: 'chemvision-skill', stars: 1,
    desc: '让 Agent 调用 PubChem 和 OPSIN 查询化学数据，绘制分子结构、排版化学方程式。',
    links: [['魔搭 Skill', 'https://www.modelscope.cn/skills/mcshengxia/chemvision'], ['开发实践', '#/posts/8']],
  },
  {
    name: '本地社交媒体舆情分析 Skill',
    repo: 'social-sentiment-analyzer', stars: 0,
    desc: '用 Qwen 和随机森林分析本地评论，提取话题、判断情感倾向并生成可视化报告。',
    links: [['项目笔记', '#/posts/9']],
  },
  {
    name: 'SVL Wiki',
    repo: 'SVL-Wiki', stars: 1,
    desc: '从首次启动到整合包管理的图文手册，持续记录 Android 真机测试和存档互传进展。',
    links: [['阅读手册', 'https://wiki.svl.qzz.io/'], ['Android 进展', `${GITHUB}/SVL-Wiki/blob/main/docs/android/Overview.md`]],
  },
  {
    name: '星露谷社区本地化',
    repo: 'StardewValley-Community-Localization', stars: 2,
    desc: '为 Mod 和整合包整理中文名称、简介、前置依赖与冲突信息，供 SVL 等工具复用。',
  },
  {
    name: 'HNNU-Wiki · 海师学生互助手册',
    repo: 'HNNU-IC-Manual', stars: 0,
    desc: '在 Freakz3z 原作的 Fork 上继续维护，整理海南师范大学的学习资源、学科竞赛、校园生活和学生权益指南。',
    links: [['阅读目录', `${GITHUB}/HNNU-IC-Manual/blob/main/SUMMARY.md`]],
  },
  {
    name: '盛夏的个人博客',
    repo: REPO_NAME, stars: 0,
    desc: '本站使用 Vite 和原生 JavaScript 构建。Cloudflare Workers 提供内容接口，D1 保存文章与评论，R2 存放配图。',
    links: [['文章归档', '#/posts']],
  },
];

const CONTRIBUTIONS = [
  ['Freakz2z/dsh-remote-workbench', '增加 Windows 主机指标采集，修复 SSH 凭据保存问题。', 1],
  ['komeiji-cobalt/dsh-isaac-widget', '增加八种以撒泡泡预设，支持从菜单切换。', 1],
];

const STARS_KEY = `project_stars:${REPO_OWNER}`;
const CACHE_TTL = 60 * 60 * 1000;

function projectLink([label, url]) {
  const external = url.startsWith('https://');
  return `<a href="${url}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}<span aria-hidden="true">${external ? ' ↗' : ' →'}</span></a>`;
}

function projectCard(project, counts) {
  const { name, repo, stars, desc, stack, icon, links = [] } = project;
  const count = counts?.[repo];
  const actions = repo ? [['GitHub', `${GITHUB}/${repo}`], ...links] : links;
  return `
    <article class="project-card">
      <div class="project-card__header">
        ${icon ? `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${icon}"/></svg>` : ''}
        <h3>${name}</h3>
        ${repo ? `<a class="project-card__stars" href="${GITHUB}/${repo}/stargazers" target="_blank" rel="noopener noreferrer" title="${name} · GitHub Stars">★ <span data-repo="${repo}">${Number.isSafeInteger(count) && count >= 0 ? count : stars}</span></a>` : ''}
      </div>
      <p>${desc}</p>
      <div class="project-card__links">
        ${actions.map(projectLink).join('')}
        ${stack ? `<span class="project-card__stack">${stack}</span>` : ''}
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
          <div class="projects-grid">${featuredProjects.map(card).join('')}</div>
        </section>
        <section>
          <h2>更多项目与文档</h2>
          <div class="projects-list">${MORE.map(card).join('')}</div>
        </section>
        <section>
          <h2>开源贡献</h2>
          <ul class="projects-contributions">
            ${CONTRIBUTIONS.map(([repo, description, number]) => `
              <li>${projectLink([`${repo} #${number}`, `https://github.com/${repo}/pull/${number}`])}<p>${description}</p></li>`).join('')}
          </ul>
        </section>
      </div>
    </div>`;

  document.title = `Projects - ${getSiteValue('siteName')}`;
  if (cache?.counts && Date.now() - cache.time < CACHE_TTL) return;
  const controller = new AbortController();
  refreshStars(app.firstElementChild, controller.signal);
  return () => controller.abort();
}
