const home = { worker: 'worker-tasks', office: 'office-inbox' };
const drafts = new Map();
export const previewStorage = {
  getItem: key => drafts.get(key) ?? null,
  setItem: (key, value) => drafts.set(key, value),
  removeItem: key => drafts.delete(key),
};
const read = () => new URLSearchParams(window.location.hash.slice(1));
const write = (method, value) => {
  const url = new URL(value, previewRoute.href);
  const params = url.searchParams;
  params.set('preview', getPreviewRole());
  window.history[method](null, '', '#' + params);
};

export function getPreviewRole() {
  const params = read();
  const role = params.get('preview') || window.location.hash.slice(1);
  return Object.hasOwn(home, role) || role === 'research' ? role : 'worker';
}

export function selectPreviewRole(role) {
  const params = new URLSearchParams({ preview: role, lang: 'zh-HK' });
  if (home[role]) params.set('screen', home[role]);
  window.history.replaceState(null, '', '#' + params);
}

export const previewRoute = {
  get search() { return '?' + read(); },
  get href() { return 'https://offline.invalid/' + this.search; },
  assign() { window.location.hash = 'research'; },
  pushState(_state, _title, value) { write('pushState', value); },
  replaceState(_state, _title, value) { write('replaceState', value); },
};
