# panda-lsy.github.io

A minimalist black & white personal blog with a Cloudflare D1 CMS and NetEase Cloud Music integration.

## Tech Stack

- **Vite** - Build tooling
- **Vanilla JavaScript** - No framework, modular architecture
- **Cloudflare Worker + D1** - CMS for posts, comments, and site settings
- **GitHub OAuth** - Identity provider for users and administrators
- **NetEase Cloud Music** - Embedded playlist player
- **marked** - Markdown rendering

The site content API is served by the Cloudflare Worker and stored in D1.
`VITE_BLOG_API_URL` points the frontend at the Worker API during production builds.

## Project Structure

```
src/
  main.js              # Entry point
  router.js            # Hash-based SPA router
  api/
    config.js          # Repo/config constants
    auth.js             # GitHub identity verification
    content.js          # Cloudflare D1 content API client
  pages/
    home.js            # Home page (hero + recent posts)
    posts.js           # Posts list with pagination
    post-detail.js     # Single post view
    admin.js           # Admin dashboard (login, CRUD, settings)
  components/
    header.js          # Site navigation
    footer.js          # Footer
    music-player.js    # Floating NetEase player widget
    post-card.js       # Post preview card
    post-editor.js     # Markdown editor form
    pagination.js      # Page navigation
    toast.js           # Notification toasts
  styles/              # CSS (design tokens + component styles)
  utils/
    markdown.js        # Markdown -> HTML (via marked)
    sanitize.js        # HTML sanitizer (XSS prevention)
    storage.js         # localStorage helpers
```

## Getting Started

```bash
npm install
npm run dev
```

## Routes

| Route           | Description     |
| --------------- | --------------- |
| `#/`          | Home page       |
| `#/posts`     | All posts       |
| `#/posts/:id` | Post detail     |
| `#/admin`     | Admin dashboard |

## Admin

Navigate to `#/admin` and log in with a GitHub Personal Access Token. The token is used for identity and administrator verification; post content is written to D1.

- **Create/edit/delete posts** - stored in Cloudflare D1
- **Settings** - stored in Cloudflare D1
- **Drafts** - D1 records with the `draft` label are hidden from public listings

## Cloudflare D1 migration

The Worker, D1 schema, and one-time historical import script are in [`proxy/`](proxy/README.md).

## Scripts

- `npm run dev` - Local dev server
- `npm run build` - Production build
- `npm run preview` - Preview production build
