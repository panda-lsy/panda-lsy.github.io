export function createPagination({ page, totalPages, onChange, label = '文章翻页' }) {
  const nav = document.createElement('nav');
  nav.className = 'pagination';
  nav.setAttribute('aria-label', label);

  nav.innerHTML = `
    <button class="pagination__btn" data-action="prev" ${page <= 1 ? 'disabled' : ''}>
      <span class="pagination__arrow">&larr;</span> 上一页
    </button>
    <span class="pagination__info">${page} / ${totalPages}</span>
    <button class="pagination__btn" data-action="next" ${page >= totalPages ? 'disabled' : ''}>
      下一页 <span class="pagination__arrow">&rarr;</span>
    </button>
  `;

  nav.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]');
    if (btn && !btn.disabled) onChange(page + (btn.dataset.action === 'next' ? 1 : -1));
  });

  return nav;
}
