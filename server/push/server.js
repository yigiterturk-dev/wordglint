'use strict';
// Yol günlük hatırlatma: o gün ders yapmamış aboneye yerel saatle 19:00'da tek web push.
// keybuda:/opt/yol-push · dışarıya https://oyun.nocturndev.com/yol-api/push/ olarak açık
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const PORT = 3302;
const AT = '19:00';
const QUIET_AFTER_DAYS = 14; // bu kadar gündür ders yoksa artık rahatsız etme
const ORIGIN = 'https://yol.nocturndev.com';
const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'subs.json');
const VAPID_FILE = path.join(__dirname, 'vapid.json');
const MAX_SUBS = 5000; // shortcut: tek JSON dosyası, bu sınıra yaklaşınca SQLite'a geç
const MAX_BODY = 8 * 1024;
// Yalnız gerçek push servisleri: yoksa sunucu rastgele adreslere istek attırılabilir
const PUSH_HOST = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

const TEXT = {
  ar: { title: 'Yol', body: 'درس اليوم بانتظارك. حافظ على سلسلتك!' },
  tr: { title: 'Yol', body: 'Bugünkü dersin seni bekliyor. Serini koru!' },
  en: { title: 'Yol', body: 'Your lesson for today is waiting. Keep your streak!' },
};

function localNow(tz, now = new Date()) {
  const [date, hm] = new Intl.DateTimeFormat('sv-SE', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now).split(' ');
  return { date, hm };
}
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

function isDue(rec, now = new Date()) {
  const { date, hm } = localNow(rec.tz, now);
  return hm >= AT && rec.sentOn !== date && rec.last !== date && daysBetween(rec.last, date) <= QUIET_AFTER_DAYS;
}

function clean(input) {
  const sub = input && input.sub;
  if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 1000) return null;
  let u;
  try { u = new URL(sub.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.port || !PUSH_HOST.test(u.hostname)) return null;
  if (!sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') return null;
  if (typeof input.tz !== 'string') return null;
  try { localNow(input.tz); } catch (e) { return null; }
  if (typeof input.last !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(input.last) || Number.isNaN(Date.parse(input.last))) return null;
  return {
    sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh.slice(0, 200), auth: sub.keys.auth.slice(0, 100) } },
    tz: input.tz,
    lang: Object.hasOwn(TEXT, input.lang) ? input.lang : 'en',
    last: input.last,
  };
}

if (process.argv[2] === '--test') {
  const assert = require('assert');
  const t = new Date('2026-12-05T16:30:00Z'); // Riyad 19:30, Londra 16:30
  const rec = { tz: 'Asia/Riyadh', last: '2026-12-04', sentOn: null };
  assert.strictEqual(isDue(rec, t), true);
  assert.strictEqual(isDue({ ...rec, tz: 'Europe/London' }, t), false);
  assert.strictEqual(isDue({ ...rec, last: '2026-12-05' }, t), false);
  assert.strictEqual(isDue({ ...rec, sentOn: '2026-12-05' }, t), false);
  assert.strictEqual(isDue({ ...rec, last: '2026-11-21' }, t), true);
  assert.strictEqual(isDue({ ...rec, last: '2026-11-20' }, t), false);
  const ok = { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } }, tz: 'Asia/Riyadh', lang: 'ar', last: '2026-12-04' };
  const ep = (endpoint) => ({ ...ok, sub: { ...ok.sub, endpoint } });
  assert.strictEqual(clean(ok).lang, 'ar');
  assert.strictEqual(clean({ ...ok, lang: 'constructor' }).lang, 'en');
  assert.ok(clean(ep('https://web.push.apple.com/x')));
  assert.strictEqual(clean(ep('http://fcm.googleapis.com/x')), null);
  assert.strictEqual(clean(ep('https://127.0.0.1/x')), null);
  assert.strictEqual(clean(ep('https://evilpush.apple.com.x.io/x')), null);
  assert.strictEqual(clean({ ...ok, tz: 'Mars/Base' }), null);
  assert.strictEqual(clean({ ...ok, last: '2026-99-99' }), null);
  console.log('ok');
  process.exit(0);
}

const webpush = require('web-push');
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(VAPID_FILE)) fs.writeFileSync(VAPID_FILE, JSON.stringify(webpush.generateVAPIDKeys()), { mode: 0o600 });
const vapid = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
webpush.setVapidDetails(ORIGIN, vapid.publicKey, vapid.privateKey);

// Dosya varsa ama bozuksa çök: boş başlayıp abone listesini ezmeyelim
let store = fs.existsSync(STORE_FILE) ? JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) : {};
function persist() {
  const tmp = STORE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store), { mode: 0o600 });
  fs.renameSync(tmp, STORE_FILE);
}
const idFor = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('büyük')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(obj));
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return send(res, 200, {});
    if (req.method === 'GET' && req.url === '/vapid') return send(res, 200, { publicKey: vapid.publicKey });
    if (req.method === 'POST' && req.url === '/sync') {
      const rec = clean(await readJson(req));
      if (!rec) return send(res, 400, { error: 'geçersiz' });
      const id = idFor(rec.sub.endpoint);
      const prev = store[id];
      if (!prev && Object.keys(store).length >= MAX_SUBS) return send(res, 503, { error: 'dolu' });
      const { date, hm } = localNow(rec.tz);
      // 19:00'dan sonra açan kişiye aynı akşam anında bildirim gitmesin
      store[id] = { ...rec, sentOn: prev ? prev.sentOn : hm >= AT ? date : null };
      persist();
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && req.url === '/off') {
      const body = await readJson(req);
      if (body && typeof body.endpoint === 'string') { delete store[idFor(body.endpoint)]; persist(); }
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'yok' });
  } catch (e) {
    send(res, 400, { error: 'okunamadı' });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`yol-push 127.0.0.1:${PORT}`));

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    for (const [id, rec] of Object.entries(store)) {
      if (!isDue(rec)) continue;
      rec.sentOn = localNow(rec.tz).date;
      persist(); // önce yaz: yeniden başlarsa aynı kişiye ikinci kez gitmesin
      try {
        await webpush.sendNotification(rec.sub, JSON.stringify(TEXT[rec.lang]), { TTL: 4 * 3600, timeout: 10000 });
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { delete store[id]; persist(); }
        else console.error('push hatası', e.statusCode || e.message);
      }
    }
  } finally { ticking = false; }
}
setInterval(() => tick().catch((e) => console.error(e)), 60000);
