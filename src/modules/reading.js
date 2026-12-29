export function initReading(root, body, signal) {
  const progress = root.querySelector('.reading-progress');
  const header = document.querySelector('.site-header');
  const player = document.querySelector('.music-player');
  const toc = root.querySelector('.post-toc');
  const toggle = toc.querySelector('button');
  const list = toc.querySelector('ol');
  const headings = [...body.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .filter(heading => heading.textContent.trim());
  const levels = headings.map(heading => Number(heading.tagName[1]));
  const base = Math.min(...levels);

  function expand(open) {
    toggle.setAttribute('aria-expanded', String(open));
  }

  const buttons = headings.map((heading, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = heading.textContent.trim();
    button.style.setProperty('--depth', Math.min(levels[index] - base, 3));
    heading.tabIndex = -1;
    button.onclick = () => {
      expand(false);
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start', behavior: 'instant' });
    };
    item.append(button);
    list.append(item);
    return button;
  });

  if (headings.length) {
    root.querySelector('.container').classList.add('container--wide');
    toc.hidden = false;
    toggle.onclick = () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      expand(open);
      if (open) revealActive();
    };
    toc.onkeydown = event => {
      if (event.key === 'Escape' && toggle.offsetHeight) {
        expand(false);
        toggle.focus();
      }
    };
  }

  let active = -1;
  function revealActive() {
    const current = buttons[active];
    if (!current || !list.clientHeight) return;
    const offset = current.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + current.offsetHeight > list.clientHeight) {
      list.scrollTop += offset - list.clientHeight / 3;
    }
  }

  let frame = 0;
  function update() {
    frame = 0;
    if (!root.isConnected) return;
    const top = header.offsetHeight;
    const bottom = player?.classList.contains('is-visible') ? player.offsetHeight : 0;
    const rect = body.getBoundingClientRect();
    const start = top + toggle.offsetHeight + 24;
    const distance = rect.height - (innerHeight - bottom - start);
    const ratio = distance > 0 ? (start - rect.top) / distance : Number(rect.bottom <= innerHeight - bottom);
    const value = Math.min(1, Math.max(0, ratio));
    const index = headings.findLastIndex(heading => heading.getBoundingClientRect().top <= start + 2);

    root.style.setProperty('--header-height', top + 'px');
    root.style.setProperty('--player-height', bottom + 'px');
    progress.style.transform = `scaleX(${value})`;
    progress.setAttribute('aria-valuenow', Math.round(value * 100));
    if (index !== active) {
      buttons[active]?.removeAttribute('aria-current');
      active = index;
      buttons[active]?.setAttribute('aria-current', 'location');
      revealActive();
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  const resize = new ResizeObserver(schedule);
  for (const element of [body, header, root, player]) {
    if (element) resize.observe(element);
  }
  const visibility = new MutationObserver(schedule);
  if (player) visibility.observe(player, { attributes: true, attributeFilter: ['class'] });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
  });
  update();
}
