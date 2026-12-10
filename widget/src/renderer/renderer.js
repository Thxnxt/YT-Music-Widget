const { formatTime, interpolate, progressFraction } = window.Progress;

const { createMarquee } = window.Marquee;

const els = {
  title: document.getElementById('title'),
  artist: document.getElementById('artist'),
  elapsed: document.getElementById('elapsed'),
  total: document.getElementById('total'),
  fill: document.getElementById('fill'),
  imgs: ['cover', 'panelBlur', 'barBlur'].map((id) => document.getElementById(id)),
};

function marqueeFor(box) {
  return createMarquee({ boxEl: box, trackEl: box.querySelector('.marquee-track') });
}
const titleMarquee = marqueeFor(els.title);
const artistMarquee = marqueeFor(els.artist);

// Inter loads lazily; widths measured with the fallback font are wrong, so measure again once it is in.
function remeasureMarquees() {
  titleMarquee.remeasure();
  artistMarquee.remeasure();
}
if (document.fonts) {
  document.fonts.addEventListener('loadingdone', remeasureMarquees);
  Promise.all([document.fonts.load('700 21px Inter'), document.fonts.load('600 15px Inter')])
    .then(remeasureMarquees)
    .catch(() => {});
}

let track = null;
let moving = false;

function setCover(url) {
  for (const img of els.imgs) {
    if (url) img.src = url;
    else img.removeAttribute('src');
  }
}

// Only touch the page when something actually changed; a paused track then costs nothing to redraw.
const shown = { elapsed: null, total: null, width: null };
function setIfChanged(key, value, write) {
  if (shown[key] === value) return;
  shown[key] = value;
  write(value);
}

function tick() {
  if (!track) return;
  const elapsed = interpolate(track, Date.now());
  setIfChanged('elapsed', formatTime(elapsed), (v) => { els.elapsed.textContent = v; });
  setIfChanged('total', formatTime(track.duration), (v) => { els.total.textContent = v; });
  setIfChanged('width', `${(progressFraction(elapsed, track.duration) * 100).toFixed(2)}%`, (v) => { els.fill.style.width = v; });
}

function reportDisplay() {
  if (!track) return;
  window.widget.reportDisplay({ title: track.title, elapsed: els.elapsed.textContent, duration: els.total.textContent });
}

const ACCENT_PROPS = ['--info-bg', '--timing-bg', '--accent-light'];

function applyAccent(rgb) {
  const style = document.documentElement.style;
  const vars = rgb ? window.Accent.accentVars(rgb) : {};
  for (const name of ACCENT_PROPS) {
    if (vars[name]) style.setProperty(name, vars[name]);
    else style.removeProperty(name);
  }
}

function render() {
  if (!track) {
    document.body.classList.remove('playing');
    // in move mode the card is shown even with no music so it can be placed
    titleMarquee.setText(moving ? 'Drag to move' : '');
    artistMarquee.setText(moving ? 'ลากเพื่อย้ายตำแหน่ง' : '');
    setIfChanged('elapsed', formatTime(0), (v) => { els.elapsed.textContent = v; });
    setIfChanged('total', formatTime(0), (v) => { els.total.textContent = v; });
    setIfChanged('width', '0%', (v) => { els.fill.style.width = v; });
    setCover('');
    return;
  }
  titleMarquee.setText(track.title);
  artistMarquee.setText(track.artist);
  setCover(track.cover);
  document.body.classList.toggle('playing', track.playing);
  titleMarquee.setPaused(!track.playing);
  artistMarquee.setPaused(!track.playing);
  tick();
  reportDisplay();
}

window.widget.onTrack((t) => {
  track = t;
  render();
});

window.widget.onHover((hovered) => document.body.classList.toggle('hover', hovered));
window.widget.onAccent(applyAccent);
window.widget.onHoverOpacity((v) => {
  if (v >= 0.1 && v <= 1) document.documentElement.style.setProperty('--hover-opacity', String(v));
});
window.widget.onMoveMode((on) => {
  moving = on;
  document.body.classList.toggle('moving', on);
  render();
});
window.widget.onControls((on) => document.body.classList.toggle('with-controls', on));
document.getElementById('controls').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-a]');
  if (b && !moving) window.widget.control(b.dataset.a);
});
document.addEventListener('mousedown', (e) => {
  if (moving && e.button === 0) window.widget.dragStart();
});
window.addEventListener('mouseup', () => {
  if (moving) window.widget.dragEnd();
});

setInterval(tick, 500);
setInterval(reportDisplay, 2000);
