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

function setCover(url) {
  for (const img of els.imgs) {
    if (url) img.src = url;
    else img.removeAttribute('src');
  }
}

function tick() {
  if (!track) return;
  const elapsed = interpolate(track, Date.now());
  els.elapsed.textContent = formatTime(elapsed);
  els.total.textContent = formatTime(track.duration);
  els.fill.style.width = `${(progressFraction(elapsed, track.duration) * 100).toFixed(2)}%`;
}

function reportDisplay() {
  if (!track) return;
  window.widget.reportDisplay({ title: track.title, elapsed: els.elapsed.textContent, duration: els.total.textContent });
}

function render() {
  if (!track) {
    document.body.classList.remove('playing');
    titleMarquee.setText('');
    artistMarquee.setText('');
    setCover('');
    return;
  }
  titleMarquee.setText(track.title);
  artistMarquee.setText(track.artist);
  setCover(track.cover);
  document.body.classList.toggle('playing', track.playing);
  tick();
  reportDisplay();
}

window.widget.onTrack((t) => {
  track = t;
  render();
});

window.widget.onHover((hovered) => document.body.classList.toggle('hover', hovered));

setInterval(tick, 500);
setInterval(reportDisplay, 2000);
