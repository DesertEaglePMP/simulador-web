/* Motor compartido del Simulador: prompts, validación, verificación contra el material,
   aleatorización y calificación. Lo usan el navegador (web/app) y el servidor (Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BATCH = 10;                          // preguntas por llamada (por defecto)
  const DEFAULT_PROFILE = { batch: 10, sliceChars: 45000, fullLimit: 90000, conc: 2 };
  const LETTERS = 'ABCDEF';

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

1. FUENTE ÚNICA Y EXACTITUD (lo más importante)
- Todo lo que preguntes y la alternativa correcta deben poder verificarse en el MATERIAL. Prohibido usar conocimiento externo, normas, autores, fechas o datos que no estén escritos en él.
- Antes de redactar cada pregunta, localiza en el MATERIAL la frase exacta que la responde. Si no la encuentras, no hagas esa pregunta.
- La correcta debe coincidir en su sentido con el MATERIAL, sin ampliarlo ni recortarlo. Cada distractor debe ser FALSO según el MATERIAL (contradecirlo o alterarlo), nunca "también correcto" ni "parcialmente correcto".
- Usa los mismos términos técnicos, números de artículos, plazos, nombres y fechas que aparecen en el MATERIAL; no los parafrasees de forma que cambie su significado.
- No preguntes por opiniones, ejemplos ni datos que el material solo menciona de pasada sin explicarlos.
- ${where}
${focus ? `- Enfoque pedido por el estudiante: ${focus}\n` : ''}
2. DIFICULTAD EXTREMA
- Nada de memoria literal simple: exige análisis, aplicación a casos hipotéticos construidos con hechos y reglas del material, integración de varias partes, excepciones, requisitos concurrentes, plazos, sujetos, consecuencias y matices.
- Varía el tipo de pregunta entre: ${tipos}.
- Enunciados precisos, sin ambigüedad y autosuficientes; si planteas un caso, incluye todos los hechos necesarios para resolverlo con el material.
- No uses dobles negaciones ni enunciados que admitan dos lecturas.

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

4. FORMATOS (mézclalos obligatoriamente en esta tanda)
- "caso": caso práctico o análisis con 5 alternativas de texto, como arriba.
- "completar": el enunciado reproduce una definición o un pasaje del material con 2 o 3 espacios en blanco marcados "______ (I)", "______ (II)", "______ (III)". Cada alternativa da la combinación completa con el formato "I. término – II. término – III. término"; los distractores cambian uno o dos términos por otros conceptos reales del material.
- "verdadero-falso": el enunciado pide determinar la verdad (V) o falsedad (F) de 4 o 5 afirmaciones numeradas I., II., III., IV., V., cada una en su propia línea (separa cada afirmación con un salto de línea). Cada afirmación es un matiz fino del material (un plazo, un sujeto, una excepción alterada). Las alternativas son secuencias en el mismo orden, por ejemplo "V F V V"; los distractores difieren de la correcta en una o dos posiciones.
- Distribución en esta tanda de ${n}: al menos ${Math.max(1, Math.round(n * 0.2))} de "completar", al menos ${Math.max(1, Math.round(n * 0.2))} de "verdadero-falso" y el resto de "caso".

5. EXPLICACIÓN Y CITA (obligatorias)
- "explicacion": por qué la correcta lo es y por qué falla cada distractor, máximo 110 palabras. NUNCA menciones letras ni posiciones ("la A", "la opción C", "la primera"): las alternativas se barajan. Refiérete a su contenido, por ejemplo: la que dice "solo de forma expresa" falla porque…
- "cita": copia LITERAL, palabra por palabra, de 10 a 40 palabras del MATERIAL que sustentan la respuesta correcta. Debe aparecer tal cual en el material.
- "tema": subtema en 2 a 5 palabras.
- "tipo": "caso", "completar" o "verdadero-falso".
- En "verdadero-falso", la explicación indica por qué cada afirmación es V o F.

6. CONTROL FINAL (hazlo antes de responder; si una pregunta falla, reescríbela o reemplázala)
- ¿La cita está copiada literalmente del MATERIAL y prueba la respuesta correcta?
- ¿La alternativa marcada en "correcta" es realmente la correcta (revisa el índice 0–4)?
- ¿Cada distractor es claramente falso según el MATERIAL?
- En "verdadero-falso": ¿cada afirmación es V o F sin discusión según el MATERIAL, y la secuencia correcta coincide con tu análisis?
- En "completar": ¿los términos correctos están literalmente en el MATERIAL?
- ¿Hay pistas de longitud o de gramática? Elimínalas.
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

  /* Segunda pasada: un revisor independiente comprueba cada pregunta contra el material y la corrige o la descarta. */
  function buildReviewPrompt(questions, materialText) {
    const qs = questions.map((q, i) => ({ i, enunciado: q.enunciado, alternativas: q.alternativas, correcta: q.correcta, cita: q.cita, tipo: q.tipo }));
    return `Eres un revisor experto y muy exigente de exámenes. Revisa cada pregunta SOLO contra el MATERIAL (no uses conocimiento externo).
Para cada pregunta decide:
- "ok": la alternativa indicada en "correcta" (índice 0–4) es la única correcta según el material y todas las demás son falsas.
- "corregir": la pregunta es válida pero el índice "correcta" está mal, o una alternativa necesita un ajuste mínimo para que haya UNA sola correcta. Devuelve el índice correcto y, si cambiaste alternativas, las 5 alternativas corregidas.
- "descartar": la pregunta no se puede responder con el material, tiene dos o más correctas que no se pueden arreglar con un ajuste mínimo, es ambigua o contiene datos ajenos al material.
En "verdadero-falso" evalúa cada afirmación por separado y verifica la secuencia completa. En "completar" verifica que los términos correctos estén en el material.
Responde SOLO con JSON: {"revision":[{"i":0,"veredicto":"ok|corregir|descartar","correcta":0,"alternativas":null,"motivo":"breve"}]}

PREGUNTAS:
${JSON.stringify(qs)}

MATERIAL:
<<<
${materialText}
>>>`;
  }
  function applyReview(questions, raw, stats) {
    const st = stats || {}; st.reviewed = 0; st.fixed = 0; st.dropped = 0;
    const list = (raw && (raw.revision || raw.revisiones)) || (Array.isArray(raw) ? raw : null);
    if (!list) return questions; // si la revisión falla, se conservan las preguntas ya validadas
    const byI = new Map(list.map(r => [Number(r.i), r]));
    const out = [];
    questions.forEach((q, i) => {
      const r = byI.get(i); if (!r) { out.push(q); return; }
      st.reviewed++;
      const v = String(r.veredicto || '').toLowerCase();
      if (v.startsWith('descart')) { st.dropped++; return; }
      if (v.startsWith('correg')) {
        const nq = Object.assign({}, q);
        if (Array.isArray(r.alternativas) && r.alternativas.length === q.alternativas.length && r.alternativas.every(Boolean)) nq.alternativas = r.alternativas.map(o => String(o).replace(/^\s*\(?[A-Ea-e][\)\.\-:]\s+/, '').trim());
        const c = Number(r.correcta);
        if (c >= 0 && c < nq.alternativas.length) nq.correcta = c;
        if (new Set(nq.alternativas.map(norm)).size !== nq.alternativas.length) { st.dropped++; return; }
        if (nq.correcta !== q.correcta || nq.alternativas !== q.alternativas) nq.explicacion = (r.motivo ? 'Revisión: ' + String(r.motivo).trim() + ' ' : '') + q.explicacion;
        st.fixed++; out.push(nq); return;
      }
      out.push(q);
    });
    return out;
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
      const tipoN = norm(q.tipo || '');
      const isVF = /verdadero|falso/.test(tipoN) || opts.every(o => /^[VF](\s*[-–,]?\s*[VF]){2,}$/i.test(o.trim()));
      // pista de longitud: la correcta mucho más larga que todas las demás
      const lens = opts.map(o => o.length), others = lens.filter((_, i) => i !== c);
      if (!isVF && lens[c] > Math.max(...others) * 1.45 && lens[c] - Math.max(...others) > 25) { st.lengthCue++; continue; }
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
        tipo: isVF ? 'verdadero-falso' : /complet/.test(tipoN) ? 'completar' : (String(q.tipo || 'caso').trim().slice(0, 40) || 'caso'),
        origen: 'ia'
      });
    }
    return out;
  }

  /* ---------- Cuestionarios importados (Word, PDF, Excel, CSV, JSON, texto) ---------- */
  // Las importadas admiten de 2 a 6 alternativas y no exigen cita del material.
  function letterIndex(v, opts) {
    if (v == null) return -1;
    if (typeof v === 'number') return v >= 0 && v < opts.length ? v : (v >= 1 && v <= opts.length ? v - 1 : -1);
    const t = String(v).trim();
    const m = t.match(/^\(?([A-Fa-f])\)?[\.\)]?$/) || t.match(/^(?:alternativa|opci[oó]n|letra|respuesta)?\s*\(?([A-Fa-f])\)?[\.\)]?\s*$/i);
    if (m) { const k = LETTERS.indexOf(m[1].toUpperCase()); return k < opts.length ? k : -1; }
    if (/^\d+$/.test(t)) { const k = +t; return k >= 1 && k <= opts.length ? k - 1 : -1; }
    const tn = norm(t.replace(/^\(?[A-Fa-f][\)\.\-:]\s+/, ''));
    const k = opts.findIndex(o => norm(o) === tn);
    if (k >= 0) return k;
    if (/^(v|verdadero|true)$/i.test(t)) return opts.findIndex(o => /^verdadero$|^v$/i.test(o.trim()));
    if (/^(f|falso|false)$/i.test(t)) return opts.findIndex(o => /^falso$|^f$/i.test(o.trim()));
    return -1;
  }
  // existing: claves "enunciado|alternativas" (o solo enunciados) ya presentes en el banco.
  function qKey(stem, opts) { return norm(stem) + '|' + norm((opts || []).join('|')); }
  function cleanOpt(o) { return String(o == null ? '' : o).replace(/^\s*\(?[A-Fa-f]\s*[\)\.\-:–]+\s*/, '').replace(/^[\-–\s]+/, '').trim(); }
  function validateImported(list, existing, stats) {
    const st = stats || {}; st.ok = 0; st.noAnswer = 0; st.bad = 0; st.dup = 0; st.problems = [];
    const seen = new Set((existing || []).map(x => typeof x === 'string' ? (x.includes('|') ? x : null) : qKey(x.enunciado, x.alternativas)).filter(Boolean));
    const out = [];
    const items = Array.isArray(list) ? list : (list && (list.preguntas || list.questions)) || [];
    items.forEach((q, idx) => {
      if (!q) { st.bad++; return; }
      const stem = String(q.enunciado || q.pregunta || q.question || '').replace(/^[\-–\.\s]+/, '').trim();
      const opts = (q.alternativas || q.opciones || q.options || []).map(cleanOpt).filter(Boolean);
      const num = q.num || idx + 1;
      const problem = reason => { st.problems.push({ idx, num, enunciado: stem, alternativas: opts, correcta: null, explicacion: String(q.explicacion || ''), tema: String(q.tema || ''), reason }); };
      if (!stem) { st.bad++; return; }
      if (opts.length < 2) { st.bad++; problem('tiene menos de 2 alternativas'); return; }
      if (opts.length > 6) { st.bad++; problem('tiene más de 6 alternativas'); return; }
      const c = letterIndex(q.correcta != null ? q.correcta : (q.respuesta != null ? q.respuesta : q.answer), opts);
      if (c < 0) { st.noAnswer++; problem('no se identificó la respuesta correcta'); return; }
      const key = qKey(stem, opts);
      if (seen.has(key)) { st.dup++; return; }
      seen.add(key);
      st.ok++;
      out.push({ id: uid(), enunciado: stem.slice(0, 4000), alternativas: opts.map(o => o.slice(0, 1000)), correcta: c,
        explicacion: fixLetterRefs(String(q.explicacion || q.justificacion || q.explanation || '').trim().slice(0, 3000), opts),
        cita: String(q.cita || '').trim().slice(0, 600), tema: String(q.tema || q.topic || 'Importadas').trim().slice(0, 60) || 'Importadas',
        tipo: opts.length === 2 && opts.every(o => /^(verdadero|falso|v|f)$/i.test(o)) ? 'verdadero-falso' : (/complet/i.test(q.tipo || '') ? 'completar' : /verdadero|falso/i.test(q.tipo || '') ? 'verdadero-falso' : 'importada'),
        origen: 'importada' });
    });
    return out;
  }

  /* Valida una pregunta editada a mano. Devuelve la pregunta limpia o lanza un error con el motivo. */
  function validateEdited(q) {
    const stem = String(q.enunciado || '').trim();
    const opts = (q.alternativas || []).map(o => String(o || '').trim()).filter(Boolean);
    if (stem.length < 5) throw new Error('Escribe el enunciado.');
    if (opts.length < 2) throw new Error('Debe tener al menos 2 alternativas.');
    if (opts.length > 6) throw new Error('Máximo 6 alternativas.');
    if (new Set(opts.map(norm)).size !== opts.length) throw new Error('Hay alternativas repetidas.');
    const c = Number(q.correcta);
    if (!(c >= 0 && c < opts.length)) throw new Error('Marca cuál es la alternativa correcta.');
    return Object.assign({}, q, { enunciado: stem, alternativas: opts, correcta: c, explicacion: String(q.explicacion || '').trim(), tema: String(q.tema || 'General').trim().slice(0, 60) || 'General', editada: true });
  }

  /* Lee cuestionarios escritos en texto libre: "1. Pregunta… a) … b) … Respuesta: c", opciones marcadas con *, (x) o ✓,
     o una clave al final ("1-c, 2-a" / "1. C"). */
  function parseQuestionnaireText(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const qs = []; let cur = null, mode = 'stem', inKey = false; const key = {};
    const qRe = /^\s*(?:pregunta|preg\.?|ítem|item|reactivo)?\s*(?:n[°ºo]\.?\s*)?(\d{1,3})\s*[\.\)\-:–]+\s*(.+)$/i;
    const oRe = /^\s*([\*✓✔]\s*)?\(?([a-fA-F])\s*[\)\.\-:–]+\s*(.+)$/;
    const aRe = /^\s*(?:respuesta|rpta|rspta|clave|correcta|soluci[oó]n|answer)(?:\s+correcta)?\s*[:\.\-=]\s*\(?([a-fA-F]|verdadero|falso|v|f)\b\)?(.*)$/i;
    const eRe = /^\s*(?:explicaci[oó]n|justificaci[oó]n|fundamento|sustento|comentario)\s*[:\.\-]\s*(.*)$/i;
    const keyHdr = /^\s*(clave(s)? de respuestas?|respuestas|solucionario|hoja de respuestas|clave)\s*:?\s*$/i;
    const push = () => { if (cur && cur.enunciado) qs.push(cur); cur = null; };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (keyHdr.test(line)) { push(); inKey = true; continue; }
      if (inKey) { let m, any = false; const re = /(\d{1,3})\s*[\.\-\)=:]\s*\(?([a-fA-F]|V|F)\b/g; while ((m = re.exec(line))) { key[+m[1]] = m[2]; any = true; } if (any) continue; inKey = false; }
      let m;
      if ((m = line.match(aRe)) && cur) { cur.correcta = m[1]; const rest = m[2].replace(/^[\s\)\.\-:]+/, '').trim(); if (rest && !cur.explicacion) cur.explicacion = rest; mode = 'after'; continue; }
      if ((m = line.match(eRe)) && cur) { cur.explicacion = m[1]; mode = 'expl'; continue; }
      if ((m = line.match(/^\s*(?:tema|unidad|cap[ií]tulo)\s*[:\-]\s*(.*)$/i)) && cur && mode !== 'stem') { cur.tema = m[1].trim(); mode = 'after'; continue; }
      if ((m = line.match(/^\s*tipo\s*[:\-]\s*(.*)$/i)) && cur && mode !== 'stem') { cur.tipo = m[1].trim(); mode = 'after'; continue; }
      if ((m = line.match(oRe)) && cur && (mode === 'stem' || mode === 'opts') && LETTERS.indexOf(m[2].toUpperCase()) === cur.alternativas.length) {
        let txt = m[3].trim().replace(/^[\-–\s]+/, ''); let mark = !!m[1];
        if (/\s*(\(x\)|\[x\]|✓|✔|\(correcta\)|\(respuesta\)|\*+)\s*$/i.test(txt)) { mark = true; txt = txt.replace(/\s*(\(x\)|\[x\]|✓|✔|\(correcta\)|\(respuesta\)|\*+)\s*$/i, ''); }
        if (mark) { cur.marks = (cur.marks || 0) + 1; cur.markIdx = cur.alternativas.length; }
        cur.alternativas.push(txt); mode = 'opts'; continue;
      }
      if ((m = line.match(qRe)) && (!cur || mode !== 'stem' || cur.alternativas.length || +m[1] === cur.num + 1)) { push(); cur = { num: +m[1], enunciado: m[2].trim().replace(/^[\-–\s]+/, ''), alternativas: [] }; mode = 'stem'; continue; }
      if (!cur) continue;
      if (mode === 'stem') cur.enunciado += '\n' + line;
      else if (mode === 'opts') cur.alternativas[cur.alternativas.length - 1] += ' ' + line;
      else if (mode === 'expl') cur.explicacion += ' ' + line;
    }
    push();
    for (const q of qs) {
      // una sola opción marcada (negrita, *, (x), ✓) = respuesta; si hay varias marcadas no se adivina
      if (q.correcta == null && q.marks === 1) q.correcta = q.markIdx;
      delete q.marks; delete q.markIdx;
      if (q.correcta == null && key[q.num] != null) q.correcta = key[q.num];
      if (q.alternativas.length === 0 && /verdadero|falso|\(\s*\)\s*$/i.test(q.enunciado)) q.alternativas = ['Verdadero', 'Falso'];
      if (q.correcta && /^(v|f)$/i.test(q.correcta) && q.alternativas.length === 2 && /verdadero/i.test(q.alternativas[0])) q.correcta = /^v$/i.test(q.correcta) ? 0 : 1;
    }
    return qs.filter(q => q.alternativas.length >= 2);
  }

  /* Filas de Excel/CSV → preguntas. Detecta encabezados (Pregunta, A…F, Correcta, Explicación, Tema). */
  function parseRows(rows) {
    rows = (rows || []).map(r => (r || []).map(c => (c == null ? '' : String(c)).trim())).filter(r => r.some(Boolean));
    if (!rows.length) return [];
    const h = rows[0].map(norm);
    const find = re => h.findIndex(x => re.test(x));
    let iq = find(/^(pregunta|enunciado|question|item|reactivo)/);
    const optIdx = [];
    for (const L of 'abcdef') { const k = h.findIndex(x => x === L || new RegExp('^(opcion|alternativa|option|respuesta|alt)\\s*' + L + '$').test(x)); if (k >= 0) optIdx.push(k); }
    let ic = find(/^(correcta|respuesta correcta|clave|answer|correct|rpta|respuesta)$/);
    const ie = find(/^(explicacion|justificacion|fundamento|explanation|retroalimentacion)/), it = find(/^(tema|topic|unidad|capitulo)/), ity = find(/^(tipo|type)$/);
    let body = rows.slice(1);
    if (iq < 0 || optIdx.length < 2 || ic < 0) {
      // sin encabezados reconocibles: Pregunta, A, B, C, D, (E), Correcta
      body = rows; iq = 0; ic = -1; optIdx.length = 0;
    }
    return body.map(r => {
      let opts, corr;
      if (ic >= 0) { opts = optIdx.map(k => r[k]).filter(Boolean); corr = r[ic]; }
      else { const cells = r.slice(1).filter(Boolean); corr = cells.pop(); opts = cells; }
      return { enunciado: r[iq], alternativas: opts, correcta: corr, explicacion: ie >= 0 ? r[ie] : '', tema: it >= 0 ? r[it] : '', tipo: ity >= 0 ? r[ity] : '' };
    });
  }

  /* Divide un cuestionario largo en partes que terminan entre preguntas (para que la IA no corte ninguna). */
  function splitQuestionnaire(text, size) {
    const lines = String(text || '').split('\n'); const parts = []; let cur = '';
    const qStart = /^\s*(?:pregunta|preg\.?|ítem|item|reactivo)?\s*(?:n[°ºo]\.?\s*)?\d{1,3}\s*[\.\)\-:–]+\s*\S/i;
    for (const l of lines) {
      if (cur.length > size && qStart.test(l)) { parts.push(cur); cur = ''; }
      cur += l + '\n';
      if (cur.length > size * 1.6) { parts.push(cur); cur = ''; }
    }
    if (cur.trim()) parts.push(cur);
    return parts;
  }

  function buildStructurePrompt(text) {
    return `Convierte el siguiente cuestionario a JSON. NO inventes preguntas, NO cambies el contenido, NO corrijas respuestas: solo estructura lo que está escrito.
- Incluye TODAS las preguntas del texto, sin omitir ninguna, en el mismo orden; "num" es su número original.
- Copia cada enunciado y sus alternativas tal cual (sin las letras iniciales).
- "correcta": índice (0 a 5) de la alternativa correcta según el propio texto (respuesta indicada, opción marcada o clave de respuestas). Si el texto no indica la respuesta, usa null.
- Si una pregunta es de verdadero/falso simple, usa alternativas ["Verdadero","Falso"].
- Incluye "explicacion" solo si el texto la trae.
Responde SOLO con JSON: {"preguntas":[{"num":1,"enunciado":"...","alternativas":["...","..."],"correcta":0,"explicacion":"","tema":""}]}

CUESTIONARIO:
<<<
${text}
>>>`;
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
      const count = q.alternativas.length;
      const keepOrder = q.tipo === 'verdadero-falso' && count === 2; // Verdadero / Falso siempre en ese orden
      const target = keepOrder ? q.correcta : count === 5 ? positions[i] : rnd(count);
      const wrong = shuffle(q.alternativas.filter((_, k) => k !== q.correcta));
      const opts = []; let w = 0;
      if (keepOrder) opts.push(...q.alternativas);
      else for (let k = 0; k < count; k++) opts.push(k === target ? q.alternativas[q.correcta] : wrong[w++]);
      return { qid: q.id, enunciado: q.enunciado, alternativas: opts, correcta: target,
        explicacion: q.explicacion, cita: q.cita, tema: q.tema, tipo: q.tipo, origen: q.origen };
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

  return { buildReviewPrompt, applyReview, LETTERS, validateImported, validateEdited, qKey, splitQuestionnaire, parseQuestionnaireText, parseRows, buildStructurePrompt, letterIndex, BATCH, DEFAULT_PROFILE, sliceFor, buildPrompt, extractJson, validate, grounded, fixLetterRefs, orchestrate, shuffle, buildAttempt, grade, norm, uid };
});
