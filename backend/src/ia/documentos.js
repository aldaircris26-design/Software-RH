import { iaDisponible, pedirJSON, ErrorIA } from './cliente.js';

const TIPOS_PERMITIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export async function extraerDocumento(buffer, mime) {
  if (!iaDisponible()) {
    throw new ErrorIA('La IA no está configurada. Agrega GEMINI_API_KEY o ANTHROPIC_API_KEY en el .env del servidor.');
  }
  if (!TIPOS_PERMITIDOS.has(mime)) {
    throw new ErrorIA(`Formato no soportado (${mime}). Sube un PDF o imagen (JPG, PNG, WEBP).`);
  }

  const base64 = buffer.toString('base64');

  const datos = await pedirJSON({
    system: `Eres un asistente experto en Recursos Humanos en México. Extraes datos personales y fiscales de documentos oficiales de empleados (INE/IFE, Constancia de Situación Fiscal del SAT, hoja rosa o comprobante del IMSS/NSS, CURP, comprobante de domicilio, etc.).
Responde ÚNICAMENTE con un objeto JSON válido con esta estructura exacta (usa null en los campos que no aparezcan en el documento, sin inventar datos):
{
  "tipo_documento": "INE | CONSTANCIA_FISCAL | NSS_IMSS | CURP | COMPROBANTE_DOMICILIO | OTRO",
  "nombres": "string o null",
  "primer_apellido": "string o null",
  "segundo_apellido": "string o null",
  "curp": "string en mayúsculas (18 caracteres) o null",
  "rfc": "string en mayúsculas (13 caracteres) o null",
  "nss": "string (11 dígitos) o null",
  "fecha_nacimiento": "YYYY-MM-DD o null",
  "domicilio": "string o null",
  "codigo_postal": "string (5 dígitos) o null",
  "observaciones": "breve nota si el documento está borroso, incompleto o vencido, o null"
}`,
    texto: 'Analiza este documento adjunto y extrae los datos del empleado en el formato JSON solicitado.',
    archivo: { mime, base64 },
    maxTokens: 1200,
  });

  return datos;
}