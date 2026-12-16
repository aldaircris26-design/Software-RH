import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { iaDisponible, pedirJSON } from './cliente.js';

const RE = {
  curp: /\b([A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d)\b/,
  rfc: /\b([A-ZÑ&]{4}\d{6}[A-Z0-9]{3})\b/,
  nss: /\b(\d{11})\b/,
};

// Datos que se pueden deducir de la CURP
function datosDeCurp(curp) {
  if (!curp) return {};
  const [, aa, mm, dd] = curp.match(/^[A-Z]{4}(\d{2})(\d{2})(\d{2})/) ?? [];
  if (!aa) return {};
  const siglo = /\d/.test(curp[16]) ? '19' : '20';
  return {
    fecha_nacimiento: `${siglo}${aa}-${mm}-${dd}`,
    sexo: curp[10] === 'H' ? 'Hombre' : 'Mujer',
  };
}

function normalizar(d) {
  const limpio = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v || '');
  const datos = {
    nombres: limpio(d.nombres),
    primer_apellido: limpio(d.primer_apellido),
    segundo_apellido: limpio(d.segundo_apellido),
    curp: limpio(d.curp).toUpperCase(),
    rfc: limpio(d.rfc).toUpperCase(),
    nss: limpio(d.nss).replace(/\D/g, ''),
    domicilio: limpio(d.domicilio),
    codigo_postal: limpio(d.codigo_postal).replace(/\D/g, '').slice(0, 5),
  };
  const advertencias = [];
  if (datos.curp && !RE.curp.test(datos.curp)) advertencias.push('La CURP leída no tiene un formato válido; revísala.');
  if (datos.rfc && !RE.rfc.test(datos.rfc)) advertencias.push('El RFC leído no tiene 13 caracteres válidos; revísalo.');
  if (datos.nss && !/^\d{11}$/.test(datos.nss)) advertencias.push('El NSS leído no tiene 11 dígitos; revísalo.');
  if (datos.codigo_postal && !/^\d{5}$/.test(datos.codigo_postal)) datos.codigo_postal = '';
  if (datos.curp && datos.rfc && datos.curp.slice(0, 10) !== datos.rfc.slice(0, 10)) {
    advertencias.push('Los primeros 10 caracteres de la CURP y el RFC no coinciden; uno de los dos puede estar mal.');
  }
  for (const c of ['nombres', 'primer_apellido', 'curp', 'rfc', 'nss']) {
    if (!datos[c]) advertencias.push(`No se encontró el campo ${c.replace('_', ' ')}.`);
  }
  return { datos: { ...datos, ...datosDeCurp(datos.curp) }, advertencias };
}

// Respaldo sin IA: lee el texto de un PDF y busca etiquetas y patrones
function extraerPorReglas(texto) {
  const plano = texto.replace(/\r/g, '');
  const etiqueta = (...nombres) => {
    for (const n of nombres) {
      const m = plano.match(new RegExp(`${n}\\s*:?\\s*([A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜa-záéíóúñü ]+)`, 'i'));
      if (m) return m[1].split('\n')[0].trim();
    }
    return '';
  };
  const nssEtiquetado = plano.match(/(?:NSS|Seguridad Social)[^\d]{0,40}(\d[\d\s-]{9,14}\d)/i)?.[1]?.replace(/\D/g, '');
  return {
    nombres: etiqueta('Nombre\\s*\\(s\\)', 'Nombres?'),
    primer_apellido: etiqueta('Primer\\s+Apellido', 'Apellido\\s+Paterno'),
    segundo_apellido: etiqueta('Segundo\\s+Apellido', 'Apellido\\s+Materno'),
    curp: plano.toUpperCase().match(RE.curp)?.[1] ?? '',
    rfc: plano.toUpperCase().match(/RFC\s*:?\s*([A-ZÑ&]{4}\d{6}[A-Z0-9]{3})/)?.[1] ?? plano.toUpperCase().match(RE.rfc)?.[1] ?? '',
    nss: nssEtiquetado?.length === 11 ? nssEtiquetado : (plano.match(RE.nss)?.[1] ?? ''),
    ...domicilioCsf(plano),
  };
}

// Domicilio fiscal de la Constancia de Situación Fiscal del SAT (vienen como "Etiqueta: valor")
function domicilioCsf(plano) {
  const valor = (n) => plano.match(new RegExp(`${n}\\s*:\\s*([^\\n]+?)(?:\\s{2,}|\\n|$)`, 'i'))?.[1]?.trim() ?? '';
  const cp = plano.match(/C[óo]digo\s+Postal\s*:?\s*(\d{5})/i)?.[1] ?? '';
  const partes = [
    [valor('Tipo de Vialidad'), valor('Nombre de Vialidad')].filter(Boolean).join(' '),
    valor('N[úu]mero Exterior') && `No. ${valor('N[úu]mero Exterior')}`,
    valor('N[úu]mero Interior') && `Int. ${valor('N[úu]mero Interior')}`,
    valor('Nombre de la Colonia') && `Col. ${valor('Nombre de la Colonia')}`,
    valor('Nombre del Municipio o Demarcaci[óo]n Territorial'),
    valor('Nombre de la Entidad Federativa'),
  ].filter(Boolean);
  return { codigo_postal: cp, domicilio: partes.length >= 3 ? partes.join(', ') : '' };
}

// Extrae el texto de todas las páginas de un PDF (respetando saltos de línea)
async function textoDePdf(buffer) {
  const doc = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, verbosity: 0 }).promise;
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    let linea = '';
    let ultimaY = null;
    const lineas = [];
    for (const it of items) {
      const y = Math.round(it.transform[5]);
      if (ultimaY !== null && Math.abs(y - ultimaY) > 2) { lineas.push(linea); linea = ''; }
      linea += (linea && !linea.endsWith(' ') ? ' ' : '') + it.str;
      ultimaY = y;
    }
    lineas.push(linea);
    paginas.push(lineas.join('\n'));
  }
  return paginas.join('\n');
}

const PROMPT = `Eres un asistente de Recursos Humanos en México. Extraes datos de documentos de identidad
y laborales (CURP, Constancia de Situación Fiscal del SAT, constancia de NSS del IMSS, INE o formatos de alta).
Responde SOLO con un objeto JSON con estas llaves (usa "" si un dato no aparece; no inventes nada):
{"nombres": "", "primer_apellido": "", "segundo_apellido": "", "curp": "", "rfc": "", "nss": "", "domicilio": "", "codigo_postal": ""}
El NSS son 11 dígitos sin guiones. El RFC de persona física son 13 caracteres.
El domicilio (calle, número, colonia, municipio y estado en una línea) y el código postal de 5 dígitos vienen
en la INE, en la Constancia de Situación Fiscal o en un comprobante de domicilio.`;

export async function extraerDocumento(buffer, mimetype) {
  const esPdf = mimetype === 'application/pdf';
  const esImagen = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mimetype);
  if (!esPdf && !esImagen) {
    throw Object.assign(new Error('Sube un PDF o una imagen (PNG, JPG o WEBP)'), { status: 400 });
  }

  let avisoIA = null;
  if (iaDisponible()) {
    try {
      const crudo = await pedirJSON({
        system: PROMPT,
        texto: 'Extrae los datos de este documento.',
        archivo: { mime: mimetype, base64: buffer.toString('base64') },
      });
      return { metodo: 'ia', ...normalizar(crudo) };
    } catch (e) {
      console.error('Falló la extracción con IA, se usan reglas:', e.message);
      avisoIA = e.message;
      if (!esPdf) throw Object.assign(new Error(`No se pudo leer la imagen con IA: ${e.message}`), { status: 502 });
    }
  }

  if (!esPdf) {
    throw Object.assign(new Error('Para leer imágenes se necesita la IA (configura GEMINI_API_KEY en el .env del servidor). Sin IA solo se leen PDF con texto.'), { status: 422 });
  }
  const text = await textoDePdf(buffer);
  if (!text.trim()) {
    throw Object.assign(new Error('El PDF no tiene texto (parece escaneado). Para leerlo se necesita la IA.'), { status: 422 });
  }
  const r = normalizar(extraerPorReglas(text));
  if (avisoIA) r.advertencias.unshift(`La IA no respondió (${avisoIA}); se leyó por reglas.`);
  return { metodo: 'reglas', ...r };
}
