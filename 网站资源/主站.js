const escapeHTML = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const groups = ['建寺与庙市', '寺院与市场', '大厦与文物', '街区更新'];
let timelineGroup = '全部';
let currentDim = '2d';

function renderTimeline() {
  document.getElementById('timelineList').innerHTML = groups
    .filter(g => timelineGroup === '全部' || timelineGroup === g)
    .map(g => `<section class="timeline-group"><h2>${escapeHTML(g)}</h2><div class="timeline-events">${SITE_DATA.events
      .filter(e => e.group === g)
      .map(e => `<article class="event"><div class="event-date">${escapeHTML(e.date)}</div><div><h3>${escapeHTML(e.title)}</h3><p>${escapeHTML(e.body)}</p></div></article>`)
      .join('')}</div></section>`)
    .join('');
}

for (const name of ['全部', ...groups]) {
  const b = document.createElement('button');
  b.className = 'chip' + (name === '全部' ? ' active' : '');
  b.textContent = name;
  b.setAttribute('aria-pressed', String(name === '全部'));
  b.onclick = () => {
    timelineGroup = name;
    document.querySelectorAll('#timelineFilters button').forEach(x => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-pressed', String(x === b));
    });
    renderTimeline();
  };
  document.getElementById('timelineFilters').append(b);
}
renderTimeline();

function setDim(dim) {
  currentDim = dim === '3d' ? '3d' : '2d';
  const f2 = document.getElementById('frame2d');
  const f3 = document.getElementById('frame3d');
  if (currentDim === '2d' && !f2.getAttribute('src')) f2.src = '网站资源/古今地图.html';
  if (currentDim === '3d' && !f3.getAttribute('src')) f3.src = '3d/index.html';
  f2.classList.toggle('active', currentDim === '2d');
  f3.classList.toggle('active', currentDim === '3d');
  document.querySelectorAll('#dimSwitch button').forEach(btn => {
    const active = btn.dataset.dim === currentDim;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

document.querySelectorAll('#dimSwitch button').forEach(btn => {
  btn.onclick = () => {
    setDim(btn.dataset.dim);
    if ((location.hash.slice(1) || 'space').split('?')[0] !== 'space') {
      location.hash = `#space?mode=${btn.dataset.dim}`;
    }
  };
});

function route() {
  const [raw, query = ''] = (location.hash.slice(1) || 'space').split('?');
  const view = raw === 'map' ? 'space' : (['space', 'overview', 'timeline'].includes(raw) ? raw : 'space');
  document.querySelectorAll('.view').forEach(el => { el.hidden = el.id !== view; });
  document.querySelectorAll('[data-view]').forEach(a => {
    const active = a.dataset.view === view;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.getElementById('dimSwitch').style.display = view === 'space' ? 'inline-flex' : 'none';
  document.title = '隆福寺｜' + ({ space: '古今空间探索', overview: '寺院、庙市与街区', timeline: '沿革时间表' }[view]);
  if (view === 'space') {
    const qMode = new URLSearchParams(query).get('mode');
    setDim(qMode === '3d' ? '3d' : (qMode === '2d' ? '2d' : currentDim));
  } else {
    window.scrollTo(0, 0);
  }
}

window.addEventListener('hashchange', route);
route();
