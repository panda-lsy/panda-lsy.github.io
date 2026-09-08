export const REPO_OWNER = 'panda-lsy';
export const REPO_NAME = 'panda-lsy.github.io';
export const POSTS_PER_PAGE = 10;

// Giscus (fill in from https://giscus.com after setup)
export const GISCUS_REPO = 'panda-lsy/panda-lsy.github.io';
export const GISCUS_REPO_ID = 'R_kgDOSGKi3A';
export const GISCUS_CATEGORY = 'Announcements';
export const GISCUS_CATEGORY_ID = 'DIC_kwDOSGKi3M4C-QZH';

// GitHub OAuth
export const OAUTH_CLIENT_ID = 'Ov23ligPcs6MbG3q3Vfh';
export const OAUTH_PROXY_URL = 'https://auth.shengxia.qzz.io/';

// Cloudflare Worker API origin. The production build supplies this explicitly
// through GitHub Actions; the fallback keeps local builds pointed at the same
// deployed API rather than introducing a second content backend.
export const BLOG_API_URL = (import.meta.env.VITE_BLOG_API_URL || OAUTH_PROXY_URL).replace(/\/$/, '');
