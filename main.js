const GUEST = (new URLSearchParams(location.search).get('to') || '').trim().slice(0, 20);

import { startArt } from './motion.js';
const $ = (selector) => document.querySelector(selector);
const pages = [...document.querySelectorAll('main section')];
const links = [...document.querySelectorAll('nav a')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width:820px) and (orientation:portrait), (max-width:600px)');
let offsets,
  active = -1,
  height,
  art,
  position = 0;
function measure() {
  offsets = pages.map((p) => p.offsetTop);
  height = innerHeight;
  art?.resize(narrow.matches);
  readPosition();
}
function readPosition() {
  const y = Math.max(0, scrollY);
  let i = 0;
  while (i < pages.length - 1 && y >= offsets[i + 1]) i++;
  const next = offsets[i + 1];
  position = next ? i + Math.max(0, 1 - (next - y) / height) : i;
  const index = Math.round(position);
  if (index !== active) {
    active = index;
    document.body.dataset.scene = active;
    links.forEach((link, n) => {
      if (n === active) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
  }
  art?.move(position);
}
function go(i) {
  const target = pages[i];
  if (!target) return;
  target.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
}
document.querySelectorAll('a[href^="#"]').forEach((link) => {
  link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(pages.indexOf($(link.hash)));
  });
});
addEventListener('scroll', readPosition, { passive: true });
addEventListener('resize', measure, { passive: true });
new ResizeObserver(measure).observe($('main'));
measure();
// 捲動吸附通常要滑過半屏。補上短滑手勢，讓單手也能翻頁；
// 捏合縮放、鍵盤輸入、比視窗高的內容和已經翻頁的長滑都交回瀏覽器。
// 樓層指引開啟時，翻頁手勢與鍵盤都交還給對話框。
const guide = $('#guide');
// 手扶梯側視：梯級沿著「平、斜、平」的軌道往左上走，
// 每一階的高度取自軌道，所以接近上下平台時階差會自己縮小到零。
const STEP = 38;
const track = (x) => {
  const t = Math.max(0, Math.min(1, (x - 706) / 144));
  return 420 + 72 * t * t * (3 - 2 * t);
};
function escalator(phase) {
  let d = '';
  for (let x = 650 - phase * STEP; x < 900; x += STEP)
    d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${track(x).toFixed(1)}H${(x + STEP).toFixed(1)}`;
  $('#stairs').setAttribute('d', d);
}
escalator(0);
let riding;
function ride(now) {
  escalator((now / 1000) % 1);
  riding = guide.open && !reduced.matches ? requestAnimationFrame(ride) : 0;
}
guide.addEventListener('close', () => cancelAnimationFrame(riding));
$('#guide-open').addEventListener('click', () => {
  guide.showModal();
  if (!reduced.matches) riding = requestAnimationFrame(ride);
});
$('#guide-close').addEventListener('click', () => guide.close());
guide.addEventListener('click', (e) => e.target === guide && guide.close());
let swipe;
addEventListener(
  'touchstart',
  (e) => {
    swipe = null;
    if (
      e.touches.length !== 1 ||
      guide.open ||
      window.visualViewport?.scale > 1 ||
      Math.abs(position - active) > 0.06 ||
      pages[active].offsetHeight > height + 2
    )
      return;
    const { clientX: x, clientY: y } = e.touches[0];
    swipe = { x, y, from: active };
  },
  { passive: true },
);
addEventListener(
  'touchend',
  (e) => {
    if (!swipe || e.touches.length) return;
    const { x, y, from } = swipe;
    swipe = null;
    const { clientX, clientY } = e.changedTouches[0];
    const travel = y - clientY;
    if (Math.abs(travel) < 48 || Math.abs(travel) < 1.45 * Math.abs(x - clientX)) return;
    const to = from + Math.sign(travel);
    if (active === from) requestAnimationFrame(() => go(to));
  },
  { passive: true },
);
addEventListener(
  'touchcancel',
  () => {
    swipe = null;
  },
  { passive: true },
);
// 觸控與滾輪走瀏覽器的原生捲動。桌機也能直接拖曳信封。
const open = $('#open');
let dragY = null;
open.addEventListener('dragstart', (e) => e.preventDefault());
open.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  dragY = e.clientY;
  open.setPointerCapture(e.pointerId);
});
open.addEventListener('pointermove', (e) => {
  if (dragY !== null) art?.lift(Math.max(0, Math.min(1, (dragY - e.clientY) / 150)));
});
open.addEventListener('lostpointercapture', () => {
  dragY = null;
  art?.lift(0);
});
addEventListener('keydown', (e) => {
  if (
    guide.open ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.target.closest('input,button,textarea,select,[contenteditable]')
  )
    return;
  if (['ArrowDown', 'PageDown', 'ArrowUp', 'PageUp', ' '].includes(e.key)) {
    const dir = e.key.includes('Up') || e.shiftKey ? -1 : 1;
    if (pages[active].offsetHeight > height + 2) return;
    e.preventDefault();
    if (!e.repeat) go(active + dir);
  }
});

if (GUEST) {
  $('.guest').textContent = GUEST + '，您好';
  $('.guest').hidden = false;
}

const loader = $('#loader');
let shown = 0;
function progress(ratio) {
  shown = Math.max(shown, Math.round(ratio * 100));
  loader.firstElementChild.textContent = shown;
}
startArt($('#art'), pages, reduced, progress)
  .then((controller) => {
    art = controller;
    measure();
    progress(1);
  })
  .catch((err) => console.error('粒子載入失敗', err))
  .finally(() => {
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 700);
  });
