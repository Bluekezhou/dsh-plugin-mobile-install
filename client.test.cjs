const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(require.resolve('./client.js'), 'utf8');

function start({ ua = 'Unknown', secure = true, touch = 0, standalone = false, iosStandalone = false } = {}) {
  const window = Object.assign(new EventTarget(), { navigator: { userAgent: ua, maxTouchPoints: touch, standalone: iosStandalone }, isSecureContext: secure });
  const mq = Object.assign(new EventTarget(), { matches: standalone });
  window.matchMedia = q => { assert.equal(q, '(display-mode: standalone)'); return mq; };
  let plugin, mount, row, dict;
  const cleanup = [];
  window.__ModuleLoader__ = { load({ id, factory }) {
    assert.equal(id, 'dsh-plugin-mobile-install');
    plugin = factory(name => { assert.equal(name, 'react'); return {}; });
  } };
  vm.runInNewContext(source, { window });
  plugin.apply({ effect(fn) { cleanup.push(fn()); }, locale: { register(_, copy) { dict = copy; return () => {}; } }, slots: {
    inject(slot, cb) { assert.equal(slot, 'settings.general.item'); mount = cb; },
    register(options) { assert.equal(options.name, 'settings.general.item'); row = options.inject(); },
  } });
  return { window, mq, dict, open() { mount(); }, state() { return row.hooks.installState.getSnapshot(); },
    subscribe(fn) { return row.hooks.installState.subscribe(fn); }, install() { return row.install(); }, dispose() { cleanup.reverse().forEach(fn => fn()); } };
}
function emitPrompt(ui, choice, prompt = () => {}) {
  const ev = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt, userChoice: choice });
  ui.window.dispatchEvent(ev); return ev;
}
for (const [mode, options] of [
  ['ios', { ua: 'iPhone Safari', secure: false }], ['ios', { ua: 'Macintosh Safari', touch: 5 }],
  ['insecure', { ua: 'Android Chrome/99', secure: false }], ['android', { ua: 'Android Chrome/99' }],
  ['desktop', { ua: 'Windows Chrome/99' }], ['generic', {}],
  ['installed', { standalone: true }], ['installed', { iosStandalone: true }],
]) test(`settings guidance: ${mode} ${JSON.stringify(options)}`, () => {
  const ui = start(options); ui.open(); assert.equal(ui.state().mode, mode);
  assert.ok(ui.dict.zh[mode]); assert.ok(ui.dict.en[mode]);
  assert.deepEqual(Object.keys(ui.dict.en).sort(), Object.keys(ui.dict.zh).sort()); ui.dispose();
});
test('captures before Settings opens; prompts on click exactly once; dismissal returns to guidance', async () => {
  const ui = start(); let choose, calls = 0;
  assert.ok(emitPrompt(ui, new Promise(r => { choose = r; }), () => { calls++; }).defaultPrevented);
  ui.open(); assert.equal(ui.state().mode, 'ready'); assert.equal(calls, 0);
  const first = ui.install(); assert.equal(calls, 1); assert.equal(ui.state().mode, 'waiting');
  await ui.install(); choose({ outcome: 'dismissed' }); await first; await ui.install();
  assert.equal(calls, 1); assert.equal(ui.state().mode, 'generic'); assert.equal(ui.state().notice, 'dismissed');
  emitPrompt(ui, Promise.resolve({ outcome: 'accepted' })); await ui.install(); assert.equal(ui.state().notice, 'accepted');
  ui.window.dispatchEvent(new Event('appinstalled')); assert.equal(ui.state().mode, 'installed');
  assert.equal(emitPrompt(ui, Promise.resolve()).defaultPrevented, false); ui.dispose();
});
test('invalid event ignored; thrown prompt or rejected choice yields recoverable feedback', async () => {
  const ui = start(); ui.open(); assert.equal(emitPrompt(ui, {}).defaultPrevented, false);
  for (const [choice, fn] of [[Promise.resolve({}), () => { throw Error(); }], [Promise.reject(Error()), () => {}]]) {
    emitPrompt(ui, choice, fn); await ui.install(); assert.equal(ui.state().notice, 'failed');
  }
  ui.dispose();
});
test('reacts to display mode and appinstalled racing a pending prompt; disposes all listeners', async () => {
  const ui = start(); ui.open(); let count = 0, choose;
  const unsubscribe = ui.subscribe(() => count++);
  ui.mq.matches = true; ui.mq.dispatchEvent(new Event('change')); assert.equal(ui.state().mode, 'installed');
  ui.mq.matches = false; ui.mq.dispatchEvent(new Event('change')); assert.equal(ui.state().mode, 'generic');
  emitPrompt(ui, new Promise(r => { choose = r; })); const task = ui.install();
  ui.window.dispatchEvent(new Event('appinstalled')); choose({ outcome: 'dismissed' }); await task;
  assert.equal(ui.state().mode, 'installed'); assert.equal(ui.state().notice, ''); assert.equal(count, 5);
  unsubscribe(); ui.dispose();
  const fresh = start(); fresh.open(); fresh.dispose();
  assert.equal(emitPrompt(fresh, Promise.resolve({})).defaultPrevented, false);
  fresh.window.dispatchEvent(new Event('appinstalled')); fresh.mq.matches = true; fresh.mq.dispatchEvent(new Event('change'));
  assert.equal(fresh.state().mode, 'generic');
});
test('general row typography matches the native settings rows: 14/22 title, 12/18 tertiary description, inherited family', () => {
  assert.match(source, /row:\s*\{[^}]*font:\s*'var\(--dsw-font-s-14\)'/);
  assert.match(source, /title:\s*\{\s*font:\s*'var\(--dsw-font-s-14\)'/);
  assert.match(source, /description:\s*\{[^}]*font:\s*'var\(--dsw-font-xxs-12\)'/);
  assert.doesNotMatch(source, /fontSize|fontWeight|lineHeight|sans-serif|monospace/);
});
