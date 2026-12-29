const internal = new Set(['post', 'site-config', 'draft']);

export function publicTags(labels = []) {
  const tags = labels.map(label => label.trim()).filter(tag => tag && !internal.has(tag));
  return tags.length ? [...new Set(tags)] : ['未分类'];
}
