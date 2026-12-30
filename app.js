// John Boy · ישר? — is the stencil on straight? Camera (or a photo), the body's lines found on the device,
// two taps along the stencil's axis, and how many degrees it is off. Nothing leaves the device.
import { FilesetResolver, PoseLandmarker } from './vendor/vision_bundle.mjs';

const $ = (s) => document.querySelector(s);
const cv = $('#cv'), ctx = cv.getContext('2d'), video = $('#video');
const F = document.createElement('canvas'); // the frozen frame or the photo
const st = {
  mode: 'live',          // live | frozen | photo
  facing: 'environment',
  ref: 'both',           // both (body + floor) | body | level | manual
  body: 'mid',           // mid | sh | hip
  marking: false,
  sA: null, sB: null,    // the stencil's axis, in frame pixels (top and bottom)
  mA: null, mB: null,    // the manual reference line, in frame pixels
  pose: null,            // landmarks in frame pixels, with visibility
  up: null,              // "up" from the device's level, on the screen
  upF: null,             // the level at the moment the frame was frozen
  grid: false, skel: true,
  stream: null, ready: false,
};
window.__ys = st; // for the tests

// ---------- frame and layout ----------
const frameSize = () => (st.mode === 'live' ? [video.videoWidth, video.videoHeight] : [F.width, F.height]);
let R = { x: 0, y: 0, s: 1 }; // frame → screen: x·s + R.x
function layout() {
  const dpr = window.devicePixelRatio || 1, w = innerWidth, h = innerHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const [fw, fh] = frameSize();
  const top = $('header').offsetHeight, bot = $('footer').offsetHeight, ah = h - top - bot;
  if (!fw) { R = { x: 0, y: top, s: 1 }; return; }
  const s = Math.min(w / fw, ah / fh);
  R = { x: (w - fw * s) / 2, y: top + (ah - fh * s) / 2, s };
}
const toS = (p) => [p[0] * R.s + R.x, p[1] * R.s + R.y];
const toF = (x, y) => [(x - R.x) / R.s, (y - R.y) / R.s];

// ---------- camera ----------
async function startCamera() {
  stopCamera();
  try {
    st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: st.facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    video.srcObject = st.stream; await video.play();
    st.mode = 'live'; syncButtons();
  } catch (e) {
    toast('אין גישה למצלמה. אפשר לאשר מצלמה בהגדרות הדפדפן, או לבדוק מתמונה (🖼).', 6000);
  }
}
function stopCamera() { if (st.stream) { st.stream.getTracks().forEach((t) => t.stop()); st.stream = null; } }
function freeze() {
  if (st.mode !== 'live' || !video.videoWidth) return;
  F.width = video.videoWidth; F.height = video.videoHeight; F.getContext('2d').drawImage(video, 0, 0);
  st.upF = st.up; st.mode = 'frozen'; detectNow(F); syncButtons();
}
function unfreeze() { if (!st.stream) { startCamera(); return; } st.mode = 'live'; syncButtons(); }
function syncButtons() {
  $('#freeze').textContent = st.mode === 'live' ? '⏸ הקפאה' : st.mode === 'photo' ? '▶ מצלמה' : '▶ חזרה לחי';
  $('#freeze').classList.toggle('on', st.mode !== 'live');
}

// ---------- the body's lines (MediaPipe Pose, on the device) ----------
let landmarker = null;
async function initPose() {
  try {
    const files = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', import.meta.url).href);
    const make = (delegate) => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: new URL('./models/pose_landmarker_lite.task', import.meta.url).href, delegate }, runningMode: 'IMAGE', numPoses: 1 });
    landmarker = await make('GPU').catch(() => make('CPU'));
    st.ready = true;
    if (st.mode !== 'live') detectNow(F);
  } catch (e) { console.error(e); toast('זיהוי הגוף לא נטען. אפשר עדיין "פלס" או "קו ידני".', 6000); }
}
function detectNow(src) {
  if (!landmarker) return;
  try {
    const [fw, fh] = src === video ? [video.videoWidth, video.videoHeight] : [src.width, src.height];
    const r = landmarker.detect(src);
    const lm = r.landmarks && r.landmarks[0];
    st.pose = lm ? lm.map((p) => ({ p: [p.x * fw, p.y * fh], v: p.visibility ?? 1 })) : null;
  } catch (e) { console.error(e); }
}
let lastDet = 0;
function liveDetect(t) { if (st.mode === 'live' && st.ready && video.videoWidth && t - lastDet > 110) { lastDet = t; detectNow(video); } }

// ---------- the device's level ----------
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  let gx = a.x, gy = a.y; if (isIOS) { gx = -gx; gy = -gy; } // iOS reports the other way round
  // device "up" in device axes (x right, y up), turned to the screen's axes (x right, y down)
  const ang = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * Math.PI / 180;
  const ux = gx * Math.cos(ang) + gy * Math.sin(ang), uy = -gx * Math.sin(ang) + gy * Math.cos(ang);
  const n = Math.hypot(ux, uy); if (n < 2) { st.up = null; return; } // lying flat: no up on the screen
  st.up = [ux / n, -uy / n];
}
let listening = false;
let asked = false;
async function startLevel() {
  if (!listening) { addEventListener('devicemotion', onMotion); listening = true; }
  if (asked) return; asked = true;
  try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') throw 0; } } catch { toast('בלי הרשאה לחיישן התנועה הפלס משתמש בקצה המסך.', 5000); }
}

// ---------- geometry ----------
const pt = (i) => (st.pose && st.pose[i] && st.pose[i].v > 0.4 ? st.pose[i].p : null);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const deg = (v) => Math.atan2(v[1], v[0]) * 180 / Math.PI;
// "Up" for the picture on screen: live → the level now; frozen → the level when it was frozen; a photo has none.
const upNow = () => (st.mode === 'live' ? st.up : st.mode === 'frozen' ? (st.upF || st.up) : null);
const fold = (d) => ((d % 90) + 135) % 90 - 45; // (-45, 45]: parallel or square both count as straight
// The reference line: a point on it and its direction (in frame pixels).
function bodyRef() {
  const ls = pt(11), rs = pt(12), lh = pt(23), rh = pt(24);
  if (st.body === 'mid' && ls && rs && lh && rh) { const a = mid(ls, rs), b = mid(lh, rh); return { p: b, d: sub(a, b), what: 'קו האמצע של הגוף' }; }
  if (st.body === 'sh' && ls && rs) return { p: mid(ls, rs), d: sub(rs, ls), what: 'קו הכתפיים' };
  if (st.body === 'hip' && lh && rh) return { p: mid(lh, rh), d: sub(rh, lh), what: 'קו האגן' };
  return null;
}
function levelRef(strict) {
  const [fw, fh] = frameSize(), u = upNow();
  if (!u && strict) return null;
  const p = st.sA && st.sB ? mid(st.sA, st.sB) : [fw / 2, fh / 2]; // through the stencil, to compare by eye
  return { p, d: u || [0, -1], what: u ? 'הפלס' : st.mode === 'photo' ? 'קצה התמונה (אין פלס בתמונה)' : 'קצה המסך (אין פלס)' };
}
function reference(kind = st.ref) {
  const [fw, fh] = frameSize();
  if (kind === 'manual') { if (!st.mA) { st.mA = [fw / 2, fh * 0.2]; st.mB = [fw / 2, fh * 0.8]; } return { p: st.mA, d: sub(st.mB, st.mA), what: 'הקו הידני' }; }
  if (kind === 'level') return levelRef(false);
  return bodyRef(); // body, and the main line of "both"
}
const off = (ref) => fold(deg(sub(st.sA, st.sB)) - deg(ref.d));
// How far the stencil's axis is from the reference. With "both": the body leads, the floor comes second.
function verdict() {
  if (!st.sA || !st.sB) return null;
  if (st.ref === 'both') {
    const b = bodyRef(), f = levelRef(true);
    if (!b && !f) return { none: true };
    if (!b) return { d: off(f), ref: f, noBody: true };
    const v = { d: off(b), ref: b };
    if (f) { v.floor = off(f); v.lean = fold(deg(b.d) - deg(f.d)); }
    return v;
  }
  const ref = reference(); if (!ref) return { none: true };
  return { d: off(ref), ref };
}

// ---------- drawing ----------
function lineThrough(p, d, color, width, dash) {
  const [fw, fh] = frameSize(), n = Math.hypot(d[0], d[1]); if (!n) return;
  const L = Math.hypot(fw, fh), u = [d[0] / n, d[1] / n];
  const a = toS([p[0] - u[0] * L, p[1] - u[1] * L]), b = toS([p[0] + u[0] * L, p[1] + u[1] * L]);
  ctx.save(); ctx.beginPath(); ctx.rect(R.x, R.y, fw * R.s, fh * R.s); ctx.clip();
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
}
function seg(a, b, color, width) { const p = toS(a), q = toS(b); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
function handle(p, color, label) {
  const [x, y] = toS(p);
  ctx.fillStyle = '#000a'; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.stroke();
  if (label) { ctx.fillStyle = color; ctx.font = '600 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y + 0.5); }
}
const GOLD = '#c19a4b', CYAN = '#38c7ff', PINK = '#ff4d8d', GREEN = '#36d27a';
function draw(t) {
  layout(); liveDetect(t);
  const w = innerWidth, h = innerHeight;
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#0d0d0d'; ctx.fillRect(0, 0, w, h);
  const [fw, fh] = frameSize();
  if (fw) ctx.drawImage(st.mode === 'live' ? video : F, R.x, R.y, fw * R.s, fh * R.s);
  if (fw && st.grid) {
    ctx.strokeStyle = '#ffffff40'; ctx.lineWidth = 1; ctx.setLineDash([]);
    for (let i = 1; i < 12; i++) { const x = R.x + fw * R.s * i / 12, y = R.y + fh * R.s * i / 12; ctx.beginPath(); ctx.moveTo(x, R.y); ctx.lineTo(x, R.y + fh * R.s); ctx.moveTo(R.x, y); ctx.lineTo(R.x + fw * R.s, y); ctx.stroke(); }
  }
  // the body
  if (fw && st.skel && st.pose) {
    const pairs = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [24, 26]];
    for (const [a, b] of pairs) { const p = pt(a), q = pt(b); if (p && q) seg(p, q, GOLD + 'aa', 2); }
    for (const i of [11, 12, 23, 24]) { const p = pt(i); if (p) { const [x, y] = toS(p); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); } }
  }
  const ref = fw ? reference() : null;
  if (ref) lineThrough(ref.p, ref.d, st.ref === 'manual' || st.ref === 'level' ? CYAN : GOLD, 2.5, [10, 7]);
  if (fw && st.ref === 'both') { const f = levelRef(true); if (f) lineThrough(f.p, f.d, CYAN, 2, [4, 6]); }
  if (st.ref === 'manual' && st.mA) { handle(st.mA, CYAN); handle(st.mB, CYAN); }
  // the stencil
  if (st.sA) handle(st.sA, PINK, 'ר');
  if (st.sA && st.sB) {
    seg(st.sA, st.sB, PINK, 4);
    handle(st.sA, PINK, 'ר'); handle(st.sB, PINK, 'ת');
    const v = verdict();
    if (v && !v.none) { // where it would be if straight: through the stencil's centre
      const c = mid(st.sA, st.sB), dd = (deg(sub(st.sA, st.sB)) - v.d) * Math.PI / 180, L = Math.hypot(...sub(st.sA, st.sB)) / 2;
      seg([c[0] - Math.cos(dd) * L * 1.15, c[1] - Math.sin(dd) * L * 1.15], [c[0] + Math.cos(dd) * L * 1.15, c[1] + Math.sin(dd) * L * 1.15], GREEN, 2.5);
    }
  }
  showVerdict();
  requestAnimationFrame(draw);
}
let lastV = '';
function showVerdict() {
  const el = $('#verdict'), v = verdict();
  let cls = '', big = '', small = '';
  if (st.marking) { cls = 'wait'; big = st.sA ? 'עכשיו בתחתית' : 'נוגעים בראש הסטנסיל'; small = 'לאורך הציר של הסטנסיל'; }
  else if (!v) { el.hidden = true; lastV = ''; return; }
  else if (v.none) { cls = 'wait'; big = 'לא רואה את הגוף'; small = st.ref === 'body' || st.ref === 'both' ? 'צריך לראות כתפיים ואגן, או לבחור "פלס" / "קו ידני"' : ''; }
  else {
    const a = Math.abs(v.d);
    cls = a <= 1.5 ? 'good' : a <= 4 ? 'near' : 'bad';
    big = a <= 1.5 ? '✓ ישר' : a.toFixed(1) + '°';
    small = a <= 1.5 ? 'לפי ' + v.ref.what + (a >= 0.3 ? ' (' + a.toFixed(1) + '°)' : '') : 'לסובב ' + (v.d > 0 ? 'נגד כיוון השעון' : 'עם כיוון השעון') + ' · לפי ' + v.ref.what;
  }
  let floor = '';
  if (v && !v.none && st.ref === 'both') {
    if (v.noBody) floor = 'לא רואה את הגוף, אז לפי הרצפה בלבד';
    else if (v.floor == null) floor = st.mode === 'photo' ? 'רצפה: אין פלס בתמונה מהגלריה' : 'רצפה: אין פלס (לגעת במסך כדי לאשר את החיישן)';
    else {
      const fa = Math.abs(v.floor);
      floor = 'לרצפה: ' + (fa <= 1.5 ? '✓ ישר' : fa.toFixed(1) + '° ' + (v.floor > 0 ? 'נגד כיוון השעון' : 'עם כיוון השעון'));
      if (Math.abs(v.lean) > 1.5) floor += ' · הגוף נוטה ' + Math.abs(v.lean).toFixed(1) + '°';
    }
  }
  const key = cls + big + small + floor;
  if (key !== lastV) { el.className = 'verdict ' + cls; $('#vbig').textContent = big; $('#vsmall').textContent = small; $('#vfloor').textContent = floor; $('#vfloor').hidden = !floor; el.hidden = false; lastV = key; }
}

// ---------- touch ----------
let dragging = null;
function hit(x, y) {
  const near = (p) => p && Math.hypot(...sub(toS(p), [x, y])) < 30;
  if (near(st.sA)) return 'sA'; if (near(st.sB)) return 'sB';
  if (st.ref === 'manual') { if (near(st.mA)) return 'mA'; if (near(st.mB)) return 'mB'; }
  return null;
}
cv.addEventListener('pointerdown', (e) => {
  const [fw] = frameSize(); if (!fw) return;
  const f = toF(e.clientX, e.clientY);
  if (st.marking) {
    if (!st.sA || st.sB) { st.sA = f; st.sB = null; }
    else { st.sB = f; st.marking = false; $('#mark').classList.remove('on'); $('#unmark').hidden = false; }
    return;
  }
  const k = hit(e.clientX, e.clientY);
  if (k) { dragging = k; cv.setPointerCapture(e.pointerId); }
});
cv.addEventListener('pointermove', (e) => { if (dragging) st[dragging] = toF(e.clientX, e.clientY); });
const up = () => { dragging = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

// ---------- controls ----------
function segm(id, key, after) {
  document.querySelectorAll('#' + id + ' button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#' + id + ' button').forEach((x) => x.classList.toggle('on', x === b));
    st[key] = b.dataset.v; if (after) after();
  }));
}
const usesLevel = () => st.ref === 'level' || st.ref === 'both';
segm('ref', 'ref', () => { $('#bodyline').hidden = !(st.ref === 'body' || st.ref === 'both'); if (usesLevel()) startLevel(); });
// iOS asks for the motion sensor only after a touch: ask at the first one.
addEventListener('pointerup', () => { if (usesLevel()) startLevel(); }, { once: true });
segm('bodyline', 'body');
$('#mark').addEventListener('click', () => {
  if (usesLevel()) startLevel();
  if (st.mode === 'live') freeze(); // marking needs a still picture
  st.marking = true; st.sA = null; st.sB = null; $('#mark').classList.add('on'); $('#unmark').hidden = true;
});
$('#unmark').addEventListener('click', () => { st.sA = st.sB = null; st.marking = false; $('#unmark').hidden = true; $('#mark').classList.remove('on'); });
$('#freeze').addEventListener('click', () => (st.mode === 'live' ? freeze() : unfreeze()));
$('#flip').addEventListener('click', () => { st.facing = st.facing === 'environment' ? 'user' : 'environment'; startCamera(); });
$('#photo').addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  const im = new Image(); im.onload = () => {
    F.width = im.naturalWidth; F.height = im.naturalHeight; F.getContext('2d').drawImage(im, 0, 0);
    st.mode = 'photo'; st.sA = st.sB = null; st.mA = null; st.pose = null; detectNow(F); syncButtons();
    toast('"סימון הסטנסיל" ונוגעים בראש ובתחתית שלו.');
  };
  im.src = URL.createObjectURL(f); e.target.value = '';
});
$('#grid').addEventListener('change', (e) => { st.grid = e.target.checked; });
$('#skel').addEventListener('change', (e) => { st.skel = e.target.checked; });
$('#save').addEventListener('click', async () => {
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.92));
  const name = 'straight-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.jpg';
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
});
let tt;
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, ms); }

window.__ysApi = { toS, toF, verdict, reference, frameSize }; // for the tests

// ---------- go ----------
// Updates: look for a new version at start and whenever the app comes back to the screen (an iPhone often
// resumes a home-screen app instead of opening it again), and reload once the new version takes over.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloaded || st.sA) return; // not on the first install, and never in the middle of a marking
    reloaded = true; location.reload();
  });
}
requestAnimationFrame(draw);
initPose();
if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) startCamera(); else toast('הדפדפן לא נותן מצלמה כאן. אפשר לבדוק מתמונה (🖼).', 6000);
