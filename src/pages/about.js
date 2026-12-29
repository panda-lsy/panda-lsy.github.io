import { loadSiteConfig, getSiteValue } from '../api/site-config.js';
import { renderMarkdown } from '../utils/markdown.js';

export async function renderAbout(app) {
  await loadSiteConfig();
  const html = renderMarkdown(getSiteValue('aboutContent'));

  app.innerHTML = `
    <div class="page about-page">
      <div class="container">
        <article class="about-content post-detail__body">${html}</article>
      </div>
    </div>
  `;

  // Markdown links open in a new tab by default. Keep blog navigation in this tab.
  for (const link of app.querySelectorAll('.about-content a[href^="#/"], .about-content a[href^="mailto:"]')) {
    link.removeAttribute('target');
  }
  document.title = `About - ${getSiteValue('siteName')}`;
}
