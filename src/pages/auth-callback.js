import { OAUTH_PROXY_URL } from '../api/config.js';
import { verifyPat } from '../api/auth.js';
import { set } from '../utils/storage.js';
import { showToast } from '../components/toast.js';
import { setCachedUser, renderHeader } from '../components/header.js';
import { navigate } from '../router.js';

export async function renderAuthCallback(app, _, params) {
  const code = params.get('code');

  if (!code) {
    showToast('No auth code received', 'error');
    navigate('/');
    return;
  }

  app.innerHTML = `
    <div class="page">
      <div class="loading">Authenticating...</div>
    </div>
  `;

  try {
    const res = await fetch(OAUTH_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });

    const data = await res.json();

    if (!res.ok || data.error) {
      throw new Error(data.error || `Proxy returned ${res.status}`);
    }

    const token = data.access_token;
    if (!token) throw new Error('No access_token in proxy response');

    // Validate token
    set('gh_pat', token);
    const user = await verifyPat(token);

    if (!user || !user.login) {
      throw new Error('Token validation failed - the token may lack user permissions');
    }

    setCachedUser({ login: user.login, avatar_url: user.avatar_url });
    renderHeader(document.getElementById('header-mount'));
    showToast(`Welcome, ${user.login}!`);
    let destination = '/user';
    try {
      const draft = JSON.parse(sessionStorage.getItem('comment-return'));
      if (/^#\/posts\/\d+(?:\?[^#]*)?$/.test(draft?.path)) destination = draft.path;
    } catch { /* Storage may be disabled. */ }
    navigate(destination);
  } catch (err) {
    console.error('[OAuth] Full error:', err);
    showToast('Authentication failed: ' + err.message, 'error');
    navigate('/');
  }
}
