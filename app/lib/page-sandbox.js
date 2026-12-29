// Loads the page script the server sends into a sandbox with a stand-in DOM.
// The server uses it to score a release with the same graders the Evaluation Lab shows; the tests use it too.
import vm from 'node:vm';
export function loadPage(html) {
  const element = () => new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : (t[k] = k === 'length' ? 0 : element())),
    set: (t, k, v) => { t[k] = v; return true; },
    apply: () => element(), construct: () => element(),
  });
  const kept = new Map();
  const localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  const ctx = vm.createContext({ console, performance, URLSearchParams, URL, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, fetch: () => new Promise(() => {}), document: element(), localStorage, location: { search: '', href: '' }, history: element(), navigator: { language: 'en' }, EventSource: function () { return element(); }, MutationObserver: function () { return element(); }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), scrollTo() {} });
  ctx.window = ctx;
  for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(js, ctx);
  return ctx;
}
