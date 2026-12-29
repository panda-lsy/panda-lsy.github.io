import { fetchConfigSnapshot, saveConfig } from './content.js';
import { get, set } from '../utils/storage.js';
import { REPO_OWNER } from './config.js';
import defaultAbout from '../data/about.md?raw';
import catalog from '../data/catalog.json';

export function projectSummary(project) {
  return {
    source: project.id, name: project.name, stack: project.stack || '',
    summary: project.summary || project.desc,
    url: project.links?.[0]?.[1] || (project.repo ? `https://github.com/${REPO_OWNER}/${project.repo}` : '#/projects'),
  };
}

export function activitySummary({ title, date, type, url }) {
  return { title, date, type, url };
}

export const defaults = {
  siteName: 'panda-lsy',
  heroHandle: '@panda-lsy',
  heroTitle: '你好，我是盛夏',
  heroTagline: '我写跨平台应用，也在自己的电脑上跑 AI。这里记录我怎么做游戏启动器、画分子结构，偶尔也聊聊比赛和开源。',
  ...catalog,
  socialLinks: [
    { name: 'GitHub', url: 'https://github.com/panda-lsy', placement: 'both' },
    { name: '魔搭社区', url: 'https://www.modelscope.cn/profile/mcshengxia', placement: 'home' },
    { name: '邮箱', url: 'mailto:shengxia23@hainnu.edu.cn', placement: 'footer' },
  ],
  recentTitle: '最新文章',
  recentLink: '全部文章',
  friendsTitle: '友情链接',
  friendsLinks: JSON.stringify([{ name: '阈启科技', url: 'http://limnov.com/' }]),
  footerText: 'Built with simplicity.',
  aboutContent: defaultAbout,
  musicPlaylistId: '',
};

export function validLink(url, email = false) {
  if (typeof url !== 'string') return false;
  if (/^#\/[a-z0-9/?&=_.%+-]*$/i.test(url)) return true;
  if (email && /^mailto:[^\s@]+@[^\s@]+$/i.test(url)) return true;
  try {
    return /^https?:\/\//i.test(url) && Boolean(new URL(url).hostname);
  } catch { return false; }
}

const cacheKey = 'site_config_cache';
let cached = get(cacheKey) || {};
let loading;
let generation = 0;

function apply(snapshot) {
  if (!snapshot?.config || !Object.hasOwn(snapshot, 'revision')) throw new Error('无法确认远程设置版本');
  const previousName = getSiteValue('siteName');
  cached = snapshot.config;
  set(cacheKey, cached);
  window.dispatchEvent(new CustomEvent('site-config-change', { detail: { previousName } }));
  return snapshot;
}

export async function readSiteSettings() {
  if (!loading) {
    const current = generation;
    loading = fetchConfigSnapshot().then(snapshot => {
      if (generation !== current) return readSiteSettings();
      return apply(snapshot);
    }).finally(() => { if (generation === current) loading = null; });
  }
  return loading;
}

export async function loadSiteConfig() {
  try { await readSiteSettings(); } catch { /* Keep the last verified config during outages. */ }
  return getSiteConfig();
}

export function getSiteConfig(source = cached) {
  const config = { ...defaults, ...source };
  for (const key of ['projects', 'timeline', 'socialLinks']) {
    if (!Array.isArray(config[key])) config[key] = defaults[key];
  }
  if (!Array.isArray(config.homeProjects)) {
    config.homeProjects = config.projects.filter(p => p.home).map(projectSummary);
  }
  if (!Array.isArray(config.homeActivity)) {
    config.homeActivity = config.timeline.slice(0, 5).map(activitySummary);
  }
  if (!config.aboutContent?.trim()) config.aboutContent = defaultAbout;
  return config;
}

export function getSiteValue(key) {
  return getSiteConfig()[key] ?? defaults[key] ?? '';
}

export async function saveSiteConfig(changes, revision) {
  const snapshot = await saveConfig(changes, revision);
  generation++;
  loading = null;
  return apply(snapshot);
}
