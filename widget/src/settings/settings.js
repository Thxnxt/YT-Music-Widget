(function () {
  const api = window.settingsApi;
  const { t: tr } = window.YtmStrings;
  const $ = (id) => document.getElementById(id);

  let state = null;
  let lang = 'en';
  let notice = null; // { key, vars, tone } shown under the Discord section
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
  // A slider shows its value next to it; while it is being dragged the window does not overwrite it.
  const dragging = new Set();
  const fmt = {};
  function paintSlider(id) {
    const el = $(id);
    const pct = ((Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100;
    el.style.setProperty('--p', `${pct}%`);
    $(`${id}Out`).textContent = fmt[id](Number(el.value));
  }
  function setSlider(id, value, format) {
    fmt[id] = format;
    if (!dragging.has(id)) $(id).value = String(value);
    paintSlider(id);
  }
  function bindSlider(id, toSetting) {
    const el = $(id);
    let timer = null;
    const send = () => { timer = null; api.set(id, toSetting(Number(el.value))); };
    el.addEventListener('pointerdown', () => dragging.add(id));
    el.addEventListener('input', () => {
      paintSlider(id);
      if (id === 'hoverOpacity') toPreview('hoverOpacity', Number(el.value) / 100);
      if (!timer) timer = setTimeout(send, 60); // at most about 16 saves a second while dragging
    });
    el.addEventListener('change', () => { clearTimeout(timer); send(); dragging.delete(id); });
    el.addEventListener('pointerup', () => dragging.delete(id));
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
    else ver = chip(t(u.status === 'unsupported' ? 'chipVersion' : 'chipUpToDate', { v: st.version }), 'idle');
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
    setSlider('size', s.size, (v) => `${v}%`);
    setSlider('hoverOpacity', Math.round(s.hoverOpacity * 100), (v) => `${v}%`);
    setSwitch('autoStart', s.autoStart);
    setSwitch('discord', s.discord);
    setSwitch('autoUpdate', s.autoUpdate);
    setSwitch('controls', s.controls);
    $('autoStart').disabled = !state.status.installed;
    renderDiscord(s);
    renderChips(state.status);
    renderUpdates(state.status);

    layoutPreview();
    toPreview('hoverOpacity', s.hoverOpacity);
    toPreview('controls', s.controls);
  }

  // The preview card fills the whole frame: it is the real 540 x 80 card scaled to the frame's width.
  function layoutPreview() {
    if (!state) return;
    const k = Math.max(0.3, stage.clientWidth / 540);
    preview.style.transform = `scale(${k})`;
    $('stageInner').style.width = `${540 * k}px`;
    $('stageInner').style.height = `${80 * k}px`;
    $('stageInner').style.borderRadius = `${14 * k}px`;
  }
  new ResizeObserver(layoutPreview).observe(stage);

  function apply(next) {
    state = next;
    render();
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
  $('corner').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) api.set('corner', b.dataset.v);
  });
  bindSlider('size', (v) => v);
  bindSlider('hoverOpacity', (v) => v / 100);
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
