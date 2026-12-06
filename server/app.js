// API del Simulador Académico: cuentas, materiales, generación de preguntas e historial.
// Funciona igual en Vercel (api/index.js) y en cualquier servidor Node (server.js).
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Engine = require('./engine');
const ai = require('./ai');
const db = require('./db');

function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.VERCEL) throw Object.assign(new Error('Configura JWT_SECRET en las variables de entorno.'), { status: 503 });
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, '.jwt_secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('hex'));
  return (process.env.JWT_SECRET = fs.readFileSync(f, 'utf8'));
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '6mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  // orígenes de la app nativa (Capacitor) y los que agregues en CORS_ORIGINS
  const allowed = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'].concat((process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
  const o = req.headers.origin;
  if (o && (allowed.includes(o) || /^http:\/\/localhost:\d+$/.test(o))) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Error del servidor: ' + (e.message || '') });
});
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

const auth = wrap(async (req, res, next) => {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  let p; try { p = jwt.verify(t, secret()); } catch (e) { if (e.status) throw e; throw fail('Sesión expirada. Vuelve a ingresar.', 401); }
  req.user = await db.get('SELECT id,email,name FROM users WHERE id=?', [p.sub]);
  if (!req.user) throw fail('Sesión expirada. Vuelve a ingresar.', 401);
  next();
});
const token = u => jwt.sign({ sub: u.id }, secret(), { expiresIn: '30d' });

const tries = new Map();
function limit(key) {
  const now = Date.now(); const t = (tries.get(key) || []).filter(x => now - x < 15 * 60 * 1000);
  if (t.length >= 10) throw fail('Demasiados intentos. Espera 15 minutos.', 429);
  t.push(now); tries.set(key, t);
}

/* ---------- estado ---------- */
app.get('/api/info', (req, res) => res.json({ ai: ai.ready(), media: ai.canTranscribe(), db: db.available(), provider: ai.provider(), profile: ai.profile(), backup: ai.backup() }));

/* ---------- cuentas ---------- */
app.post('/api/register', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), name = String(req.body.name || '').trim().slice(0, 80), pass = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw fail('Correo no válido.');
  if (!name) throw fail('Escribe tu nombre.');
  if (pass.length < 8 || !/[A-Za-z]/.test(pass) || !/\d/.test(pass)) throw fail('La contraseña debe tener 8 caracteres o más, con letras y números.');
  limit('reg' + req.ip);
  if (await db.get('SELECT 1 AS x FROM users WHERE email=?', [email])) throw fail('Ya existe una cuenta con ese correo.', 409);
  const u = { id: Engine.uid(), email, name };
  await db.run('INSERT INTO users(id,email,name,hash,created) VALUES(?,?,?,?,?)', [u.id, email, name, await bcrypt.hash(pass, 11), Date.now()]);
  res.json({ token: token(u), user: u });
}));
app.post('/api/login', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  limit(req.ip + email);
  const row = await db.get('SELECT * FROM users WHERE email=?', [email]);
  if (!row || !(await bcrypt.compare(String(req.body.password || ''), row.hash))) throw fail('Correo o contraseña incorrectos.', 401);
  res.json({ token: token(row), user: { id: row.id, email: row.email, name: row.name } });
}));
app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));

/* ---------- materiales ---------- */
async function matOut(m) {
  const c = await db.get('SELECT COUNT(*) AS c FROM questions WHERE material_id=?', [m.id]);
  return { id: m.id, title: m.title, chars: Number(m.chars), files: JSON.parse(m.files || '[]'), createdAt: Number(m.created), qcount: Number(c.c), sim: m.sim || null };
}
app.get('/api/materials', auth, wrap(async (req, res) => {
  const rows = await db.all('SELECT id,title,chars,files,created,sim FROM materials WHERE user_id=? ORDER BY created DESC', [req.user.id]);
  res.json(await Promise.all(rows.map(matOut)));
}));
const MAX_CHARS = 5000000, PART_CHARS = 1000000;
app.post('/api/materials', auth, wrap(async (req, res) => {
  const text = String(req.body.text || '');
  const total = +req.body.total || text.length;
  const empty = req.body.empty === true; // banco solo para cuestionarios importados
  if (!empty && total < 200) throw fail('El material es demasiado corto para un examen exigente (mínimo 200 caracteres).');
  if (total > MAX_CHARS) throw fail('El material supera 5 millones de caracteres. Divídelo en varios materiales.', 413);
  if (text.length > PART_CHARS + 10) throw fail('Parte demasiado grande.', 413);
  const id = Engine.uid(), title = String(req.body.title || 'Material sin título').slice(0, 140);
  const files = Array.isArray(req.body.files) ? req.body.files.map(String).slice(0, 30) : [];
  const sim = req.body.sim ? await ownSimId(req, req.body.sim) : null;
  await db.run('INSERT INTO materials(id,user_id,title,chars,files,text,created,sim) VALUES(?,?,?,?,?,?,?,?)', [id, req.user.id, title, text.length, JSON.stringify(files), text, Date.now(), sim]);
  res.json(await matOut({ id, title, chars: text.length, files: JSON.stringify(files), created: Date.now(), sim }));
}));
// las partes siguientes de un material grande (cada petición queda bajo el límite de 4,5 MB de Vercel)
app.post('/api/materials/:id/append', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  const text = String(req.body.text || '');
  if (!text || text.length > PART_CHARS + 10) throw fail('Parte inválida.');
  if (Number(m.chars) + text.length > MAX_CHARS) throw fail('El material supera el máximo permitido.', 413);
  await db.run('UPDATE materials SET text = text || ?, chars = chars + ? WHERE id=? AND user_id=?', [text, text.length, m.id, req.user.id]);
  res.json(await matOut(Object.assign({}, m, { chars: Number(m.chars) + text.length })));
}));
async function ownMat(req, withText) {
  const m = await db.get(`SELECT id,title,chars,files,created,sim${withText ? ',text' : ''} FROM materials WHERE id=? AND user_id=?`, [req.params.id, req.user.id]);
  if (!m) throw fail('Material no encontrado.', 404);
  return m;
}
// renombrar un cuestionario o moverlo a otro simulador
app.post('/api/materials/:id/meta', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  const title = req.body.title != null ? String(req.body.title).trim().slice(0, 140) || m.title : m.title;
  const sim = req.body.sim === undefined ? (m.sim || null) : (req.body.sim ? await ownSimId(req, req.body.sim) : null);
  await db.run('UPDATE materials SET title=?, sim=? WHERE id=? AND user_id=?', [title, sim, m.id, req.user.id]);
  res.json(await matOut(Object.assign({}, m, { title, sim })));
}));

/* ---------- simuladores: proyectos por tema que agrupan cuestionarios ---------- */
async function ownSimId(req, id) {
  const s = await db.get('SELECT id FROM sims WHERE id=? AND user_id=?', [String(id), req.user.id]);
  if (!s) throw fail('Simulador no encontrado.', 404);
  return s.id;
}
const simOut = s => ({ id: s.id, title: s.title, descr: s.descr || '', createdAt: Number(s.created) });
app.get('/api/sims', auth, wrap(async (req, res) => {
  res.json((await db.all('SELECT * FROM sims WHERE user_id=? ORDER BY created DESC', [req.user.id])).map(simOut));
}));
app.post('/api/sims', auth, wrap(async (req, res) => {
  const title = String(req.body.title || '').trim().slice(0, 120);
  if (!title) throw fail('Escribe el nombre del simulador.');
  const s = { id: Engine.uid(), title, descr: String(req.body.descr || '').trim().slice(0, 500), created: Date.now() };
  await db.run('INSERT INTO sims(id,user_id,title,descr,created) VALUES(?,?,?,?,?)', [s.id, req.user.id, s.title, s.descr, s.created]);
  res.json(simOut(s));
}));
app.post('/api/sims/:id', auth, wrap(async (req, res) => {
  const id = await ownSimId(req, req.params.id);
  const title = String(req.body.title || '').trim().slice(0, 120);
  if (!title) throw fail('Escribe el nombre del simulador.');
  await db.run('UPDATE sims SET title=?, descr=? WHERE id=? AND user_id=?', [title, String(req.body.descr || '').trim().slice(0, 500), id, req.user.id]);
  res.json(simOut(await db.get('SELECT * FROM sims WHERE id=?', [id])));
}));
// eliminar un simulador: sus cuestionarios no se borran, quedan como "sueltos"
app.delete('/api/sims/:id', auth, wrap(async (req, res) => {
  const id = await ownSimId(req, req.params.id);
  await db.run('UPDATE materials SET sim=NULL WHERE sim=? AND user_id=?', [id, req.user.id]);
  await db.run('DELETE FROM sims WHERE id=? AND user_id=?', [id, req.user.id]);
  res.json({ ok: true });
}));

app.delete('/api/materials/:id', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  await db.run('DELETE FROM questions WHERE material_id=?', [m.id]);
  await db.run('DELETE FROM materials WHERE id=?', [m.id]);
  res.json({ ok: true });
}));
app.get('/api/materials/:id/questions', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  const rows = await db.all('SELECT data FROM questions WHERE material_id=? ORDER BY created', [m.id]);
  res.json(rows.map(r => JSON.parse(r.data)));
}));

/* ---------- generación: una tanda (máx. 10 preguntas) por petición ---------- */
app.post('/api/materials/:id/generate', auth, wrap(async (req, res) => {
  if (!ai.ready()) throw fail('El servidor no tiene IA configurada: agrega GEMINI_API_KEY (gratis).', 503);
  const m = await ownMat(req, true);
  const maxBatch = Math.max(Engine.BATCH, ai.profile().batch);
  const n = Math.max(1, Math.min(maxBatch, +req.body.n || ai.profile().batch));
  const k = Math.max(0, +req.body.k || 0), of = Math.max(1, +req.body.of || 1);
  const focus = String(req.body.focus || '').slice(0, 300);
  // "from": generar solo con el material agregado después (posición en caracteres)
  const from = Math.max(0, Math.min(+req.body.from || 0, m.text.length));
  const source = m.text.length - from >= 200 ? m.text.slice(from) : m.text;
  if (source.length < 200) throw fail('Este banco no tiene material de estudio. Usa "Agregar material" para que la IA pueda generar preguntas.', 400);
  const existing = (await db.all('SELECT data FROM questions WHERE material_id=?', [m.id])).map(r => JSON.parse(r.data).enunciado);
  const avoid = existing.concat(Array.isArray(req.body.avoid) ? req.body.avoid.map(String).slice(-60) : []);
  let used = null;
  const text = await ai.generate(profile => { used = Engine.sliceFor(source, k, of, profile); return Engine.buildPrompt({ title: m.title, n: Math.min(n, profile.batch), slice: used, avoid, focus }); });
  let raw; try { raw = Engine.extractJson(text); } catch (e) { throw fail('La IA devolvió un formato inválido; se reintentará.', 502); }
  const stats = {};
  let qs = Engine.validate(raw, avoid, m.text, stats);
  // segunda pasada: un revisor comprueba cada pregunta contra el mismo fragmento y la corrige o la descarta
  if (qs.length && req.body.review !== false && process.env.REVIEW !== '0') {
    try { qs = Engine.applyReview(qs, Engine.extractJson(await ai.generate(() => Engine.buildReviewPrompt(qs, used.text))), stats); }
    catch (e) { stats.reviewError = e.message; }
  }
  const now = Date.now();
  for (let i = 0; i < qs.length; i++) await db.run('INSERT INTO questions(id,material_id,user_id,data,created) VALUES(?,?,?,?,?)', [qs[i].id, m.id, req.user.id, JSON.stringify(qs[i]), now + i]);
  res.json({ questions: qs, stats });
}));

/* ---------- importar preguntas hechas con otra herramienta ---------- */
app.post('/api/materials/:id/import', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  const list = Array.isArray(req.body.questions) ? req.body.questions.slice(0, 1000) : [];
  const existing = (await db.all('SELECT data FROM questions WHERE material_id=?', [m.id])).map(r => JSON.parse(r.data));
  const stats = {};
  const qs = Engine.validateImported(list, existing, stats);
  const now = Date.now();
  for (let i = 0; i < qs.length; i++) await db.run('INSERT INTO questions(id,material_id,user_id,data,created) VALUES(?,?,?,?,?)', [qs[i].id, m.id, req.user.id, JSON.stringify(qs[i]), now + i]);
  res.json({ questions: qs, stats });
}));
// corregir una pregunta del banco (enunciado, alternativas, respuesta, explicación, tema)
app.post('/api/materials/:id/questions/:qid', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  const row = await db.get('SELECT data FROM questions WHERE id=? AND material_id=? AND user_id=?', [req.params.qid, m.id, req.user.id]);
  if (!row) throw fail('Pregunta no encontrada.', 404);
  let q; try { q = Engine.validateEdited(Object.assign(JSON.parse(row.data), req.body || {}, { id: req.params.qid })); } catch (e) { throw fail(e.message); }
  await db.run('UPDATE questions SET data=? WHERE id=? AND user_id=?', [JSON.stringify(q), req.params.qid, req.user.id]);
  res.json({ question: q });
}));
// borrar una pregunta del banco
app.delete('/api/materials/:id/questions/:qid', auth, wrap(async (req, res) => {
  const m = await ownMat(req);
  await db.run('DELETE FROM questions WHERE id=? AND material_id=? AND user_id=?', [req.params.qid, m.id, req.user.id]);
  res.json({ ok: true });
}));
// ordenar con IA un cuestionario en texto libre (no crea preguntas: solo las estructura)
app.post('/api/structure', auth, wrap(async (req, res) => {
  if (!ai.ready()) throw fail('El servidor no tiene IA configurada.', 503);
  const text = String(req.body.text || '').slice(0, 30000);
  if (text.trim().length < 20) throw fail('No hay texto para ordenar.');
  const out = await ai.generate(() => Engine.buildStructurePrompt(text));
  let raw; try { raw = Engine.extractJson(out); } catch (e) { throw fail('La IA devolvió un formato inválido. Intenta de nuevo.', 502); }
  res.json({ questions: (raw && (raw.preguntas || raw.questions)) || (Array.isArray(raw) ? raw : []) });
}));

/* ---------- lectura con IA de páginas escaneadas / imágenes ---------- */
app.post('/api/ocr', auth, wrap(async (req, res) => {
  if (!ai.ready()) throw fail('El servidor no tiene IA configurada.', 503);
  const ok = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const images = (req.body.images || []).slice(0, 4).filter(i => i && ok.includes(i.mime) && typeof i.data === 'string');
  if (!images.length) throw fail('No llegaron imágenes válidas.');
  res.json({ text: await ai.ocrImages(images) });
}));

/* ---------- transcripción de un tramo de audio (WAV de ~75 s) ---------- */
app.post('/api/transcribe', auth, wrap(async (req, res) => {
  if (!ai.canTranscribe()) throw fail('La transcripción no está configurada: agrega GEMINI_API_KEY o GROQ_API_KEY (gratuitas).', 503);
  const buf = Buffer.from(String(req.body.audio || ''), 'base64');
  if (buf.length < 1000) return res.json({ text: '' });
  res.json({ text: await ai.transcribe(buf) });
}));

/* ---------- intentos ---------- */
app.post('/api/attempts', auth, wrap(async (req, res) => {
  const a = req.body || {};
  if (!a.id || !a.mat) throw fail('Intento inválido.');
  await db.run('INSERT INTO attempts(id,user_id,material_id,data,created) VALUES(?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET data=excluded.data',
    [String(a.id).slice(0, 40), req.user.id, String(a.mat).slice(0, 40), JSON.stringify(a), Date.now()]);
  res.json({ ok: true });
}));
app.get('/api/attempts', auth, wrap(async (req, res) => {
  const rows = await db.all('SELECT data FROM attempts WHERE user_id=? ORDER BY created DESC LIMIT 300', [req.user.id]);
  res.json(rows.map(r => JSON.parse(r.data)));
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'El contenido es demasiado grande.' });
  res.status(500).json({ error: 'Error del servidor.' });
});

module.exports = app;
