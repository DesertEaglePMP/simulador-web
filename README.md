# Simulador Académico — Web

Simulador de exámenes de máxima dificultad, **100 % gratuito**. El estudiante sube su material (PDF, Word, PowerPoint, audio, video, imágenes o texto) y la IA redacta preguntas de **5 alternativas casi idénticas**, basadas **exclusivamente** en ese material. Cada intento baraja el orden de las preguntas y el de las alternativas, y reparte la respuesta correcta de forma equilibrada entre A y E.

**Funciones:**
- **Simuladores por tema**: crea un simulador (por ejemplo, *Derecho de Obligaciones* o *Certificación PMP*) que guarda todos sus cuestionarios, con estadísticas e historial propios y un **simulacro general** que mezcla las preguntas de todos ellos. Los cuestionarios se pueden mover entre simuladores.
- Registro con correo y contraseña.
- **Banco de preguntas grande** por material (40 al inicio, ampliable con 10/20/40 más). Cada simulacro toma **20 preguntas al azar** del banco; también puedes elegir 30, 40, 50 o **todo el banco**.
- **Agregar material** a un banco existente: las preguntas nuevas se generan solo con el material nuevo y se suman al banco.
- **Importar cuestionarios** hechos con otra IA o herramienta: Word, PDF, Excel, CSV, JSON o texto pegado. Si el formato es raro, **Ordenar con IA** los organiza sin cambiarlos.
- Tipos de pregunta de alta complejidad: **casos prácticos**, **completar definiciones o textos** (I, II, III) y **verdadero/falso de varios enunciados** en una sola pregunta, todas con 5 alternativas casi idénticas. Se puede filtrar el simulacro por tipo.
- **Corrección inmediata** opcional: al marcar ves ✓ verde o ✗ roja, cuál era la correcta y la explicación.
- Modo examen cronometrado, descuento opcional de ¼ por error, nota vigesimal (0–20), rendimiento por tema, revisión con cita literal del material e historial.
- **Corregir preguntas**: desde el banco, desde la revisión de resultados o en pleno examen (con corrección inmediata) puedes editar el enunciado, las alternativas, la respuesta correcta y la explicación.
- **Revisión automática por IA**: cada tanda generada pasa por un segundo "revisor" que comprueba cada pregunta contra el material y la corrige o la descarta.
- **Importación sin pérdidas**: se importan todas las preguntas; las que tienen algún problema (por ejemplo, sin respuesta marcada) se muestran para corregirlas antes de agregarlas. Plantillas oficiales en `public/plantillas/` (Excel y Word).
- Simulacros de **10, 20, 30, 40, 50, todo el banco u otro número**. Un cuestionario importado usa por defecto **todas** sus preguntas.
- **Ver banco**: buscar, corregir y eliminar preguntas.
- **Apariencia**: colores de la presentación Beamer (petróleo) por defecto, tema claro, oscuro o automático, y otros 3 colores.
- El examen en curso se guarda solo y se puede retomar. Instalable como app (Android, iPhone, PC).

## Todo gratis: qué necesitas

| Servicio | Para qué | Plan gratuito | Tarjeta |
|---|---|---|---|
| [GitHub](https://github.com) | Guardar el código | Repositorios ilimitados | No |
| [Vercel](https://vercel.com) (Hobby) | Publicar la web y la API | Gratis para uso personal y no comercial | No |
| [Neon](https://neon.tech) | Base de datos Postgres | 1 GB por proyecto, sin vencimiento | No |
| [Google AI Studio](https://aistudio.google.com/apikey) | IA Gemini: genera preguntas, lee PDF escaneados y transcribe audio | Plan gratuito permanente con límites diarios | No |
| [Groq](https://console.groq.com/keys) (opcional) | IA de respaldo y transcripción con Whisper | Plan gratuito con límites diarios | No |

**Límites del plan gratuito:** si se agota la cuota de un modelo, el simulador pasa solo al siguiente modelo gratuito (y a Groq, si lo configuraste). Si se agotan todos, avisa que esperes un minuto o hasta el día siguiente: nunca se genera un cobro. Para un estudiante o un grupo pequeño alcanza de sobra.

**Privacidad:** en el plan gratuito, Google puede usar el contenido enviado para mejorar sus servicios. La app lo advierte al subir material: no subas datos personales ni confidenciales.

## Cómo garantiza la dificultad y la fidelidad al material

1. El material se lee en el propio dispositivo (PDF, Word, PPT, audio → texto) y solo viaja el texto.
2. La IA recibe instrucciones de examinador de concurso: casos prácticos, excepciones, requisitos concurrentes y plazos, con 4 distractores que difieren de la correcta en un solo matiz.
3. **Verificación automática** de cada pregunta antes de guardarla:
   - La **cita** que la sustenta debe estar literalmente en tu material. Si no está, la pregunta se descarta: así se eliminan las preguntas inventadas.
   - Se descartan las preguntas donde la correcta delata por ser mucho más larga.
   - Se descartan las que tienen formato defectuoso, alternativas repetidas, "todas las anteriores" o preguntas ya existentes en el banco.
   - Las explicaciones que mencionan letras ("la B") se reescriben con el contenido de la alternativa, porque las letras cambian en cada intento.
4. Si tras los descartes faltan preguntas, el simulador pide más automáticamente.

## Publicar en Vercel (paso a paso, gratis)

1. **Clave de IA:** entra a [aistudio.google.com/apikey](https://aistudio.google.com/apikey) con tu cuenta de Google → **Create API key** → cópiala. (Opcional: crea también una en [console.groq.com/keys](https://console.groq.com/keys).)
2. **Sube esta carpeta a GitHub** como repositorio nuevo, por ejemplo `simulador-web`. Desde la web de GitHub: *New repository* → *uploading an existing file* → arrastra el contenido de la carpeta.
3. En [vercel.com](https://vercel.com), entra con GitHub → **Add New… → Project** → importa el repositorio. No cambies la configuración de compilación: `vercel.json` ya la define.
4. **Base de datos:** antes o después del primer despliegue, en el proyecto → **Storage → Create Database → Neon** → plan *Free*. Vercel agrega `DATABASE_URL` sola. Las tablas se crean en el primer uso. (Alternativa: crea la base en [neon.tech](https://neon.tech) y pega su cadena de conexión.)
5. **Variables de entorno** (Settings → Environment Variables):

   | Variable | Obligatoria | Valor |
   |---|---|---|
   | `GEMINI_API_KEY` | Sí | La clave del paso 1 |
   | `JWT_SECRET` | Sí | Una cadena larga y aleatoria (por ejemplo, de [randomkeygen.com](https://randomkeygen.com) o con `openssl rand -hex 48`) |
   | `DATABASE_URL` | Sí | La agrega Vercel en el paso 4 |
   | `GROQ_API_KEY` | No | Respaldo de IA y transcripción Whisper |

6. **Deployments → Redeploy.** Tu web queda en `https://tu-proyecto.vercel.app`.

> Cada tanda de preguntas es una petición independiente, así que cada llamada termina dentro del límite de 300 s de las funciones gratuitas de Vercel. Los materiales grandes se suben en partes para respetar el límite de 4,5 MB por petición.

## Otras plataformas gratuitas

Es una app Node estándar (`npm start`, puerto en `PORT`):

- **Render** (plan gratuito): *New Web Service* → repositorio → *Start command* `npm start` → mismas variables de entorno, con `DATABASE_URL` de Neon. Se duerme tras un rato sin uso y tarda unos segundos en despertar.
- **Koyeb / Fly.io / Railway:** igual, siempre que sus planes gratuitos sigan vigentes.
- **Tu computadora o un VPS:** `npm install && npm start`. Sin `DATABASE_URL` usa SQLite en `./data/`.

## Probar en tu computadora

```bash
npm install
cp .env.example .env      # pega tu GEMINI_API_KEY
npm start                 # http://localhost:3000
npm run dev               # modo prueba con preguntas simuladas, sin clave de IA
```

Requiere Node 22.5 o superior.

## Actualizar una versión nueva en GitHub

1. Abre tu repositorio `simulador-web` en GitHub → **Add file** → **Upload files**.
2. Arrastra **todo el contenido** de la carpeta `simulador-web` nueva (reemplaza los archivos con el mismo nombre).
3. **Commit changes**. Vercel publica la nueva versión solo en 1–2 minutos.

## Enlazar la app de Android

Cuando el repositorio `simulador-app` publique su APK, edita `public/config.js`:

```js
window.SIM_APK_URL = 'https://github.com/TU-USUARIO/simulador-app/releases/latest/download/simulador-academico.apk';
```

Aparecerá el botón **Instalar app** con la descarga directa en Android. En iPhone, el mismo botón explica cómo instalarla desde Safari.

## Seguridad

- Contraseñas con bcrypt; sesiones JWT de 30 días; límite de intentos de acceso y registro.
- Cada usuario solo puede ver sus materiales, preguntas y notas.
- Las claves de IA viven solo en el servidor y nunca llegan al navegador.

## Estructura

```
api/index.js          entrada serverless para Vercel
server/app.js         rutas de la API
server/ai.js          Gemini + Groq (gratuitos) con cambio automático de modelo
server/db.js          Postgres (Neon) o SQLite local
server/engine.js      motor: prompts, verificación contra el material, aleatorización, nota
public/               web (index.html, PWA, íconos, lectores de archivos en vendor/)
server.js             servidor para tu computadora u otras plataformas
```

`public/index.html` y `server/engine.js` se generan desde la carpeta `shared/` del paquete completo con `node build.js`. Si solo tienes esta carpeta, puedes editarlos directamente.
