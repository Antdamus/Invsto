import {money} from './shipment-watch-money.mjs?v=20261206-reconcile';

const eastern = options => new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', ...options});
const day = eastern({month:'short', day:'numeric'});
const time = eastern({hour:'numeric', minute:'2-digit'});
const exact = eastern({month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit', timeZoneName:'short'});
const axisMoney = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', notation:'compact', maximumFractionDigits:2});

// Use round dollar intervals, with a minimum step of one cent for small holds.
function dollarScale(cents) {
  const unit = 10 ** Math.floor(Math.log10(cents / 4));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].find(n => n * unit * 4 >= cents) * unit);
  const ticks = Math.ceil(cents / step);
  return Array.from({length:ticks + 1}, (_, i) => i * step);
}

export function renderWaitingTimeline(card, {waitingHeld, generatedAt}, selectedAt) {
  const points = waitingHeld.timeline;
  if (!points.length) {
    const empty = document.createElement('small');
    empty.className = 'hold-timeline-empty';
    empty.textContent = 'The 48-hour release graph will appear when a verified held order is within 48 hours of delivery and has no open issues.';
    card.querySelector('[data-held-view]').before(empty);
    return;
  }
  const last = points.at(-1);
  const start = points.length === 1 ? Date.parse(generatedAt) : points[0].at;
  const scale = dollarScale(last.cents);
  const x = at => 100 * (at - start) / (last.at - start);
  const y = cents => 100 * (1 - cents / scale.at(-1));
  const path = 'M0 100' + points.map(p => `H${x(p.at)}V${y(p.cents)}`).join('');
  // Label actual cutoffs spaced far enough apart to fit a phone screen.
  const ticks = [start, last.at];
  for (const target of [33, 67]) {
    const near = points.filter(p => ticks.every(at => Math.abs(x(p.at) - x(at)) >= 27));
    if (!near.length) break;
    ticks.push(near.reduce((a,b) => Math.abs(x(a.at) - target) < Math.abs(x(b.at) - target) ? a : b).at);
  }
  const figure = document.createElement('figure');
  figure.className = 'hold-timeline';
  figure.innerHTML = `
    <figcaption>Cumulative funds at 48 hours <span>Eastern time</span></figcaption>
    <div class="hold-plot" aria-hidden="true">
      ${scale.map(c => `<span class="hold-grid" style="top:${y(c)}%"><span>${axisMoney.format(c/100)}</span></span>`).join('')}
      ${ticks.sort((a,b)=>a-b).map(at => `<span class="hold-tick" data-at="${at}" style="left:${x(at)}%"><b>${day.format(at)}</b>${time.format(at)}</span>`).join('')}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="${path}V100Z" fill="#d9eee2" fill-opacity=".76"/>
        <path d="${path}" fill="none" stroke="#1c6649" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <span class="hold-marker"></span>
    </div>
    <div class="hold-readout">
      <button type="button" aria-label="Previous 48-hour time">‹</button>
      <output></output>
      <button type="button" aria-label="Next 48-hour time">›</button>
    </div>
    <small>${points.length > 1 ? 'Tap or drag to see totals. ' : ''}Orders with open issues are excluded. Actual release times may vary.</small>`;
  card.querySelector('[data-held-view]').before(figure);
  const plot = figure.querySelector('.hold-plot');
  const marker = figure.querySelector('.hold-marker');
  const output = figure.querySelector('output');
  const [prev, next] = figure.querySelectorAll('button');
  let current;
  function show(index) {
    if (index === current) return;
    current = index;
    const p = points[index];
    figure.dataset.selectedAt = p === last ? '' : p.at;
    marker.style.left = x(p.at) + '%';
    marker.style.top = y(p.cents) + '%';
    output.innerHTML = `<b>${money(p.cents/100)}</b> · ${p.orders.toLocaleString()} ${p.orders === 1 ? 'order' : 'orders'}
      <span>By ${exact.format(p.at)}</span>`;
    prev.disabled = index === 0;
    next.disabled = index === points.length - 1;
  }
  const previous = points.findIndex(p => p.at === Number(selectedAt));
  show(previous < 0 ? points.length - 1 : previous);
  if (points.length === 1) {
    prev.hidden = next.hidden = true;
    return;
  }
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  function select(event) {
    const bounds = plot.getBoundingClientRect();
    const tick = event.target.closest('[data-at]');
    const at = tick ? Number(tick.dataset.at) : event.clientX >= bounds.right - 5 ? last.at
      : start + (last.at - start) * (event.clientX - bounds.left) / bounds.width;
    // On a flat portion show only the amount that has reached 48 hours by then.
    const index = points.findLastIndex(p => p.at <= at);
    show(Math.max(0, index));
  }
  plot.onpointerdown = event => {
    plot.setPointerCapture(event.pointerId);
    select(event);
  };
  plot.onpointermove = event => {
    if (plot.hasPointerCapture(event.pointerId)) select(event);
  };
}
