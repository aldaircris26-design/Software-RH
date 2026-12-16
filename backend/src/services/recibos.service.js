import PDFDocument from 'pdfkit';
import { pool } from '../config/db.js';

/*
 * Recibos de nómina en PDF (uno por hoja, tamaño carta).
 * No es un CFDI: el comprobante fiscal se timbra con un PAC. Este recibo sirve para
 * entregar al empleado, firmar de recibido y archivar.
 */

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.slice(0, 10).split('-'); return `${Number(d)} de ${MESES[Number(m) - 1]} de ${y}`; };
const corta = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const dinero = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Importe con letra: 6183.05 -> "SEIS MIL CIENTO OCHENTA Y TRES PESOS 05/100 M.N."
const UNIDADES = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE',
  'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS',
  'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DECENAS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
function menorMil(n) {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100); const r = n % 100;
  let t = CENTENAS[c];
  if (r) {
    const dec = r < 30 ? UNIDADES[r] : `${DECENAS[Math.floor(r / 10)]}${r % 10 ? ` Y ${UNIDADES[r % 10]}` : ''}`;
    t = t ? `${t} ${dec}` : dec;
  }
  return t;
}
export function importeConLetra(monto) {
  const entero = Math.floor(Math.abs(monto) + 1e-9);
  const centavos = Math.round((Math.abs(monto) - entero) * 100);
  const millones = Math.floor(entero / 1e6); const miles = Math.floor((entero % 1e6) / 1000); const resto = entero % 1000;
  const partes = [];
  if (millones) partes.push(millones === 1 ? 'UN MILLÓN' : `${menorMil(millones)} MILLONES`);
  if (miles) partes.push(miles === 1 ? 'MIL' : `${menorMil(miles)} MIL`);
  if (resto) partes.push(menorMil(resto));
  const texto = partes.length ? partes.join(' ') : 'CERO';
  const de = !resto && !miles && millones ? ' DE' : '';
  return `${texto}${de} ${entero === 1 ? 'PESO' : 'PESOS'} ${String(centavos).padStart(2, '0')}/100 M.N.`;
}

// Datos de los recibos de una nómina (todos o uno)
export async function datosRecibos(idNomina, idEmpleado = null) {
  const { rows: [n] } = await pool.query(`
    SELECT n.*, em.razon_social, em.nombre_comercial, em.rfc AS rfc_empresa
    FROM nominas_cabecera n JOIN empresas em ON em.id_empresa = n.id_empresa
    WHERE n.id_nomina = $1`, [idNomina]);
  if (!n) return null;
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido, e.segundo_apellido, e.curp, e.rfc, e.nss,
           e.fecha_ingreso, p.titulo_puesto AS puesto, dep.nombre AS departamento, s.nombre AS sucursal,
           ct.salario_diario, ct.salario_diario_integrado, cf.uuid, cf.timbrado_en, cf.simulado,
           c.codigo, c.nombre AS concepto, c.tipo, d.monto
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    JOIN empleados e ON e.id_empleado = d.id_empleado
    JOIN puestos p ON p.id_puesto = e.id_puesto
    JOIN departamentos dep ON dep.id_departamento = p.id_departamento
    LEFT JOIN sucursales s ON s.id_sucursal = e.id_sucursal
    LEFT JOIN v_contrato_actual ct ON ct.id_empleado = e.id_empleado
    LEFT JOIN cfdi_nomina cf ON cf.id_nomina = d.id_nomina AND cf.id_empleado = d.id_empleado AND cf.estado = 'TIMBRADO'
    WHERE d.id_nomina = $1 AND ($2::int IS NULL OR d.id_empleado = $2)
    ORDER BY e.numero_empleado, c.tipo DESC, c.codigo`, [idNomina, idEmpleado]);

  const recibos = new Map();
  for (const r of rows) {
    if (!recibos.has(r.id_empleado)) {
      recibos.set(r.id_empleado, {
        ...r, nombre: [r.nombres, r.primer_apellido, r.segundo_apellido].filter(Boolean).join(' '),
        percepciones: [], deducciones: [],
      });
    }
    const x = recibos.get(r.id_empleado);
    (r.tipo === 'PERCEPCION' ? x.percepciones : x.deducciones).push({ codigo: r.codigo, concepto: r.concepto, monto: Number(r.monto) });
  }
  return { nomina: n, recibos: [...recibos.values()] };
}

function dibujarRecibo(doc, n, r) {
  const M = 48; const W = doc.page.width - M * 2;
  const tinta = '#18181b'; const gris = '#6f6f78'; const linea = '#d4d4d8'; const verde = '#0b8a66';
  let y = M;

  // Encabezado: empresa y periodo
  doc.fillColor(tinta).font('Helvetica-Bold').fontSize(13).text(n.razon_social, M, y, { width: W * 0.62 });
  doc.font('Helvetica').fontSize(8.5).fillColor(gris).text(`RFC ${n.rfc_empresa}`, M, doc.y + 2);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(verde).text('RECIBO DE NÓMINA', M + W * 0.62, y, { width: W * 0.38, align: 'right' });
  doc.font('Helvetica').fontSize(8.5).fillColor(gris)
    .text(n.periodo_nombre, M + W * 0.62, doc.y + 2, { width: W * 0.38, align: 'right' })
    .text(`Periodo del ${corta(n.fecha_inicio)} al ${corta(n.fecha_fin)}`, { width: W * 0.38, align: 'right' })
    .text(`Fecha de pago: ${fechaLarga(n.fecha_pago)}`, { width: W * 0.38, align: 'right' });
  y = Math.max(doc.y, y + 50) + 12;
  doc.moveTo(M, y).lineTo(M + W, y).lineWidth(1).strokeColor(tinta).stroke();
  y += 12;

  // Datos del empleado en dos columnas
  const datos = [
    ['Empleado', r.nombre], ['No. de empleado', r.numero_empleado],
    ['Puesto', r.puesto], ['Departamento', `${r.departamento}${r.sucursal ? ` · ${r.sucursal}` : ''}`],
    ['CURP', r.curp], ['RFC', r.rfc],
    ['NSS', r.nss ?? '—'], ['Fecha de ingreso', fechaLarga(r.fecha_ingreso)],
    ['Salario diario', r.salario_diario ? dinero(r.salario_diario) : '—'], ['Salario diario integrado', r.salario_diario_integrado ? dinero(r.salario_diario_integrado) : '—'],
  ];
  const colW = W / 2;
  datos.forEach(([k, v], i) => {
    const x = M + (i % 2) * colW; const yy = y + Math.floor(i / 2) * 26;
    doc.font('Helvetica').fontSize(7.5).fillColor(gris).text(k.toUpperCase(), x, yy, { width: colW - 10 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(tinta).text(String(v ?? '—'), x, yy + 9, { width: colW - 10, lineBreak: false, ellipsis: true });
  });
  y += Math.ceil(datos.length / 2) * 26 + 10;

  // Percepciones y deducciones lado a lado
  const tabla = (titulo, items, x, ancho) => {
    let yy = y;
    doc.rect(x, yy, ancho, 18).fill('#f4f4f5');
    doc.fillColor(tinta).font('Helvetica-Bold').fontSize(8.5).text(titulo, x + 8, yy + 5);
    doc.text('Importe', x, yy + 5, { width: ancho - 8, align: 'right' });
    yy += 24;
    doc.font('Helvetica').fontSize(9);
    for (const it of items) {
      doc.fillColor(gris).text(it.codigo, x + 8, yy, { width: 34 });
      doc.fillColor(tinta).text(it.concepto, x + 44, yy, { width: ancho - 140 });
      doc.text(dinero(it.monto), x, yy, { width: ancho - 8, align: 'right' });
      yy += 16;
    }
    return yy;
  };
  const sep = 16; const anchoT = (W - sep) / 2;
  const fin1 = tabla('PERCEPCIONES', r.percepciones, M, anchoT);
  const fin2 = tabla('DEDUCCIONES', r.deducciones, M + anchoT + sep, anchoT);
  y = Math.max(fin1, fin2, y + 70) + 6;
  const totalP = r.percepciones.reduce((t, x) => t + x.monto, 0);
  const totalD = r.deducciones.reduce((t, x) => t + x.monto, 0);
  doc.moveTo(M, y).lineTo(M + anchoT, y).moveTo(M + anchoT + sep, y).lineTo(M + W, y).lineWidth(0.6).strokeColor(linea).stroke();
  y += 6;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(tinta)
    .text('Total percepciones', M + 8, y).text(dinero(totalP), M, y, { width: anchoT - 8, align: 'right' })
    .text('Total deducciones', M + anchoT + sep + 8, y).text(dinero(totalD), M + anchoT + sep, y, { width: anchoT - 8, align: 'right' });
  y += 26;

  // Neto
  const neto = totalP - totalD;
  doc.roundedRect(M, y, W, 54, 6).fill('#ecf7f3');
  doc.fillColor(verde).font('Helvetica-Bold').fontSize(9).text('NETO A PAGAR', M + 14, y + 11);
  doc.fontSize(18).text(dinero(neto), M, y + 9, { width: W - 14, align: 'right' });
  doc.font('Helvetica').fontSize(8).fillColor(tinta).text(`(${importeConLetra(neto)})`, M + 14, y + 34, { width: W - 28 });
  y += 76;

  // Leyenda y firma
  doc.font('Helvetica').fontSize(8).fillColor(gris).text(
    `Recibí de ${n.razon_social} la cantidad neta indicada por concepto de mi salario y demás prestaciones del periodo, `
    + 'con las deducciones señaladas, sin que se me adeude cantidad alguna por este periodo.',
    M, y, { width: W });
  y = doc.y + 46;
  const firmaX = M + W / 2 - 110;
  doc.moveTo(firmaX, y).lineTo(firmaX + 220, y).lineWidth(0.8).strokeColor(tinta).stroke();
  doc.fillColor(tinta).fontSize(9).text(r.nombre, firmaX, y + 5, { width: 220, align: 'center' });
  doc.fillColor(gris).fontSize(7.5).text('Firma del trabajador', firmaX, doc.y + 1, { width: 220, align: 'center' });

  if (r.uuid) {
    const pie = doc.page.height - M - 40;
    doc.roundedRect(M, pie, W, 30, 4).lineWidth(0.6).strokeColor(linea).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(tinta)
      .text(`Folio fiscal (UUID): ${String(r.uuid).toUpperCase()}`, M + 10, pie + 6, { width: W - 20 });
    doc.font('Helvetica').fontSize(7).fillColor(r.simulado ? '#b45309' : gris).text(r.simulado
      ? 'Timbrado SIMULADO para demostración: este comprobante no fue certificado por un PAC y no tiene validez fiscal.'
      : 'Representación impresa de un CFDI de nómina.', M + 10, pie + 17, { width: W - 20 });
  } else {
    doc.fontSize(7).fillColor(gris).text(
      'Este documento es un recibo interno de pago. No sustituye al comprobante fiscal digital (CFDI de nómina) que se timbra ante el SAT.',
      M, doc.page.height - M - 18, { width: W, align: 'center' });
  }
}

// Escribe el PDF en la respuesta HTTP
export function enviarPDF(res, nombreArchivo, nomina, recibos) {
  const doc = new PDFDocument({ size: 'LETTER', margin: 48, info: { Title: `Recibos ${nomina.periodo_nombre}`, Author: nomina.razon_social } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  doc.pipe(res);
  recibos.forEach((r, i) => {
    if (i > 0) doc.addPage();
    dibujarRecibo(doc, nomina, r);
  });
  doc.end();
}

// Recibos del propio empleado (solo nóminas pagadas)
export async function misRecibos(idEmpleado) {
  const { rows } = await pool.query(`
    SELECT n.id_nomina, n.periodo_nombre, n.fecha_inicio, n.fecha_fin, n.fecha_pago, em.nombre_comercial AS empresa,
           (SELECT cf.uuid FROM cfdi_nomina cf WHERE cf.id_nomina = n.id_nomina AND cf.id_empleado = $1 AND cf.estado = 'TIMBRADO') AS uuid,
           COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'PERCEPCION'), 0) AS percepciones,
           COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'DEDUCCION'), 0) AS deducciones,
           -- Desglose para que el empleado entienda su pago sin abrir el PDF
           JSON_AGG(JSON_BUILD_OBJECT('codigo', c.codigo, 'concepto', c.nombre, 'tipo', c.tipo, 'monto', d.monto) ORDER BY c.tipo DESC, c.codigo) AS conceptos
    FROM nominas_detalles d
    JOIN nominas_cabecera n ON n.id_nomina = d.id_nomina
    JOIN empresas em ON em.id_empresa = n.id_empresa
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    WHERE d.id_empleado = $1 AND n.estatus = 'PAGADA'
    GROUP BY n.id_nomina, em.nombre_comercial
    ORDER BY n.fecha_pago DESC
    LIMIT 24`, [idEmpleado]);
  return rows.map((r) => ({ ...r, neto: Number(r.percepciones) - Number(r.deducciones) }));
}
