'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const sessions = new Map();
const COLLECTIONS = ['students','contacts','templates','groups','services','serviceOrders','platforms','content','team','payments','invoices','commissions','campaigns','senderNumbers','tasks','appointments'];

function defaultData() {
  return {
    settings: { officeName: 'study in egypt', currency: 'EGP', monthlyGoal: 50, quietStart: '22:00', quietEnd: '08:00' },
    students: [], contacts: [], groups: [], serviceOrders: [], platforms: [], content: [],
    team: [], payments: [], invoices: [], commissions: [], campaigns: [], senderNumbers: [],
    tasks: [], appointments: [],
    services: [
      { id: id(), name: 'قبول جامعي', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'معادلة شهادات', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'ترجمة وتصديق مستندات', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'متابعة تأشيرة وإقامة', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'سكن طلابي', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'استقبال مطار ونقل', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'تأمين صحي', price: 0, currency: 'EGP', active: true, notes: '' },
      { id: id(), name: 'دورات لغة وتأهيل', price: 0, currency: 'EGP', active: true, notes: '' }
    ],
    templates: [
      { id: id(), name: 'ترحيب طالب جديد', category: 'ترحيب', channel: 'واتساب', dialect: 'عام', active: true, favorite: true,
        body: 'أهلًا {name}، معك مكتب {office}. يسعدنا مساعدتك في دراسة {specialization} في مصر. ما الجامعة التي تفضلها؟\nلإلغاء الرسائل رد بكلمة: إلغاء' },
      { id: id(), name: 'طلب المستندات', category: 'مستندات', channel: 'واتساب', dialect: 'عام', active: true, favorite: false,
        body: 'أهلًا {name}، لاستكمال ملفك في {specialization} نحتاج المستندات الناقصة. أرسلها هنا من فضلك، وسنراجعها ونؤكد الاستلام.\nلإلغاء الرسائل رد بكلمة: إلغاء' },
      { id: id(), name: 'تذكير بموعد نهائي', category: 'تذكير', channel: 'واتساب', dialect: 'عام', active: true, favorite: false,
        body: 'تذكير ودي يا {name}: يقترب الموعد النهائي لاستكمال طلب {specialization} في {university}. هل تحتاج مساعدة في أي خطوة؟\nلإلغاء الرسائل رد بكلمة: إلغاء' },
      { id: id(), name: 'إشعار قبول', category: 'قبول', channel: 'واتساب', dialect: 'عام', active: true, favorite: false,
        body: 'مبارك {name}! وصلنا تحديث مهم بخصوص قبولك في {specialization} لدى {university}. تواصل معنا لمعرفة الخطوات التالية.\nلإلغاء الرسائل رد بكلمة: إلغاء' },
      { id: id(), name: 'تذكير دفع', category: 'دفع', channel: 'واتساب', dialect: 'عام', active: true, favorite: false,
        body: 'أهلًا {name}، هذا تذكير بالمبلغ المستحق لاستكمال إجراءاتك. تواصل مع مكتب {office} لتأكيد التفاصيل وطريقة الدفع الرسمية.\nلإلغاء الرسائل رد بكلمة: إلغاء' }
    ],
    activity: []
  };
}
function id() { return crypto.randomBytes(9).toString('hex'); }
function ensureData() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify(defaultData(), null, 2));
}
function readData() {
  ensureData();
  try {
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const base = defaultData();
    for (const key of Object.keys(base)) if (data[key] === undefined) data[key] = base[key];
    return data;
  } catch (_) {
    const backup = DB_FILE + '.corrupt-' + Date.now();
    try { fs.renameSync(DB_FILE, backup); } catch (_) {}
    const data = defaultData();
    writeData(data);
    return data;
  }
}
function writeData(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function logActivity(data, text) {
  data.activity = Array.isArray(data.activity) ? data.activity : [];
  data.activity.unshift({ id: id(), text, at: new Date().toISOString() });
  data.activity = data.activity.slice(0, 300);
}
function send(res, status, body, type) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin'
  });
  res.end(payload);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 10 * 1024 * 1024) { reject(new Error('too_large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (_) { reject(new Error('bad_json')); }
    });
    req.on('error', reject);
  });
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch (_) { return null; }
}
function passwordConfigured() { return Boolean(ADMIN_PASSWORD || readAuth()?.hash); }
function setupRequired() { return !ADMIN_PASSWORD && !readAuth()?.hash; }
function hashPassword(password, salt) { return crypto.scryptSync(String(password), salt, 64).toString('hex'); }
function verifyPassword(password) {
  if (ADMIN_PASSWORD) return safeEqual(password || '', ADMIN_PASSWORD);
  const auth = readAuth();
  if (!auth?.salt || !auth?.hash) return false;
  return safeEqual(hashPassword(password || '', auth.salt), auth.hash);
}
function isAuthed(req) {
  if (!passwordConfigured()) return false;
  const token = parseCookies(req).session;
  const session = token && sessions.get(token);
  if (!session) return false;
  if (session.expires < Date.now()) { sessions.delete(token); return false; }
  return true;
}
function safeEqual(a, b) {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
function serveStatic(req, res, pathname) {
  const files = { '/': 'index.html', '/index.html': 'index.html', '/styles.css': 'styles.css', '/app.js': 'app.js' };
  const file = files[pathname];
  if (!file) return false;
  const full = path.join(PUBLIC_DIR, file);
  if (!fs.existsSync(full)) { send(res, 404, { error: 'not_found' }); return true; }
  const type = file.endsWith('.css') ? 'text/css; charset=utf-8'
    : file.endsWith('.js') ? 'text/javascript; charset=utf-8'
    : 'text/html; charset=utf-8';
  send(res, 200, fs.readFileSync(full), type);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/health') return send(res, 200, { ok: true, service: 'study-in-egypt' });

    if (pathname === '/api/setup-password' && req.method === 'POST') {
      if (!setupRequired()) return send(res, 409, { error: 'كلمة المرور مضبوطة بالفعل' });
      const body = await readBody(req);
      const password = String(body.password || '');
      if (password.length < 8) return send(res, 400, { error: 'اختر كلمة مرور من 8 أحرف على الأقل' });
      if (password !== String(body.confirmPassword || '')) return send(res, 400, { error: 'كلمتا المرور غير متطابقتين' });
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const salt = crypto.randomBytes(16).toString('hex');
      fs.writeFileSync(AUTH_FILE, JSON.stringify({ salt, hash: hashPassword(password, salt), createdAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, { expires: Date.now() + 7 * 24 * 60 * 60 * 1000 });
      res.setHeader('Set-Cookie', 'session=' + token + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800' + (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''));
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/login' && req.method === 'POST') {
      if (!passwordConfigured()) return send(res, 503, { error: 'يلزم إنشاء كلمة مرور الإدارة أولًا' });
      const body = await readBody(req);
      if (!verifyPassword(body.password || '')) return send(res, 401, { error: 'كلمة المرور غير صحيحة' });
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, { expires: Date.now() + 7 * 24 * 60 * 60 * 1000 });
      res.setHeader('Set-Cookie', 'session=' + token + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800' + (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''));
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/logout' && req.method === 'POST') {
      const token = parseCookies(req).session;
      if (token) sessions.delete(token);
      res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
      return send(res, 200, { ok: true });
    }
    if (pathname === '/api/me') return send(res, 200, { authed: isAuthed(req), passwordConfigured: passwordConfigured(), setupRequired: setupRequired() });

    if (pathname.startsWith('/api/')) {
      if (!isAuthed(req)) return send(res, 401, { error: 'يلزم تسجيل الدخول' });
      const data = readData();

      if (pathname === '/api/data' && req.method === 'GET') return send(res, 200, data);

      if (pathname === '/api/settings' && req.method === 'PUT') {
        const body = await readBody(req);
        data.settings = Object.assign({}, data.settings, body || {});
        logActivity(data, 'تم تحديث الإعدادات');
        writeData(data);
        return send(res, 200, data.settings);
      }

      if (pathname === '/api/export' && req.method === 'GET') {
        res.setHeader('Content-Disposition', 'attachment; filename="study-in-egypt-backup.json"');
        return send(res, 200, JSON.stringify(data, null, 2));
      }
      if (pathname === '/api/backup' && req.method === 'POST') {
        const name = 'backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
        fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(data, null, 2));
        logActivity(data, 'تم إنشاء نسخة احتياطية: ' + name);
        writeData(data);
        return send(res, 200, { ok: true, file: name });
      }
      if (pathname === '/api/import' && req.method === 'POST') {
        const body = await readBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'ملف غير صالح' });
        const base = defaultData();
        const next = {};
        for (const key of Object.keys(base)) next[key] = body[key] === undefined ? base[key] : body[key];
        for (const name of COLLECTIONS) if (!Array.isArray(next[name])) next[name] = [];
        logActivity(next, 'تم استيراد نسخة احتياطية');
        writeData(next);
        return send(res, 200, { ok: true });
      }

      if (pathname === '/api/import-contacts' && req.method === 'POST') {
        const body = await readBody(req);
        const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
        const consent = body.consentConfirmed ? 'وافق على التواصل' : 'لم يوافق بعد';
        const existing = new Set([...data.contacts, ...data.students].map(i => String(i.phone || '').replace(/\D/g, '')).filter(Boolean));
        let added = 0, duplicates = 0, invalid = 0;
        for (const row of rows) {
          const phone = String(row.phone || '').replace(/[^\d+]/g, '');
          const digits = phone.replace(/\D/g, '');
          if (digits.length < 8 || digits.length > 15) { invalid++; continue; }
          if (existing.has(digits)) { duplicates++; continue; }
          existing.add(digits);
          data.contacts.unshift({
            id: id(), name: String(row.name || '').trim() || ('عميل ' + digits.slice(-4)), phone,
            email: String(row.email || '').trim(), country: String(body.country || '').trim(),
            segment: String(body.segment || 'عملاء محتملون').trim(), tags: String(body.tags || '').trim(),
            source: String(body.source || 'رفع شيت أرقام').trim(), consent,
            notes: 'تم الاستيراد من شيت أرقام', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
          });
          added++;
        }
        logActivity(data, 'تم رفع شيت أرقام: أضيف ' + added + '، مكرر ' + duplicates + '، غير صالح ' + invalid);
        writeData(data);
        return send(res, 200, { ok: true, added, duplicates, invalid, total: rows.length });
      }

      const match = pathname.match(/^\/api\/collections\/([A-Za-z]+)(?:\/([A-Za-z0-9_-]+))?$/);
      if (match) {
        const collection = match[1]; const itemId = match[2];
        if (!COLLECTIONS.includes(collection)) return send(res, 404, { error: 'قسم غير معروف' });
        if (!Array.isArray(data[collection])) data[collection] = [];
        if (req.method === 'GET' && !itemId) return send(res, 200, data[collection]);
        if (req.method === 'POST' && !itemId) {
          const body = await readBody(req);
          const item = Object.assign({}, body, { id: id(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
          data[collection].unshift(item);
          logActivity(data, 'تمت إضافة عنصر في ' + collection);
          writeData(data);
          return send(res, 201, item);
        }
        const index = data[collection].findIndex(item => item.id === itemId);
        if (index < 0) return send(res, 404, { error: 'العنصر غير موجود' });
        if (req.method === 'PUT') {
          const body = await readBody(req);
          data[collection][index] = Object.assign({}, data[collection][index], body, { id: itemId, updatedAt: new Date().toISOString() });
          logActivity(data, 'تم تعديل عنصر في ' + collection);
          writeData(data);
          return send(res, 200, data[collection][index]);
        }
        if (req.method === 'DELETE') {
          const removed = data[collection].splice(index, 1)[0];
          logActivity(data, 'تم حذف عنصر من ' + collection);
          writeData(data);
          return send(res, 200, { ok: true, removed });
        }
      }
      return send(res, 404, { error: 'مسار غير معروف' });
    }

    if (serveStatic(req, res, pathname)) return;
    return send(res, 404, 'غير موجود', 'text/plain; charset=utf-8');
  } catch (error) {
    if (error.message === 'bad_json') return send(res, 400, { error: 'بيانات غير صالحة' });
    if (error.message === 'too_large') return send(res, 413, { error: 'الملف كبير جدًا' });
    console.error(error);
    return send(res, 500, { error: 'حدث خطأ في الخادم' });
  }
});

ensureData();
server.listen(PORT, '0.0.0.0', () => {
  console.log('study in egypt listening on port ' + PORT);
  if (setupRequired()) console.warn('Admin password setup is required on first visit.');
});
