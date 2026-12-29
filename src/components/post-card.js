export function createPostCard(post, query, activeTag) {
  const card = document.createElement('article');
  card.className = 'post-card';
  card.innerHTML = `
    <a class="post-card__link">
      <time></time>
      <h2 class="post-card__title"></h2>
      <span class="post-card__arrow" aria-hidden="true">→</span>
      <p class="post-card__excerpt"></p>
    </a>
    <div class="post-card__meta"></div>
  `;
  card.querySelector('a').href = `#/posts/${post.id}${query}`;
  const time = card.querySelector('time');
  time.dateTime = time.textContent = post.day;
  card.querySelector('h2').textContent = post.title;
  const excerpt = card.querySelector('p');
  if (post.excerpt) excerpt.textContent = post.excerpt;
  else excerpt.remove();

  const meta = card.querySelector('.post-card__meta');
  for (const tag of post.tags) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tag = tag;
    button.textContent = tag;
    button.setAttribute('aria-pressed', String(tag === activeTag));
    meta.append(button);
  }
  return card;
}
