import { REPO_OWNER, REPO_NAME } from './config.js';

const BASE_URL = 'https://api.github.com';

export async function verifyPat(pat) {
  const response = await fetch(`${BASE_URL}/user`, {
    headers: {
      Authorization: `Bearer ${pat}`,
      Accept: 'application/vnd.github.v3+json',
    },
  });
  if (!response.ok) return null;
  return response.json();
}

export async function checkAdminAccess(pat) {
  const user = await verifyPat(pat);
  if (!user) return null;
  if (user.login === REPO_OWNER) return user;

  try {
    const response = await fetch(
      `${BASE_URL}/repos/${REPO_OWNER}/${REPO_NAME}/collaborators/${user.login}`,
      {
        headers: {
          Authorization: `Bearer ${pat}`,
          Accept: 'application/vnd.github.v3+json',
        },
      },
    );
    if (response.status === 204) return user;
  } catch {
    // Treat network failures as unauthorized.
  }

  return null;
}
