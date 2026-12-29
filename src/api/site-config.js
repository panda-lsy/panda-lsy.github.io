// Site config service — single source of truth for configurable text
import { fetchConfig, saveConfig as saveConfigApi } from './content.js';
import { get, set } from '../utils/storage.js';
import defaultAbout from '../data/about.md?raw';

const DEFAULTS = {
  siteName: 'panda-lsy',
  heroTitle: '你好，我是盛夏',
  heroTagline: '我写跨平台应用，也在自己的电脑上跑 AI。这里记录我怎么做游戏启动器、画分子结构，偶尔也聊聊比赛和开源。',
  recentTitle: '最新文章',
  recentLink: '全部文章',
  friendsTitle: '友情链接',
  friendsLinks: JSON.stringify([
    { name: '阈启科技', url: 'http://limnov.com/' }
  ]),
  footerText: 'Built with simplicity.',
  aboutContent: defaultAbout,
  musicPlaylistId: '',
};

let cached = null;

export async function loadSiteConfig() {
  try {
    const remote = await fetchConfig();
    cached = { ...DEFAULTS, ...remote };
  } catch {
    cached = { ...DEFAULTS, ...(get('site_config_cache') || {}) };
  }
  return cached;
}

export function getSiteConfig() {
  if (cached) return cached;
  const saved = get('site_config_cache');
  cached = { ...DEFAULTS, ...saved };
  return cached;
}

export function getSiteValue(key) {
  if (key === 'aboutContent') return getSiteConfig().aboutContent?.trim() || defaultAbout;
  return getSiteConfig()[key] ?? DEFAULTS[key] ?? '';
}

export async function saveSiteConfig(updates) {
  const current = getSiteConfig();
  const merged = { ...current, ...updates };
  await saveConfigApi(merged);
  cached = merged;
}
