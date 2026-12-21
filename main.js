// 留白即為預覽。確認接收位置後才設定，每次送出為一筆 JSON。
const RSVP_ENDPOINT = 'https://script.google.com/macros/s/AKfycbzbT79aIVXsQ9rEmmdtQbYK-Cz7LH9i6LytAX8szN-6cWTP6_j94f8cxloyDp_eFzX0/exec';
const GUEST = (new URLSearchParams(location.search).get('to') || '').trim().slice(0, 20);
const STORE = 'starmaker-rsvp-2027' + (GUEST ? '-' + GUEST : '');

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
let rail = '';
for (let x = 660; x <= 900; x += 8) rail += `${rail ? 'L' : 'M'}${x} ${(track(x + 10) - 46).toFixed(1)}`;
$('#rail').setAttribute('d', rail);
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
      document.documentElement.classList.contains('editing') ||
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

const form = $('#response'),
  fields = form.elements,
  name = fields.namedItem('name');
const receipt = $('#receipt'),
  button = $('.primary'),
  error = $('.error');
if (GUEST) {
  $('.guest').textContent = GUEST + '，您好';
  $('.guest').hidden = false;
  name.value = GUEST;
}
if (RSVP_ENDPOINT) document.querySelectorAll('.preview').forEach((p) => (p.hidden = true));
function saved(data, focus) {
  const yes = data.attend === '出席';
  $('#receipt h3').textContent = data.name + (yes ? '，尾牙見！' : '，謝謝您的回覆。');
  $('#receipt p').textContent = yes ? '1 月 27 日（三）中午 12 點，富錦樹台菜香檳（台北 101）。' : '期待下次有機會再相聚。';
  form.hidden = true;
  receipt.hidden = false;
  if (focus) receipt.focus({ preventScroll: true });
}
function warn(text) {
  error.textContent = text;
  error.hidden = false;
}
name.addEventListener('input', () => {
  error.hidden = true;
  name.removeAttribute('aria-invalid');
});
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (button.disabled) return;
  error.hidden = true;
  const data = {
    name: name.value.trim(),
    attend: fields.attend.value,
    note: fields.note.value.trim(),
    invited_as: GUEST,
    submitted_at: new Date().toISOString(),
  };
  if (!data.name) {
    warn('請填寫姓名。');
    name.setAttribute('aria-invalid', 'true');
    name.focus();
    return;
  }
  button.disabled = true;
  try {
    if (RSVP_ENDPOINT) {
      const res = await fetch(RSVP_ENDPOINT, {
        method: 'POST',
        // Apps Script 不處理預檢請求，用 text/plain 才能直接送達
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error();
    } else {
      localStorage.setItem(STORE, JSON.stringify(data));
    }
    saved(data, true);
  } catch {
    warn(RSVP_ENDPOINT ? '回覆未送達，請稍後再試。' : '無法儲存回覆，請確認瀏覽器允許網站儲存資料。');
  } finally {
    button.disabled = false;
  }
});
$('#edit').addEventListener('click', () => {
  receipt.hidden = true;
  form.hidden = false;
  name.focus({ preventScroll: true });
});
try {
  const data = JSON.parse(localStorage.getItem(STORE));
  if (!RSVP_ENDPOINT && data?.name && (data.invited_as || '') === GUEST) {
    name.value = data.name;
    fields.attend.value = data.attend;
    fields.note.value = data.note || '';
    saved(data, false);
  }
} catch {
  /* 無儲存權限仍可填寫，送出時會提示。 */
}

// 鍵盤升起期間固定版面高度，讓瀏覽器能把游標捲入可見範圍。
let unlock;
form.addEventListener('focusin', (e) => {
  if (!e.target.matches('input[type=text]') || !(narrow.matches || matchMedia('(pointer:coarse)').matches))
    return;
  clearTimeout(unlock);
  const root = document.documentElement;
  root.style.setProperty('--screen', $('#letter').offsetHeight + 'px');
  root.classList.add('editing');
});
form.addEventListener('focusout', () => {
  if (!document.documentElement.classList.contains('editing')) return;
  unlock = setTimeout(() => {
    const root = document.documentElement;
    root.style.removeProperty('--screen');
    root.classList.remove('editing');
    measure();
  }, 380);
});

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
