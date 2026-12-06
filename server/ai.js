// IA 100 % gratuita.
//  - Google Gemini (plan gratuito, sin tarjeta): genera preguntas, lee PDF escaneados/imágenes y transcribe audio.
//  - Groq (plan gratuito, sin tarjeta, opcional): respaldo para generar y Whisper para transcribir.
//  Si un modelo agota su cuota gratuita o deja de existir, se pasa solo al siguiente de la lista.
//  MOCK_AI=1: respuestas simuladas para probar sin claves.
const MOCK = () => process.env.MOCK_AI === '1';
const GEMINI_KEY = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const GROQ_KEY = () => process.env.GROQ_API_KEY || '';
const list = (v, d) => String(v || d).split(',').map(s => s.trim()).filter(Boolean);
const GEMINI_MODELS = () => list(process.env.GEMINI_MODELS, 'gemini-3.8-flash,gemini-flash-latest,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash');
const GROQ_MODELS = () => list(process.env.GROQ_MODELS, 'llama-3.3-70b-versatile,openai/gpt-oss-120b,meta-llama/llama-4-scout-17b-16e-instruct');
const GROQ_VISION = () => process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
const GROQ_WHISPER = () => process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3';

// Perfiles: cuánto material y cuántas preguntas caben en cada llamada según los límites gratuitos.
const PROFILES = {
  gemini: { batch: 10, sliceChars: 100000, fullLimit: 150000, conc: 2 },
  groq: { batch: 5, sliceChars: 11000, fullLimit: 12000, conc: 1 },
  mock: { batch: 10, sliceChars: 45000, fullLimit: 90000, conc: 2 }
};
const primary = () => MOCK() ? 'mock' : GEMINI_KEY() ? 'gemini' : GROQ_KEY() ? 'groq' : null;
const profile = () => PROFILES[primary()] || PROFILES.gemini;

const cooldown = new Map(); // modelo → hora hasta la que no se usa (cuota agotada)
const cool = (m, ms) => cooldown.set(m, Date.now() + ms);
const usable = m => (cooldown.get(m) || 0) < Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const err = (msg, status) => Object.assign(new Error(msg), { status });

/* ---------- Gemini ---------- */
async function gemini(parts, { json = false, maxTokens = 16000 } = {}) {
  let last = null;
  for (const model of GEMINI_MODELS().filter(usable)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const body = { contents: [{ role: 'user', parts }], generationConfig: { temperature: json ? 0.6 : 0.1, maxOutputTokens: maxTokens } };
      if (json) body.generationConfig.responseMimeType = 'application/json';
      let r;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'x-goog-api-key': GEMINI_KEY(), 'content-type': 'application/json' }, body: JSON.stringify(body)
        });
      } catch (e) { last = 'red: ' + e.message; await sleep(1000); continue; }
      if (r.ok) {
        const j = await r.json();
        const c = j.candidates && j.candidates[0];
        const text = c && c.content && (c.content.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
        if (text) return text;
        last = 'respuesta vacía (' + ((c && c.finishReason) || (j.promptFeedback && j.promptFeedback.blockReason) || 'sin motivo') + ')';
        break; // probar el siguiente modelo
      }
      const t = (await r.text()).slice(0, 300);
      last = `${model} ${r.status}: ${t}`;
      if (r.status === 429) { cool(model, /per day|PerDay|daily/i.test(t) ? 3600e3 : 60e3); break; }
      if (r.status === 404 || (r.status === 400 && /not found|not supported|unsupported/i.test(t))) { cool(model, 6 * 3600e3); break; }
      if (r.status === 400 && /API key|API_KEY/i.test(t)) throw err('La clave GEMINI_API_KEY no es válida.', 503);
      if ([500, 502, 503, 504].includes(r.status)) { await sleep(1500 * (attempt + 1)); continue; }
      break;
    }
  }
  throw err('Gemini no respondió: ' + (last || 'todos los modelos gratuitos están en pausa por cuota'), /429|cuota/.test(String(last)) || !last ? 429 : 502);
}

/* ---------- Groq ---------- */
async function groqChat(content, { json = false, maxTokens = 6000, models } = {}) {
  let last = null;
  for (const model of (models || GROQ_MODELS()).filter(usable)) {
    const body = { model, messages: [{ role: 'user', content }], temperature: json ? 0.6 : 0.1, max_tokens: maxTokens };
    if (json) body.response_format = { type: 'json_object' };
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + GROQ_KEY(), 'content-type': 'application/json' }, body: JSON.stringify(body)
    }).catch(e => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) { const j = await r.json(); const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content; if (t) return t; last = 'respuesta vacía'; continue; }
    const t = (await r.text()).slice(0, 300);
    last = `${model} ${r.status}: ${t}`;
    if (r.status === 401) throw err('La clave GROQ_API_KEY no es válida.', 503);
    if (r.status === 429) cool(model, /day/i.test(t) ? 3600e3 : 30e3);
    if (r.status === 404 || r.status === 400) cool(model, /decommission|not exist|not found/i.test(t) ? 6 * 3600e3 : 0);
    if (r.status === 413) cool(model, 0);
  }
  throw err('Groq no respondió: ' + (last || 'modelos en pausa por cuota'), /429/.test(String(last)) || !last ? 429 : 502);
}

/* ---------- API pública ---------- */
// build(profile) → prompt. Se arma por proveedor para respetar cuánto texto admite cada uno gratis.
async function generate(build) {
  if (MOCK()) return mockAnswer(build(PROFILES.mock));
  const order = [GEMINI_KEY() && 'gemini', GROQ_KEY() && 'groq'].filter(Boolean);
  if (!order.length) throw err('El servidor no tiene IA configurada: agrega GEMINI_API_KEY (gratis en aistudio.google.com).', 503);
  let lastErr;
  for (const prov of order) {
    try {
      const prompt = build(PROFILES[prov]);
      return prov === 'gemini' ? await gemini([{ text: prompt }], { json: true, maxTokens: 16000 }) : await groqChat(prompt, { json: true, maxTokens: 6000 });
    } catch (e) { lastErr = e; if (e.status === 503 && order.length === 1) throw e; }
  }
  if (lastErr && lastErr.status === 429) throw err('Se alcanzó el límite gratuito de la IA por ahora. Espera un minuto (o hasta mañana si es el límite diario) y vuelve a intentar.', 429);
  throw lastErr;
}

const OCR_PROMPT = 'Transcribe fielmente, en su idioma original, TODO el texto visible en estas imágenes (páginas de un material de estudio), en orden. Conserva títulos, numeración, listas y tablas como texto. No resumas, no comentes, no agregues nada. Si una página no tiene texto escribe [sin texto].';
async function ocrImages(images) {
  if (MOCK()) return 'Texto simulado leído de una página escaneada. '.repeat(30);
  if (GEMINI_KEY()) {
    try { return await gemini(images.map(im => ({ inline_data: { mime_type: im.mime, data: im.data } })).concat([{ text: OCR_PROMPT }]), { maxTokens: 12000 }); }
    catch (e) { if (!GROQ_KEY()) throw e; }
  }
  if (GROQ_KEY()) {
    let out = '';
    for (const im of images) out += '\n' + await groqChat([{ type: 'text', text: OCR_PROMPT }, { type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.data}` } }], { maxTokens: 4000, models: [GROQ_VISION()] });
    return out;
  }
  throw err('El servidor no tiene IA configurada.', 503);
}

const canTranscribe = () => MOCK() || !!(GROQ_KEY() || GEMINI_KEY());
async function transcribe(wavBuffer) {
  if (MOCK()) return 'Transcripción simulada de un tramo de la clase. '.repeat(10);
  const lang = process.env.TRANSCRIBE_LANG || 'es';
  if (GROQ_KEY()) {
    try {
      const fd = new FormData();
      fd.append('file', new Blob([wavBuffer], { type: 'audio/wav' }), 'tramo.wav');
      fd.append('model', GROQ_WHISPER()); fd.append('language', lang); fd.append('response_format', 'json');
      const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + GROQ_KEY() }, body: fd });
      if (r.ok) return (await r.json()).text || '';
      if (!GEMINI_KEY()) throw err('Error al transcribir: ' + (await r.text()).slice(0, 200), r.status === 429 ? 429 : 502);
    } catch (e) { if (!GEMINI_KEY()) throw e; }
  }
  return gemini([{ inline_data: { mime_type: 'audio/wav', data: Buffer.from(wavBuffer).toString('base64') } },
    { text: 'Transcribe literalmente este audio de una clase o exposición, en su idioma original. Devuelve solo la transcripción, sin marcas de tiempo ni comentarios. Si no hay voz, responde vacío.' }], { maxTokens: 8000 });
}

function mockAnswer(prompt) {
  if (/^Eres un revisor experto/.test(String(prompt))) {
    const qs = JSON.parse(String(prompt).split('PREGUNTAS:\n')[1].split('\n\nMATERIAL:')[0]);
    return JSON.stringify({ revision: qs.map(q => ({ i: q.i, veredicto: q.i % 7 === 6 ? 'descartar' : 'ok', correcta: q.correcta })) });
  }
  if (/^Convierte el siguiente cuestionario/.test(String(prompt))) {
    const txt = String(prompt).split('<<<\n')[1].split('\n>>>')[0];
    return JSON.stringify({ preguntas: require('./engine').parseQuestionnaireText(txt).map(q => ({ ...q, correcta: q.correcta == null ? 0 : q.correcta })) });
  }
  const n = +((String(prompt).match(/EXACTAMENTE (\d+)/) || [0, 10])[1]);
  const mat = (String(prompt).split('<<<\n')[1] || '').split('\n>>>')[0];
  const sentences = mat.split(/(?<=[.;:])\s+/).filter(s => s.split(' ').length >= 10);
  const qs = [];
  for (let i = 0; i < n; i++) {
    const s = Math.random().toString(36).slice(2, 7);
    const cita = sentences.length ? sentences[i % sentences.length].split(' ').slice(0, 25).join(' ') : 'texto';
    if (i % 5 === 1) { qs.push({ enunciado: `Complete (${s}): el acto ______ (I) no puede ser ______ (II) por las partes.`, alternativas: ['I. nulo – II. confirmado', 'I. anulable – II. confirmado', 'I. nulo – II. declarado', 'I. ineficaz – II. confirmado', 'I. anulable – II. declarado'], correcta: 0, explicacion: 'La opción A completa correctamente.', cita, tema: 'Nulidad', tipo: 'completar' }); continue; }
    if (i % 5 === 3) { qs.push({ enunciado: `Determine V o F (${s}):\nI. El nulo no se confirma.\nII. El anulable se confirma.\nIII. La nulidad prescribe en 2 años.\nIV. Solo las partes piden nulidad.`, alternativas: ['V V F F', 'V V V F', 'V F F F', 'F V F F', 'V V F V'], correcta: 0, explicacion: 'I y II son verdaderas.', cita, tema: 'Nulidad', tipo: 'verdadero-falso' }); continue; }
    qs.push({ enunciado: `Caso ${s}: conforme al material, si concurren los requisitos ${i + 1} y ${i + 2}, ¿qué consecuencia corresponde?`,
      alternativas: [`Procede la consecuencia principal, salvo pacto expreso (${s})`, `Procede la consecuencia principal, aun sin pacto (${s})`, `Procede la consecuencia accesoria, salvo pacto expreso (${s})`, `No procede consecuencia alguna, salvo pacto (${s})`, `Procede la consecuencia accesoria, aun sin pacto (${s})`],
      correcta: 0, explicacion: 'La alternativa A es la correcta; la opción B falla por omitir el pacto.', cita, tema: ['Requisitos', 'Efectos', 'Plazos'][i % 3], tipo: 'caso práctico' });
  }
  return JSON.stringify({ preguntas: qs });
}

module.exports = {
  generate, ocrImages, transcribe, canTranscribe, profile,
  provider: primary,
  ready: () => !!primary(),
  backup: () => !!(GEMINI_KEY() && GROQ_KEY())
};
