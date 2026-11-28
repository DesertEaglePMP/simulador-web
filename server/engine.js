/* Motor compartido del Simulador: prompts, validación, verificación contra el material,
   aleatorización y calificación. Lo usan el navegador (web/app) y el servidor (Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BATCH = 10;                          // preguntas por llamada (por defecto)
  const DEFAULT_PROFILE = { batch: 10, sliceChars: 45000, fullLimit: 90000, conc: 2 };
  const LETTERS = 'ABCDE';

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* Devuelve la sección del material para la llamada k (de "of"). Si el material cabe completo, va completo. */
  function sliceFor(text, k, of, profile) {
    const p = Object.assign({}, DEFAULT_PROFILE, profile || {});
    if (text.length <= p.fullLimit) return { text, part: (k % Math.max(1, of)) + 1, of: Math.max(1, of), full: true };
    const n = Math.ceil(text.length / p.sliceChars);
    const idx = (k + Math.floor(Math.random() * n)) % n;
    const start = Math.max(0, idx * p.sliceChars - 1200);
    let chunk = text.slice(start, start + p.sliceChars + 1200);
    // empezar y terminar en un salto de línea para no cortar ideas
    const a = chunk.indexOf('\n'); if (start > 0 && a > 0 && a < 600) chunk = chunk.slice(a + 1);
    const b = chunk.lastIndexOf('\n'); if (b > chunk.length - 600) chunk = chunk.slice(0, b);
    return { text: chunk, part: idx + 1, of: n, full: false };
  }

  const TIPOS = [
    'caso práctico de aplicación con hechos concretos', 'excepción o supuesto especial', 'requisitos concurrentes',
    'distinción entre conceptos afines', 'enunciado negativo (señale la alternativa INCORRECTA)',
    'consecuencia o efecto', 'secuencia, etapas o plazos', 'integración de dos o más partes del material',
    'interpretación precisa de una definición', 'identificación del error en una afirmación'
  ];

  function buildPrompt({ title, n, slice, avoid, focus }) {
    const avoidList = (avoid || []).slice(-50).map((s, i) => `${i + 1}. ${String(s).slice(0, 160)}`).join('\n');
    const tipos = TIPOS.slice().sort(() => Math.random() - 0.5).join('; ');
    const where = slice.full
      ? `Recorre el material completo. Esta es la tanda ${slice.part} de ${slice.of}: ${slice.of > 1 ? `prioriza la ${slice.part === 1 ? 'primera mitad' : slice.part === slice.of ? 'segunda mitad' : 'parte central'} del texto y ` : ''}cubre temas distintos entre sí.`
      : `Este es el fragmento ${slice.part} de ${slice.of} del material: formula todas las preguntas sobre este fragmento.`;
    return `Eres catedrático universitario y diseñador profesional de exámenes de máxima exigencia (nivel concurso público, magistratura, residentado, certificación profesional). Redacta EXACTAMENTE ${n} preguntas de opción múltiple, en español, basadas EXCLUSIVAMENTE en el MATERIAL de abajo${title ? ` (título: "${title}")` : ''}.

1. FUENTE ÚNICA
- Todo lo que preguntes y la alternativa correcta deben poder verificarse en el MATERIAL. Prohibido usar conocimiento externo, normas, autores, fechas o datos que no estén escritos en él.
- ${where}
${focus ? `- Enfoque pedido por el estudiante: ${focus}\n` : ''}
2. DIFICULTAD EXTREMA
- Nada de memoria literal simple: exige análisis, aplicación a casos hipotéticos construidos con hechos y reglas del material, integración de varias partes, excepciones, requisitos concurrentes, plazos, sujetos, consecuencias y matices.
- Varía el tipo de pregunta entre: ${tipos}.
- Enunciados precisos y autosuficientes; si planteas un caso, incluye todos los hechos necesarios para resolverlo con el material.

3. CINCO ALTERNATIVAS CASI IDÉNTICAS
- Exactamente UNA correcta e indiscutible según el material.
- Los 4 distractores comparten con la correcta la misma longitud aproximada, la misma estructura gramatical y el mismo vocabulario técnico; cada uno difiere en UN matiz mínimo pero decisivo: un plazo o número, un sujeto, un requisito omitido o añadido, un cuantificador ("siempre", "salvo", "solo", "también"), el orden de etapas, la consecuencia, o una palabra que invierte el sentido.
- Construye los distractores con conceptos reales del propio material mal combinados o mal aplicados.
- La correcta NO debe ser la más larga ni la más detallada.
- Prohibido: "todas las anteriores", "ninguna de las anteriores", "A y B son correctas", opciones absurdas, pistas gramaticales, repetir el enunciado en la correcta, poner letras al inicio de las alternativas.
  Ejemplo del estilo de distractores (solo forma, no contenido):
  · "Es anulable, y puede confirmarse de forma expresa o tácita"
  · "Es anulable, y solo puede confirmarse de forma expresa"
  · "Es nulo, y puede confirmarse de forma expresa o tácita"
  · "Es anulable, y no admite confirmación alguna"
  · "Es nulo, y solo puede confirmarse de forma tácita"

4. EXPLICACIÓN Y CITA
- "explicacion": por qué la correcta lo es y por qué falla cada distractor, máximo 110 palabras. NUNCA menciones letras ni posiciones ("la A", "la opción C", "la primera"): las alternativas se barajan. Refiérete a su contenido, por ejemplo: la que dice "solo de forma expresa" falla porque…
- "cita": copia LITERAL, palabra por palabra, de 10 a 40 palabras del MATERIAL que sustentan la respuesta correcta. Debe aparecer tal cual en el material.
- "tema": subtema en 2 a 5 palabras.

5. CONTROL FINAL (hazlo antes de responder)
- Comprueba que cada correcta se deduce de la cita, que ningún distractor también sea defendible y que no hay pistas de longitud.
${avoidList ? `\nNO repitas ni reformules estas preguntas que el estudiante ya tiene:\n${avoidList}\n` : ''}
FORMATO: responde SOLO con JSON válido, sin texto adicional ni bloques de código:
{"preguntas":[{"enunciado":"...","alternativas":["...","...","...","...","..."],"correcta":0,"explicacion":"...","cita":"...","tema":"...","tipo":"..."}]}
"correcta" es el índice (0 a 4) de la alternativa correcta dentro de "alternativas".

MATERIAL:
<<<
${slice.text}
>>>`;
  }

  function extractJson(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) {
      const c = t.indexOf('['), d = t.lastIndexOf(']');
      if (c >= 0 && d > c) return JSON.parse(t.slice(c, d + 1));
      throw new Error('La IA no devolvió JSON.');
    }
    t = t.slice(a, b + 1);
    try { return JSON.parse(t); } catch (e) { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); }
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /* ¿La cita está realmente en el material? (coincidencia exacta normalizada o ≥ 80 % de sus palabras en orden cercano) */
  function grounded(cita, materialNorm, materialWords) {
    const c = norm(cita);
    if (c.length < 15) return false;
    if (materialNorm.includes(c)) return true;
    const words = c.split(' ').filter(w => w.length > 3);
    if (words.length < 3) return false;
    let hit = 0; for (const w of words) if (materialWords.has(w)) hit++;
    if (hit / words.length < 0.85) return false;
    // al menos un tramo de 5 palabras seguidas debe aparecer literalmente
    const all = c.split(' ');
    for (let i = 0; i + 5 <= all.length; i++) if (materialNorm.includes(all.slice(i, i + 5).join(' '))) return true;
    return false;
  }

  /* Reemplaza menciones a letras ("la alternativa B") por el contenido de esa alternativa. */
  function fixLetterRefs(expl, opts) {
    const snip = k => '«' + (opts[k].length > 60 ? opts[k].slice(0, 57).trim() + '…' : opts[k]) + '»';
    return String(expl || '')
      .replace(/\b(?:la\s+)?(?:alternativa|opci[oó]n|respuesta|letra|inciso|literal)\s*\(?([A-Ea-e])\)?(?![\wáéíóú])/gi, (m, l) => (/^[A-ZÁÉÍÓÚ]/.test(m) ? 'La' : 'la') + ' alternativa ' + snip(LETTERS.indexOf(l.toUpperCase())))
      .replace(/\b([Ll]a)\s+([A-E])(?=[\s,.;:)])/g, (m, la, l) => la + ' alternativa ' + snip(LETTERS.indexOf(l)))
      .replace(/(^|[\s(])\(?([A-E])\)\s/g, (m, pre, l) => pre + snip(LETTERS.indexOf(l)) + ' ');
  }

  /* Valida y limpia las preguntas devueltas por la IA. Con "material", descarta las que no se apoyan en él. */
  function validate(raw, existingStems, material, stats) {
    const st = stats || {};
    st.raw = st.raw || 0; st.ok = st.ok || 0; st.ungrounded = st.ungrounded || 0; st.malformed = st.malformed || 0; st.lengthCue = st.lengthCue || 0;
    const seen = new Set((existingStems || []).map(norm));
    const list = Array.isArray(raw) ? raw : (raw && (raw.preguntas || raw.questions)) || [];
    const mNorm = material ? norm(material) : null;
    const mWords = material ? new Set(mNorm.split(' ')) : null;
    const out = [];
    for (const q of list) {
      st.raw++;
      if (!q || typeof q !== 'object') { st.malformed++; continue; }
      const stem = String(q.enunciado || q.pregunta || '').trim();
      const opts = (q.alternativas || q.opciones || []).map(o => String(o || '').replace(/^\s*\(?[A-Ea-e][\)\.\-:]\s+/, '').trim());
      let c = Number(q.correcta);
      if (typeof q.correcta === 'string' && /^[A-Ea-e]$/.test(q.correcta.trim())) c = LETTERS.indexOf(q.correcta.trim().toUpperCase());
      if (!stem || stem.length < 25 || opts.length !== 5 || !(c >= 0 && c <= 4) || opts.some(o => !o)) { st.malformed++; continue; }
      if (new Set(opts.map(norm)).size !== 5) { st.malformed++; continue; }
      if (opts.some(o => /^(todas|ninguna)\s+(las|de las)\s+anteriores|^[a-e]\s+y\s+[a-e]\b/i.test(o))) { st.malformed++; continue; }
      // pista de longitud: la correcta mucho más larga que todas las demás
      const lens = opts.map(o => o.length), others = lens.filter((_, i) => i !== c);
      if (lens[c] > Math.max(...others) * 1.45 && lens[c] - Math.max(...others) > 25) { st.lengthCue++; continue; }
      const cita = String(q.cita || '').trim().replace(/^["“«]|["”»]$/g, '');
      if (mNorm && !grounded(cita, mNorm, mWords)) { st.ungrounded++; continue; }
      const key = norm(stem);
      if (seen.has(key)) { st.malformed++; continue; }
      seen.add(key);
      st.ok++;
      out.push({
        id: uid(), enunciado: stem, alternativas: opts, correcta: c,
        explicacion: fixLetterRefs(String(q.explicacion || '').trim(), opts),
        cita, tema: String(q.tema || 'General').trim().slice(0, 60) || 'General',
        tipo: String(q.tipo || '').trim().slice(0, 60)
      });
    }
    return out;
  }

  function rnd(n) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
    return Math.floor(Math.random() * n);
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* Orquesta la generación por tandas y completa lo que falte.
     batch(k, of, count, avoidStems) → Promise<preguntas validadas> */
  async function orchestrate(n, existingStems, batch, onStep, profile) {
    const p = Object.assign({}, DEFAULT_PROFILE, profile || {});
    const size = Math.max(1, p.batch);
    let got = [], done = 0, fatal = null, lastErr = null;
    const calls = Math.ceil(n / size);
    const avoid = () => (existingStems || []).concat(got.map(q => q.enunciado));
    const total = calls + 2;
    const run = async (k, of, count) => {
      try {
        const qs = await batch(k, of, count, avoid());
        const seen = new Set(avoid().map(norm));
        got = got.concat(qs.filter(q => { const kk = norm(q.enunciado); if (seen.has(kk)) return false; seen.add(kk); return true; }));
      } catch (e) { lastErr = e; if (e && e.fatal) fatal = e; }
      done++; onStep && onStep(6 + Math.min(1, done / total) * 88, `Redactando y verificando contra el material… ${Math.min(got.length, n)} de ${n} preguntas listas`);
    };
    onStep && onStep(6, `Redactando ${n} preguntas con alternativas de mínima diferencia…`);
    let i = 0;
    await Promise.all(Array.from({ length: Math.max(1, p.conc) }, async () => {
      while (i < calls && !fatal) { const k = i++; await run(k, calls, Math.min(size, n - k * size)); }
    }));
    for (let r = 0; r < 3 && got.length < n && !fatal; r++) {
      onStep && onStep(90, `Completando las ${n - got.length} preguntas que faltan…`);
      await run(calls + r, calls + 3, Math.min(size, n - got.length));
    }
    if (!got.length) throw (fatal || lastErr || new Error('Ninguna pregunta superó la verificación contra tu material (cada respuesta debe apoyarse en una cita literal). Intenta de nuevo; si persiste, revisa que el material tenga texto legible.'));
    return got.slice(0, n);
  }

  /* Arma un intento: elige preguntas (prioriza las menos vistas), baraja el orden
     y reparte la posición de la correcta de forma equilibrada A–E. */
  function buildAttempt(bank, n, seenCount) {
    const sc = seenCount || {};
    const pool = shuffle(bank).sort((a, b) => (sc[a.id] || 0) - (sc[b.id] || 0));
    const chosen = shuffle(pool.slice(0, Math.min(n, pool.length)));
    let positions = [];
    while (positions.length < chosen.length) positions = positions.concat(shuffle([0, 1, 2, 3, 4]));
    positions = shuffle(positions.slice(0, chosen.length));
    return chosen.map((q, i) => {
      const target = positions[i];
      const wrong = shuffle(q.alternativas.filter((_, k) => k !== q.correcta));
      const opts = []; let w = 0;
      for (let k = 0; k < 5; k++) opts.push(k === target ? q.alternativas[q.correcta] : wrong[w++]);
      return { qid: q.id, enunciado: q.enunciado, alternativas: opts, correcta: target,
        explicacion: q.explicacion, cita: q.cita, tema: q.tema, tipo: q.tipo };
    });
  }

  /* Nota vigesimal (0–20), porcentaje y desglose por tema. */
  function grade(items, answers, penalty) {
    let ok = 0, blank = 0; const temas = {};
    items.forEach((q, i) => {
      const a = answers[i], t = q.tema || 'General';
      temas[t] = temas[t] || { ok: 0, total: 0 }; temas[t].total++;
      if (a == null) blank++; else if (a === q.correcta) { ok++; temas[t].ok++; }
    });
    const total = items.length, bad = total - ok - blank;
    const pts = penalty ? Math.max(0, ok - bad * 0.25) : ok;
    return { ok, bad, blank, total, pct: total ? Math.round(ok * 1000 / total) / 10 : 0,
      nota: total ? Math.round(pts * 200 / total) / 10 : 0, temas };
  }

  return { BATCH, DEFAULT_PROFILE, sliceFor, buildPrompt, extractJson, validate, grounded, fixLetterRefs, orchestrate, shuffle, buildAttempt, grade, norm, uid };
});
