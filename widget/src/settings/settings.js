(function () {
  const api = window.settingsApi;
  const { t: tr } = window.YtmStrings;
  const $ = (id) => document.getElementById(id);

  let state = null;
  let lang = 'en';
  let versions = { status: 'idle', list: [] };
  let notice = null; // { key, vars, tone } shown under the Discord section
  let goingBack = null;
  const preview = $('preview');
  let previewReady = false;
  const queued = [];

  const t = (key, vars) => tr(lang, key, vars);

  function toPreview(channel, value) {
    const msg = { channel, value };
    if (previewReady) preview.contentWindow.postMessage(msg, '*');
    else queued.push(msg);
  }
  window.addEventListener('message', (e) => {
    if (e.source !== preview.contentWindow || !e.data || e.data.channel !== 'preview-ready') return;
    previewReady = true;
    while (queued.length) preview.contentWindow.postMessage(queued.shift(), '*');
  });

  const DEMO = {
    title: 'Love Me', artist: 'JMSN', playing: true, position: 12, duration: 273,
    cover: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a0508"/><stop offset="1" stop-color="#d4141c"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><rect x="92" y="40" width="16" height="120" rx="6" fill="#050505"/></svg>'),
  };
  let realTrack = null;
  const showTrack = () => toPreview('track', realTrack ? { ...realTrack, receivedAt: Date.now() } : { ...DEMO, receivedAt: Date.now() });

  api.onPreview((m) => {
    if (m.channel === 'track') { realTrack = m.value; showTrack(); }
    else if (m.channel === 'accent') toPreview('accent', m.value);
  });
  // The demo card keeps its clock moving
  setInterval(() => { if (!realTrack) showTrack(); }, 20000);

  const stage = $('stage');
  stage.addEventListener('mouseenter', () => toPreview('hover', true));
  stage.addEventListener('mouseleave', () => toPreview('hover', false));

  function effectiveTheme(s) {
    if (s.theme === 'dark' || s.theme === 'light') return s.theme;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  function setPressed(groupId, value) {
    for (const b of $(groupId).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(value)));
  }
  const setSwitch = (id, on) => $(id).setAttribute('aria-checked', String(Boolean(on)));

  function chip(text, tone) {
    const li = document.createElement('li');
    li.className = `chip ${tone}`;
    li.textContent = text;
    return li;
  }

  function renderChips(st) {
    const ext = { ok: ['chipExtOk', 'good'], no: ['chipExtNo', 'warn'], old: ['chipExtOld', 'warn'], rejected: ['chipExtRejected', 'bad'] }[st.extension];
    const dis = { showing: ['chipDiscordShowing', 'good'], ready: ['chipDiscordReady', 'good'], off: ['chipDiscordOff', 'idle'], problem: ['chipDiscordProblem', 'bad'] }[st.discord];
    const u = st.update;
    let ver;
    if (u.status === 'ready') ver = chip(t('chipUpdateReady', { v: u.version }), 'warn');
    else if (u.status === 'downloading') ver = chip(t('chipUpdateDownloading', { v: u.version }), 'warn');
    else ver = chip(t(u.status === 'unsupported' || st.blockedVersion ? 'chipVersion' : 'chipUpToDate', { v: st.version }), 'idle');
    $('chips').replaceChildren(chip(t(ext[0]), ext[1]), chip(t(dis[0]), dis[1]), ver);
  }

  function renderUpdates(st) {
    const u = st.update;
    const btn = $('updBtn');
    btn.classList.remove('primary');
    btn.disabled = false;
    let line = t('current', { v: `v${st.version}` });
    if (u.status === 'checking') { line = t('updChecking'); btn.disabled = true; btn.textContent = t('checkUpdates'); }
    else if (u.status === 'downloading') { line = t('updDownloading'); btn.disabled = true; btn.textContent = t('checkUpdates'); }
    else if (u.status === 'unsupported') { line = t('updUnsupported'); btn.disabled = true; btn.textContent = t('checkUpdates'); }
    else if (u.status === 'ready') { btn.textContent = t('restartToUpdate'); btn.classList.add('primary'); }
    else { btn.textContent = t('checkUpdates'); if (u.status === 'error') line = t('updError', { e: u.error || '' }); }
    $('updLine').textContent = line;
    const blocked = $('blockedLine');
    blocked.hidden = !st.blockedVersion;
    blocked.textContent = st.blockedVersion ? t('updBlocked', { v: st.blockedVersion }) : '';
  }

  function renderVersions(st) {
    const ul = $('versions');
    const msg = $('versionsMsg');
    ul.replaceChildren();
    msg.className = 'hint';
    $('older').hidden = true;
    if (!st.canRollback) { msg.textContent = t('versionsUnsupported'); return; }
    if (goingBack) { msg.textContent = t('goBackWorking', { to: `v${goingBack}` }); return; }
    if (versions.status === 'loading' || versions.status === 'idle') { msg.textContent = t('versionsLoading'); return; }
    if (versions.status === 'failed') { msg.textContent = t('versionsFailed'); msg.classList.add('bad'); return; }
    if (versions.error) { msg.textContent = t('goBackFailed', { e: versions.error }); msg.classList.add('bad'); } else {
      msg.textContent = versions.list.length ? t('goBackHint', { v: st.version }) : t('versionsNone');
    }
    $('older').hidden = versions.list.length === 0;
    for (const v of versions.list) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = `v${v.version}`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = t('goBack');
      b.addEventListener('click', () => goBack(v.version));
      li.append(name, b);
      ul.append(li);
    }
  }

  async function loadVersions() {
    versions = { status: 'loading', list: [] };
    if (state) renderVersions(state.status);
    const res = await api.act('listVersions');
    versions = res && res.ok ? { status: 'ok', list: res.versions } : { status: 'failed', list: [] };
    if (state) renderVersions(state.status);
  }

  async function goBack(version) {
    if (!window.confirm(t('goBackConfirm', { to: `v${version}` }))) return;
    goingBack = version;
    renderVersions(state.status);
    const res = await api.act('goBack', version);
    if (!res || !res.ok) {
      goingBack = null;
      versions = { ...versions, error: res && res.error ? res.error : 'unknown' };
      renderVersions(state.status);
    }
  }

  function renderDiscord(s) {
    $('idState').textContent = t(s.hasDiscordId ? 'discordIdSet' : 'discordIdUnset');
    const m = $('discordMsg');
    m.className = 'hint';
    if (notice) { m.textContent = t(notice.key, notice.vars); if (notice.tone) m.classList.add(notice.tone); } else m.textContent = t('discordHelp');
  }

  function render() {
    if (!state) return;
    const s = state.settings;
    lang = s.language;
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = effectiveTheme(s);
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
    document.title = t('title');
    $('langLabel').textContent = lang === 'th' ? 'TH' : 'EN';
    $('langBtn').title = $('langBtn').ariaLabel = t('langButton');
    $('themeBtn').title = $('themeBtn').ariaLabel = t('themeButton');

    setSwitch('visible', s.visible);
    setPressed('corner', s.corner);
    $('moveHint').hidden = !(s.corner === 'custom' && state.status.moving);
    setPressed('size', s.size);
    setPressed('hoverOpacity', s.hoverOpacity);
    setSwitch('autoStart', s.autoStart);
    setSwitch('discord', s.discord);
    setSwitch('autoUpdate', s.autoUpdate);
    setSwitch('controls', s.controls);
    $('autoStart').disabled = !state.status.canRollback;
    renderDiscord(s);
    renderChips(state.status);
    renderUpdates(state.status);
    renderVersions(state.status);

    layoutPreview();
    toPreview('hoverOpacity', s.hoverOpacity);
    toPreview('controls', s.controls);
  }

  // The preview card always fills the stage width (the real card's size is the S/M/L setting).
  function layoutPreview() {
    if (!state) return;
    const full = Math.max(0.3, (stage.clientWidth - 24) / 540);
    const k = full;
    preview.style.transform = `scale(${k})`;
    $('stageInner').style.width = `${540 * k}px`;
    $('stageInner').style.height = `${80 * k}px`;
    preview.style.marginLeft = `${(540 * k - 540) / 2}px`;
    preview.style.marginTop = `${(80 * k - 80) / 2}px`;
  }
  new ResizeObserver(layoutPreview).observe(stage);

  function apply(next) {
    const first = !state;
    state = next;
    render();
    if (first && state.status.canRollback) loadVersions();
  }

  api.onState(apply);
  api.getState().then(apply);
  showTrack();

  for (const id of ['visible', 'autoStart', 'discord', 'autoUpdate', 'controls']) {
    $(id).addEventListener('click', async () => {
      const res = await api.set(id, !state.settings[id]);
      if (id === 'discord' && res && res.needsId) { notice = { key: 'discordNeedsId', tone: 'bad' }; renderDiscord(state.settings); }
    });
  }
  for (const [id, parse] of [['corner', String], ['size', String], ['hoverOpacity', Number]]) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) api.set(id, parse(b.dataset.v));
    });
  }
  $('langBtn').addEventListener('click', () => api.set('language', lang === 'th' ? 'en' : 'th'));
  $('themeBtn').addEventListener('click', () => api.set('theme', effectiveTheme(state.settings) === 'dark' ? 'light' : 'dark'));
  $('pasteId').addEventListener('click', async () => {
    const res = await api.act('pasteDiscordId');
    notice = res && res.ok ? { key: 'discordIdSaved', tone: 'good' } : { key: 'discordIdBad', tone: 'bad' };
    renderDiscord(state.settings);
  });
  $('updBtn').addEventListener('click', () => api.act(state.status.update.status === 'ready' ? 'restartToUpdate' : 'checkUpdates'));
  $('copyToken').addEventListener('click', async () => {
    await api.act('copyToken');
    const b = $('copyToken');
    b.textContent = t('tokenCopied');
    setTimeout(() => { b.textContent = t('copyToken'); }, 1500);
  });
  $('openExt').addEventListener('click', () => api.act('openExtensionFolder'));
  $('saveLog').addEventListener('click', () => api.act('saveDebugLog'));
})();
