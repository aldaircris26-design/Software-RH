import Anthropic from '@anthropic-ai/sdk';

/*
 * Proveedor de IA configurable en .env:
 *   GEMINI_API_KEY     → Google Gemini (tiene plan gratuito)
 *   ANTHROPIC_API_KEY  → Claude
 *   IA_PROVEEDOR       → "gemini" o "anthropic" para forzar uno (opcional)
 * Sin ninguna llave el sistema funciona solo con reglas.
 */
const MODELOS = {
  gemini: () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  anthropic: () => process.env.IA_MODEL || 'claude-haiku-5-5',
};

function proveedor() {
  const forzado = (process.env.IA_PROVEEDOR || '').toLowerCase();
  if (forzado === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (forzado === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return null;
}

export const iaDisponible = () => Boolean(proveedor());

export function estadoIA() {
  const p = proveedor();
  return {
    disponible: Boolean(p),
    proveedor: p === 'gemini' ? 'Google Gemini' : p === 'anthropic' ? 'Claude (Anthropic)' : null,
    modelo: p ? MODELOS[p]() : null,
    gratuito: p === 'gemini',
  };
}

export class ErrorIA extends Error {}

// ---------- Google Gemini (API REST) ----------
async function gemini({ system, texto, archivo, maxTokens }) {
  const parts = [];
  if (archivo) parts.push({ inline_data: { mime_type: archivo.mime, data: archivo.base64 } });
  parts.push({ text: texto });

  const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const url = `${base}/v1beta/models/${MODELOS.gemini()}:generateContent`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: maxTokens },
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (e) {
    throw new ErrorIA(e.name === 'TimeoutError' ? 'Gemini tardó demasiado en responder' : `No se pudo contactar a Gemini: ${e.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429) throw new ErrorIA('Se alcanzó el límite gratuito de Gemini por ahora. Intenta en un minuto o mañana.');
    if (res.status === 400 && /API key/i.test(data.error?.message ?? '')) throw new ErrorIA('La llave de Gemini no es válida');
    if (res.status === 403) throw new ErrorIA('La llave de Gemini no tiene permiso para este modelo');
    if (res.status === 404) throw new ErrorIA(`El modelo ${MODELOS.gemini()} no existe; revisa GEMINI_MODEL`);
    throw new ErrorIA(`Gemini respondió con error ${res.status}: ${data.error?.message ?? 'sin detalle'}`);
  }
  const texto2 = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!texto2) throw new ErrorIA('Gemini no devolvió contenido (puede haberlo bloqueado su filtro de seguridad)');
  return texto2;
}

// ---------- Claude (Anthropic) ----------
let clienteAnthropic;
async function anthropic({ system, texto, archivo, maxTokens }) {
  clienteAnthropic ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const content = [];
  if (archivo) {
    content.push(archivo.mime === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: archivo.base64 } }
      : { type: 'image', source: { type: 'base64', media_type: archivo.mime, data: archivo.base64 } });
  }
  content.push({ type: 'text', text: texto });
  try {
    const resp = await clienteAnthropic.messages.create({
      model: MODELOS.anthropic(), max_tokens: maxTokens, system, messages: [{ role: 'user', content }],
    });
    return resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  } catch (e) {
    if (e.status === 429) throw new ErrorIA('Se alcanzó el límite de uso de Claude; intenta más tarde');
    if (e.status === 401) throw new ErrorIA('La llave de Claude no es válida');
    throw new ErrorIA(`Claude respondió con error: ${e.message}`);
  }
}

function aJSON(texto) {
  const limpio = texto.replace(/```(?:json)?/g, '').trim();
  const inicio = limpio.search(/[[{]/);
  try {
    return JSON.parse(limpio.slice(inicio));
  } catch {
    throw new ErrorIA('La IA respondió en un formato que no se pudo leer');
  }
}

// Pide una respuesta JSON. archivo = { mime, base64 } opcional (PDF o imagen)
export async function pedirJSON({ system, texto, archivo, maxTokens = 1500 }) {
  const p = proveedor();
  if (!p) throw new ErrorIA('No hay IA configurada');
  const respuesta = p === 'gemini'
    ? await gemini({ system, texto, archivo, maxTokens })
    : await anthropic({ system, texto, archivo, maxTokens });
  return aJSON(respuesta);
}

// Prueba rápida desde la pantalla de administración
export async function probarIA() {
  const estado = estadoIA();
  if (!estado.disponible) return { ...estado, ok: false, mensaje: 'No hay llave de IA configurada en el servidor.' };
  const inicio = Date.now();
  try {
    const r = await pedirJSON({
      system: 'Responde solo con JSON.',
      texto: 'Devuelve {"ok": true, "saludo": "<un saludo corto en español>"}',
      maxTokens: 100,
    });
    return { ...estado, ok: r.ok === true, mensaje: r.saludo ?? 'Respondió correctamente', ms: Date.now() - inicio };
  } catch (e) {
    return { ...estado, ok: false, mensaje: e.message, ms: Date.now() - inicio };
  }
}
