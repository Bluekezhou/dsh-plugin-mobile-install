window.__ModuleLoader__.load({
  id: 'dsh-plugin-mobile-install',
  factory(require) {
    const { createElement: h } = require('react');
    const ns = 'mobile-install';
    const copy = {
      zh: {
        title: '安装为应用', button: '安装 DSH', ready: '从主屏幕或应用列表打开 DSH，无需每次输入网址。',
        installed: 'DSH 已安装。', waiting: '请在浏览器弹出的窗口中确认安装。',
        accepted: '已接受安装请求。请在主屏幕或应用列表查看 DSH。', dismissed: '已取消，未作更改。', failed: '未能打开安装窗口。',
        ios: '在 Safari 中打开此页，轻点“分享” → “添加到主屏幕” → “添加”。若有“作为 Web App 打开”选项，请保持开启。',
        insecure: '这是普通 HTTP 地址，浏览器不会弹出安装窗口。可在浏览器菜单尝试“添加到主屏幕”创建快捷方式。要安装为应用，请使用手机信任的 HTTPS 地址。',
        android: '打开浏览器菜单（⋮），选择“安装应用”或“添加到主屏幕”。',
        desktop: '查看地址栏的安装图标，或从浏览器菜单中选择安装此页面。',
        generic: '在浏览器菜单中查找“安装应用”或“添加到主屏幕”。如果没有该选项，可以先收藏此页。',
      },
      en: {
        title: 'Install as an app', button: 'Install DSH', ready: 'Open DSH from your home screen or app list without typing the address again.',
        installed: 'DSH is installed.', waiting: 'Confirm installation in the browser prompt.',
        accepted: 'Installation accepted. Look for DSH on your home screen or in your app list.', dismissed: 'Installation canceled. No changes were made.', failed: 'The browser could not open the install prompt.',
        ios: 'Open this page in Safari. Tap Share → Add to Home Screen → Add. If you see Open as Web App, leave it on.',
        insecure: 'This is a plain HTTP address, so the browser will not show an install prompt. Try Add to Home Screen in the browser menu to create a shortcut. To install DSH as an app, open an HTTPS address your phone trusts.',
        android: 'Open the browser menu (⋮) and choose Install app or Add to Home screen.',
        desktop: 'Look for the install icon in the address bar or the option to install this page in the browser menu.',
        generic: 'Look for Install app or Add to Home Screen in your browser menu. If neither is available, bookmark this page.',
      },
    };

    function guidance(win) {
      const { userAgent: ua = '', maxTouchPoints } = win.navigator;
      if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (maxTouchPoints > 1 || /Touch/i.test(ua)))) return 'ios';
      if (win.isSecureContext === false) return 'insecure';
      if (/Android/i.test(ua)) return 'android';
      if (/Chrome\//i.test(ua) && !/Mobile/i.test(ua)) return 'desktop';
      return 'generic';
    }

    function capture(win) {
      const media = win.matchMedia?.('(display-mode: standalone)');
      const listeners = new Set();
      let installed = false, held = null, disposed = false, outcome = '', busy = false;
      const standalone = () => installed || media?.matches || win.navigator.standalone === true;
      function state() {
        if (standalone()) return { mode: 'installed', notice: '' };
        if (busy) return { mode: 'waiting', notice: '' };
        if (held) return { mode: 'ready', notice: '' };
        return { mode: guidance(win), notice: outcome };
      }
      let snapshot = state();
      function publish() {
        if (disposed) return;
        const next = state();
        if (next.mode === snapshot.mode && next.notice === snapshot.notice) return;
        snapshot = next;
        for (const notify of listeners) notify();
      }
      function onPrompt(ev) {
        if (standalone() || typeof ev.prompt !== 'function' || typeof ev.userChoice?.then !== 'function') return;
        ev.preventDefault();
        held = ev;
        outcome = '';
        publish();
      }
      function onInstalled() { installed = true; held = null; publish(); }
      win.addEventListener('beforeinstallprompt', onPrompt);
      win.addEventListener('appinstalled', onInstalled);
      media?.addEventListener?.('change', publish);
      return {
        hooks: { installState: { getSnapshot: () => snapshot, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } } },
        async install() {
          if (disposed || standalone() || busy || !held) return;
          const ev = held;
          held = null;
          busy = true;
          publish();
          try {
            // Call prompt synchronously, while the click still carries user activation.
            const [, choice] = await Promise.all([ev.prompt(), ev.userChoice]);
            outcome = choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
          } catch { outcome = 'failed'; }
          finally { busy = false; publish(); }
        },
        dispose() {
          disposed = true; held = null; listeners.clear();
          win.removeEventListener('beforeinstallprompt', onPrompt);
          win.removeEventListener('appinstalled', onInstalled);
          media?.removeEventListener?.('change', publish);
        },
      };
    }

    // Same typography as the native General rows (FontSizeRow / DesktopChannelRow): a 14/22
    // title, a 12/18 label-tertiary description, and the user's font family via the theme's
    // --dsw-font-* tokens; the button inherits it like every native settings control.
    const styles = {
      row: { padding: '16px 0', overflowWrap: 'anywhere', color: 'var(--dsw-alias-label-primary)', font: 'var(--dsw-font-s-14)' },
      title: { font: 'var(--dsw-font-s-14)', margin: 0 },
      description: { color: 'var(--dsw-alias-label-tertiary)', font: 'var(--dsw-font-xxs-12)', margin: '4px 0 0' },
      button: { minHeight: 44, marginTop: 8, padding: '0 14px', border: '1px solid currentColor', borderRadius: 8, color: 'inherit', background: 'transparent', font: 'inherit', cursor: 'pointer' },
    };
    function InstallRow({ t, useInstallState, install }) {
      const { mode, notice } = useInstallState(s => s);
      return h('section', { style: styles.row, 'aria-label': t('title') },
        h('h3', { style: styles.title }, t('title')),
        h('div', { role: 'status', style: styles.description }, notice && h('div', null, t(notice)), (!notice || notice === 'failed') && t(mode)),
        mode === 'ready' && h('button', { type: 'button', style: styles.button, onClick: install }, t('button')));
    }
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, copy));
        let controller;
        ctx.effect(() => { controller = capture(window); return controller.dispose; });
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item', id: 'mobile-install', order: 85, locale: ns,
          inject: () => ({ hooks: controller.hooks, install: controller.install }),
        }, InstallRow));
      },
    };
  },
});
