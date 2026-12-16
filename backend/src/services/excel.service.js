import ExcelJS from 'exceljs';
import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';
import { aplicarMovimiento } from './inventario.service.js';
import { TARIFA_MENSUAL_2026, CUOTAS_OBRERAS, CUOTAS_PATRONALES, CEAV_PATRONAL_2026, parametros } from './impuestos.service.js';
const r2x = (n) => Math.round((Number(n) || 0) * 100) / 100;

const VERDE = 'FF0B8A66';
const MONEDA = '"$"#,##0.00';

function encabezado(ws, columnas) {
  ws.columns = columnas.map(([header, key, width, numFmt]) => ({ header, key, width: width ?? 16, style: numFmt ? { numFmt } : {} }));
  const fila = ws.getRow(1);
  fila.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  fila.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } };
  fila.alignment = { vertical: 'middle', wrapText: true };
  fila.height = 30;
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function enviar(res, wb, nombre) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  await wb.xlsx.write(res);
  res.end();
}

// ---------------------------------------------------------------------------
// Hoja de cálculo de ISR e IMSS de una nómina, para que el contador la revise
// ---------------------------------------------------------------------------
export async function hojaContador(idNomina) {
  const { rows: [n] } = await pool.query(`
    SELECT n.*, em.razon_social, em.rfc FROM nominas_cabecera n JOIN empresas em ON em.id_empresa = n.id_empresa
    WHERE n.id_nomina = $1`, [idNomina]);
  if (!n) throw errorHttp(404, 'Nómina no encontrada');
  const { rows } = await pool.query(`
    SELECT e.numero_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido, e.segundo_apellido) AS nombre, e.rfc, e.curp, e.nss, nc.detalle
    FROM nominas_calculo nc JOIN empleados e ON e.id_empleado = nc.id_empleado
    WHERE nc.id_nomina = $1 ORDER BY e.numero_empleado`, [idNomina]);
  if (!rows.length) throw errorHttp(400, 'Esta nómina no tiene cálculo de ISR/IMSS: vuelve a generar los sueldos');
  const P = await parametros(pool, Number(String(n.fecha_fin).slice(0, 4)));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Nexora Systems RH';

  // 1. Resumen por empleado
  const ws = wb.addWorksheet('Resumen');
  ws.addRow([`${n.razon_social} (${n.rfc}) · ${n.periodo_nombre} · del ${String(n.fecha_inicio).slice(0, 10)} al ${String(n.fecha_fin).slice(0, 10)}`]);
  ws.addRow(['Revisión de cálculo: compare cada columna contra su sistema de nómina. Las fórmulas de las columnas en verde se pueden auditar.']);
  ws.addRow([]);
  const cab = ['No.', 'Empleado', 'RFC', 'Días', 'Salario diario', 'SDI', 'Total percepciones', 'Gravado', 'Exento',
    'Límite inferior', 'Cuota fija', '% excedente', 'ISR según tarifa', 'Subsidio aplicado', 'ISR retenido', 'SBC', 'Días cotizados', 'Cuotas IMSS obrero', 'Crédito INFONAVIT', 'IMSS patronal', 'Fondo de retiro (retiro + CyV)', 'INFONAVIT 5 %', 'Costo total para la empresa'];
  const filaCab = ws.addRow(cab);
  filaCab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  filaCab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } };
  filaCab.alignment = { wrapText: true, vertical: 'middle' }; filaCab.height = 32;
  const primera = ws.rowCount + 1;
  for (const r of rows) {
    const d = r.detalle; const isr = d.isr; const total = d.percepciones.reduce((t, p) => t + p.monto, 0);
    const fila = ws.addRow([r.numero_empleado, r.nombre, r.rfc, d.dias, d.salario_diario, d.sdi, total, d.total_gravado, d.total_exento,
      isr.limite_inferior ?? null, isr.cuota_fija ?? null, isr.tasa ? isr.tasa / 100 : null, isr.isr_tarifa, isr.subsidio, isr.isr_retenido,
      d.imss.sbc ?? null, d.imss.dias_cotizados, d.imss.total, d.credito_infonavit?.aplicado ? d.credito_infonavit.importe : 0,
      d.patronal?.imss ?? null, d.patronal?.retiro ?? null, d.patronal?.infonavit ?? null, d.patronal ? r2x(total + d.patronal.total) : null]);
    const i = fila.number;
    if (isr.limite_inferior != null) {
      // ISR = cuota fija + (gravado − límite inferior) × tasa: fórmula visible para el contador
      fila.getCell(13).value = { formula: `ROUND(K${i}+(H${i}-J${i})*L${i},2)`, result: isr.isr_tarifa };
      fila.getCell(15).value = { formula: `MAX(ROUND(M${i}-N${i},2),0)`, result: isr.isr_retenido };
      [13, 15].forEach((c) => { fila.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7F5EF' } }; });
    }
  }
  const ultima = ws.rowCount;
  const tot = ws.addRow(['', 'Totales']);
  tot.font = { bold: true };
  for (const c of [7, 8, 9, 13, 14, 15, 18, 19, 20, 21, 22, 23]) {
    const letra = ws.getColumn(c).letter;
    tot.getCell(c).value = { formula: `SUM(${letra}${primera}:${letra}${ultima})` };
  }
  ws.getColumn(2).width = 30; ws.getColumn(3).width = 15;
  for (const c of [5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23]) ws.getColumn(c).numFmt = MONEDA;
  ws.getColumn(12).numFmt = '0.00%';
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.views = [{ state: 'frozen', ySplit: 4, xSplit: 2 }];

  // 2. Percepciones con su parte exenta
  const wp = wb.addWorksheet('Percepciones');
  encabezado(wp, [['No.', 'no', 8], ['Empleado', 'nombre', 30], ['Concepto', 'codigo', 10], ['Importe', 'monto', 14, MONEDA],
    ['Exento', 'exento', 14, MONEDA], ['Gravado', 'gravado', 14, MONEDA], ['Regla aplicada', 'regla', 42]]);
  for (const r of rows) for (const p of r.detalle.percepciones) wp.addRow({ no: r.numero_empleado, nombre: r.nombre, ...p });

  // 3. IMSS por ramo
  const wi = wb.addWorksheet('IMSS por ramo');
  encabezado(wi, [['No.', 'no', 8], ['Empleado', 'nombre', 30], ['Ramo', 'ramo', 46], ['Tasa obrera', 'tasa', 12],
    ['Base diaria', 'base', 14, MONEDA], ['Días', 'dias', 8], ['Importe', 'importe', 14, MONEDA], ['Nota', 'nota', 50]]);
  for (const r of rows) {
    for (const c of r.detalle.imss.cuotas) {
      wi.addRow({ no: r.numero_empleado, nombre: r.nombre, ramo: c.ramo, tasa: c.tasa / 100, base: c.base_diaria, dias: r.detalle.imss.dias_cotizados, importe: c.importe, nota: r.detalle.imss.nota ?? '' });
    }
    if (!r.detalle.imss.cuotas.length) wi.addRow({ no: r.numero_empleado, nombre: r.nombre, nota: r.detalle.imss.nota });
  }
  wi.getColumn(4).numFmt = '0.000%';

  // 4. Cuotas patronales por ramo: IMSS, fondo de retiro (SAR) e INFONAVIT
  const wpat = wb.addWorksheet('Cuotas patronales');
  encabezado(wpat, [['No.', 'no', 8], ['Empleado', 'nombre', 30], ['Ramo', 'ramo', 52], ['Va a', 'grupo', 16], ['Tasa patronal', 'tasa', 12],
    ['Base diaria', 'base', 14, MONEDA], ['Días', 'dias', 8], ['Importe', 'importe', 14, MONEDA], ['Nota', 'nota', 40]]);
  const DESTINO = { imss: 'IMSS', retiro: 'Afore (SAR)', infonavit: 'INFONAVIT' };
  for (const r of rows) {
    const p = r.detalle.patronal;
    if (!p) { wpat.addRow({ no: r.numero_empleado, nombre: r.nombre, nota: 'Sin cálculo patronal: vuelve a generar los sueldos de la nómina' }); continue; }
    if (!p.cuotas.length) { wpat.addRow({ no: r.numero_empleado, nombre: r.nombre, nota: p.nota }); continue; }
    for (const c of p.cuotas) {
      const f = wpat.addRow({ no: r.numero_empleado, nombre: r.nombre, ramo: c.ramo, grupo: DESTINO[c.grupo], tasa: c.tasa == null ? null : c.tasa / 100,
        base: c.base_diaria, dias: c.dias, importe: c.importe, nota: c.clave === 'ceav' ? `Rango ${p.ceav_rango}` : '' });
      if (c.tasa != null) f.getCell(8).value = { formula: `ROUND(F${f.number}*G${f.number}*E${f.number},2)`, result: c.importe };
    }
  }
  wpat.getColumn(5).numFmt = '0.000%';

  // 5. Créditos INFONAVIT descontados
  const winf = wb.addWorksheet('Crédito INFONAVIT');
  encabezado(winf, [['No.', 'no', 8], ['Empleado', 'nombre', 30], ['No. de crédito', 'numero', 14], ['Tipo de descuento', 'tipo', 34],
    ['Valor', 'valor', 10], ['Cálculo', 'formula', 46], ['Descuento', 'importe', 14, MONEDA], ['Nota', 'nota', 40]]);
  for (const r of rows) {
    const c = r.detalle.credito_infonavit;
    if (c) winf.addRow({ no: r.numero_empleado, nombre: r.nombre, numero: c.numero, tipo: c.tipo_texto, valor: c.valor, formula: c.formula,
      importe: c.aplicado ? c.importe : 0, nota: c.aplicado ? (c.nota ?? '') : 'No se aplicó en esta nómina (ya estaba pagada o timbrada)' });
  }
  if (winf.rowCount === 1) winf.addRow({ nombre: 'Nadie en esta nómina tiene crédito INFONAVIT' });

  // 6. Parámetros usados
  const wpar = wb.addWorksheet('Parámetros');
  encabezado(wpar, [['Concepto', 'k', 46], ['Valor', 'v', 18]]);
  [['UMA diaria', P.uma], ['Salario mínimo general', P.minimo], ['Subsidio para el empleo mensual', P.subsidio],
    ['Tope de ingreso mensual para el subsidio', P.topeSubsidio], ['Días del mes para proporcionar la tarifa', 30.4],
    ['UMI (créditos INFONAVIT en VSM)', P.umi], ['Tope del SBC', '25 UMA']]
    .forEach(([k, v]) => wpar.addRow({ k, v }));
  wpar.addRow({});
  wpar.addRow({ k: 'Tarifa mensual art. 96 LISR (Anexo 8 RMF 2026)' }).font = { bold: true };
  wpar.addRow({ k: 'Límite inferior / cuota fija / % sobre el excedente' });
  for (const [li, cf, t] of TARIFA_MENSUAL_2026) wpar.addRow({ k: `$${li.toLocaleString('es-MX')} · cuota $${cf.toLocaleString('es-MX')}`, v: `${t} %` });
  wpar.addRow({});
  wpar.addRow({ k: 'Cuotas obreras IMSS' }).font = { bold: true };
  for (const c of CUOTAS_OBRERAS) wpar.addRow({ k: c.ramo, v: `${c.tasa} %` });
  wpar.addRow({});
  wpar.addRow({ k: 'Cuotas patronales' }).font = { bold: true };
  for (const c of CUOTAS_PATRONALES) wpar.addRow({ k: c.ramo, v: c.clave === 'riesgo' ? 'Prima de la empresa' : c.clave === 'ceav' ? 'Según tabla' : `${c.tasa} %` });
  wpar.addRow({});
  wpar.addRow({ k: 'Cesantía y vejez patronal 2026 (SBC en UMA)' }).font = { bold: true };
  wpar.addRow({ k: '1.00 SM', v: '3.150 %' });
  for (const [, t, rango] of CEAV_PATRONAL_2026) wpar.addRow({ k: rango, v: `${t} %` });
  wpar.addRow({});
  wpar.addRow({ k: 'Simplificaciones que debe validar el contador:' }).font = { bold: true };
  ['Exenciones por periodo (horas extra 50 % hasta 5 UMA semanales, prima vacacional 15 UMA, aguinaldo 30 UMA) sin acumular lo exento en el año.',
    'Aguinaldo: ISR por diferencia de la tarifa mensual con y sin el pago (no se aplicó el art. 174 del Reglamento).',
    'Las cuotas patronales se calculan por periodo; el IMSS (mensual) y el fondo de retiro e INFONAVIT (bimestral) se pagan con el SUA.',
    'No incluye el impuesto estatal sobre nómina ni el seguro de daños del crédito INFONAVIT.',
    'Faltas: se descuentan hasta 7 días del periodo para cotizar al IMSS.']
    .forEach((t) => { const f = wpar.addRow({ k: t }); f.alignment = { wrapText: true }; });
  return { wb, nombre: `calculo-isr-imss-${n.id_nomina}.xlsx` };
}

// ---------------------------------------------------------------------------
// Carga desde Excel: plantillas, lectura y validación
// ---------------------------------------------------------------------------
const PLANTILLAS = {
  empleados: {
    titulo: 'Empleados',
    columnas: [
      ['numero_empleado', 'No. de empleado', 'VV-100'], ['nombres', 'Nombre(s)', 'María Fernanda'], ['primer_apellido', 'Primer apellido', 'López'],
      ['segundo_apellido', 'Segundo apellido', 'García'], ['curp', 'CURP', 'LOGM950312MMNPRR08'], ['rfc', 'RFC', 'LOGM950312AB1'],
      ['nss', 'NSS', '12345678901'], ['correo', 'Correo', 'maria.lopez@empresa.mx'], ['codigo_postal', 'Código postal', '58000'],
      ['fecha_ingreso', 'Fecha de ingreso', '2026-01-15'], ['puesto', 'Puesto (como está en catálogos)', 'Cajero(a)'],
      ['sucursal', 'Sucursal (como está en catálogos)', 'Tienda Centro'], ['tipo_contrato', 'Tipo de contrato (INDETERMINADO / DETERMINADO / PRUEBA)', 'INDETERMINADO'],
      ['fecha_fin_contrato', 'Fin del contrato (si es determinado)', ''], ['salario_diario', 'Salario diario', '320'],
      ['salario_diario_integrado', 'Salario diario integrado (vacío = se calcula)', ''],
    ],
  },
  productos: {
    titulo: 'Productos',
    columnas: [
      ['sku', 'SKU', 'ABA-100'], ['nombre', 'Nombre', 'Arroz 1 kg'], ['categoria', 'Categoría', 'Abarrotes'], ['codigo_barras', 'Código de barras', '7501234567890'],
      ['unidad', 'Unidad (PZA, KG, LT…)', 'PZA'], ['costo', 'Costo', '22.50'], ['precio_venta', 'Precio de venta', '32'], ['stock_minimo', 'Stock mínimo', '10'],
      ['alto_riesgo', 'Alto riesgo (SI/NO)', 'NO'], ['almacen', 'Almacén (como está en inventario)', 'Tienda Centro'], ['existencia', 'Existencia inicial', '40'],
    ],
  },
};

export async function plantilla(tipo) {
  const p = PLANTILLAS[tipo];
  if (!p) throw errorHttp(404, 'Plantilla no encontrada');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(p.titulo);
  encabezado(ws, p.columnas.map(([k, h]) => [h, k, Math.max(h.length + 2, 16)]));
  ws.addRow(Object.fromEntries(p.columnas.map(([k, , ej]) => [k, ej])));
  ws.getRow(2).font = { italic: true, color: { argb: 'FF8A8A93' } };
  const ayuda = wb.addWorksheet('Instrucciones');
  ayuda.getColumn(1).width = 100;
  ['Llena una fila por registro a partir de la fila 3 (la fila 2 es un ejemplo y se ignora si no la cambias).',
    'No cambies el orden ni el nombre de las columnas.',
    'Las fechas van como AAAA-MM-DD o con formato de fecha de Excel.',
    'Al subir el archivo verás una vista previa con los errores de cada fila antes de guardar.']
    .forEach((t) => ayuda.addRow([t]));
  return { wb, nombre: `plantilla-${tipo}.xlsx` };
}

const texto = (v) => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return String(v.text ?? v.result ?? v.richText?.map((x) => x.text).join('') ?? '').trim();
  return String(v).trim();
};
const fechaIso = (v) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = texto(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const norm = (s) => texto(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function leer(buffer, tipo) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { throw errorHttp(400, 'El archivo no es un Excel válido (.xlsx)'); }
  const ws = wb.worksheets[0];
  const cols = PLANTILLAS[tipo].columnas;
  const ejemplo = cols.map(([, , ej]) => ej);
  const filas = [];
  ws.eachRow((row, num) => {
    if (num === 1) return;
    const valores = cols.map((_, i) => row.getCell(i + 1).value);
    if (valores.every((v) => texto(v) === '')) return;
    if (num === 2 && valores.every((v, i) => texto(v) === ejemplo[i])) return; // la fila de ejemplo sin cambios
    filas.push({ fila: num, crudo: valores, ...Object.fromEntries(cols.map(([k], i) => [k, valores[i]])) });
  });
  if (!filas.length) throw errorHttp(400, 'El archivo no tiene filas para cargar');
  if (filas.length > 2000) throw errorHttp(400, 'Máximo 2,000 filas por archivo');
  return filas;
}

// Factor de integración del primer año: 1 + (15 días de aguinaldo + 12 de vacaciones × 25 %) / 365
const SDI_FACTOR = 1 + (15 + 12 * 0.25) / 365;

export async function importarEmpleados(buffer, idEmpresa, confirmar) {
  const filas = await leer(buffer, 'empleados');
  const [{ rows: puestos }, { rows: sucursales }, { rows: existentes }] = await Promise.all([
    pool.query(`SELECT p.id_puesto, p.titulo_puesto FROM puestos p JOIN departamentos d ON d.id_departamento = p.id_departamento WHERE d.id_empresa = $1`, [idEmpresa]),
    pool.query('SELECT id_sucursal, nombre FROM sucursales WHERE id_empresa = $1', [idEmpresa]),
    pool.query('SELECT numero_empleado, curp, rfc, nss, correo_institucional, id_empresa FROM empleados'),
  ]);
  const usados = { numero: new Set(existentes.filter((e) => e.id_empresa === idEmpresa).map((e) => e.numero_empleado)),
    curp: new Set(existentes.map((e) => e.curp)), rfc: new Set(existentes.map((e) => e.rfc)),
    nss: new Set(existentes.map((e) => e.nss)), correo: new Set(existentes.map((e) => e.correo_institucional)) };

  const revisadas = filas.map((f) => {
    const errores = [];
    const d = {
      numero_empleado: texto(f.numero_empleado), nombres: texto(f.nombres), primer_apellido: texto(f.primer_apellido),
      segundo_apellido: texto(f.segundo_apellido) || null, curp: texto(f.curp).toUpperCase(), rfc: texto(f.rfc).toUpperCase(),
      nss: texto(f.nss).replace(/\D/g, ''), correo: texto(f.correo).toLowerCase(), codigo_postal: texto(f.codigo_postal) || null,
      fecha_ingreso: fechaIso(f.fecha_ingreso), tipo_contrato: (texto(f.tipo_contrato) || 'INDETERMINADO').toUpperCase(),
      fecha_fin: fechaIso(f.fecha_fin_contrato), salario_diario: Number(texto(f.salario_diario).replace(/[$,]/g, '')),
      sdi: Number(texto(f.salario_diario_integrado).replace(/[$,]/g, '')) || null,
    };
    const puesto = puestos.find((p) => norm(p.titulo_puesto) === norm(f.puesto));
    const sucursal = texto(f.sucursal) ? sucursales.find((s) => norm(s.nombre) === norm(f.sucursal)) : null;
    if (!d.numero_empleado) errores.push('falta el número de empleado');
    else if (usados.numero.has(d.numero_empleado)) errores.push('número de empleado repetido');
    if (!d.nombres || !d.primer_apellido) errores.push('falta el nombre o el primer apellido');
    if (!/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/.test(d.curp)) errores.push('CURP no válida');
    else if (usados.curp.has(d.curp)) errores.push('CURP ya registrada');
    if (!/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/.test(d.rfc)) errores.push('RFC no válido (13 caracteres)');
    else if (usados.rfc.has(d.rfc)) errores.push('RFC ya registrado');
    if (!/^\d{11}$/.test(d.nss)) errores.push('NSS debe tener 11 dígitos');
    else if (usados.nss.has(d.nss)) errores.push('NSS ya registrado');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo)) errores.push('correo no válido');
    else if (usados.correo.has(d.correo)) errores.push('correo ya registrado');
    if (d.codigo_postal && !/^\d{5}$/.test(d.codigo_postal)) errores.push('código postal de 5 dígitos');
    if (!d.fecha_ingreso) errores.push('fecha de ingreso no válida');
    if (!puesto) errores.push(`puesto "${texto(f.puesto)}" no existe en catálogos`);
    if (texto(f.sucursal) && !sucursal) errores.push(`sucursal "${texto(f.sucursal)}" no existe`);
    if (!['INDETERMINADO', 'DETERMINADO', 'PRUEBA'].includes(d.tipo_contrato)) errores.push('tipo de contrato no válido');
    if (d.tipo_contrato !== 'INDETERMINADO' && !d.fecha_fin) errores.push('falta el fin del contrato');
    if (!(d.salario_diario > 0)) errores.push('salario diario no válido');
    if (d.sdi && d.sdi < d.salario_diario) errores.push('el SDI no puede ser menor al salario diario');
    if (!errores.length) { usados.numero.add(d.numero_empleado); usados.curp.add(d.curp); usados.rfc.add(d.rfc); usados.nss.add(d.nss); usados.correo.add(d.correo); }
    d.sdi = d.sdi || Math.round(d.salario_diario * SDI_FACTOR * 100) / 100;
    return { fila: f.fila, nombre: [d.nombres, d.primer_apellido].filter(Boolean).join(' ') || '—', resumen: `${puesto?.titulo_puesto ?? texto(f.puesto)} · $${d.salario_diario || 0}/día`, errores, d, id_puesto: puesto?.id_puesto, id_sucursal: sucursal?.id_sucursal ?? null };
  });

  const validas = revisadas.filter((r) => !r.errores.length);
  let guardadas = 0;
  if (confirmar && validas.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of validas) {
        const { d } = r;
        const { rows: [e] } = await client.query(`
          INSERT INTO empleados (id_empresa, id_sucursal, id_puesto, numero_empleado, nombres, primer_apellido, segundo_apellido,
                                 curp, rfc, nss, correo_institucional, fecha_ingreso, codigo_postal)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id_empleado`,
        [idEmpresa, r.id_sucursal, r.id_puesto, d.numero_empleado, d.nombres, d.primer_apellido, d.segundo_apellido,
          d.curp, d.rfc, d.nss, d.correo, d.fecha_ingreso, d.codigo_postal]);
        await client.query(`INSERT INTO contratos (id_empleado, tipo_contrato, fecha_inicio, fecha_fin, salario_diario, salario_diario_integrado)
          VALUES ($1, $2, $3, $4, $5, $6)`, [e.id_empleado, d.tipo_contrato, d.fecha_ingreso, d.fecha_fin, d.salario_diario, d.sdi]);
        guardadas += 1;
      }
      await client.query('COMMIT');
    } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  }
  return { total: revisadas.length, validas: validas.length, con_errores: revisadas.length - validas.length, guardadas,
    filas: revisadas.map(({ fila, nombre, resumen, errores }) => ({ fila, nombre, resumen, errores })) };
}

export async function importarProductos(buffer, idEmpresa, confirmar, usuario) {
  const filas = await leer(buffer, 'productos');
  const [{ rows: almacenes }, { rows: productos }] = await Promise.all([
    pool.query('SELECT id_almacen, nombre FROM almacenes WHERE id_empresa = $1 AND activo', [idEmpresa]),
    pool.query(`SELECT p.id_producto, p.sku, COALESCE(json_object_agg(x.id_almacen, x.cantidad) FILTER (WHERE x.id_almacen IS NOT NULL), '{}') AS stock
                FROM productos p LEFT JOIN existencias x ON x.id_producto = p.id_producto WHERE p.id_empresa = $1 GROUP BY p.id_producto`, [idEmpresa]),
  ]);
  const porSku = new Map(productos.map((p) => [p.sku, p]));
  const vistos = new Set();
  const num = (v) => Number(texto(v).replace(/[$,]/g, '')) || 0;

  const revisadas = filas.map((f) => {
    const errores = [];
    const d = { sku: texto(f.sku).toUpperCase(), nombre: texto(f.nombre), categoria: texto(f.categoria) || null, codigo_barras: texto(f.codigo_barras) || null,
      unidad: (texto(f.unidad) || 'PZA').toUpperCase().slice(0, 20), costo: num(f.costo), precio_venta: num(f.precio_venta),
      stock_minimo: num(f.stock_minimo), alto_riesgo: ['si', 'sí', 'x', '1', 'true'].includes(norm(f.alto_riesgo)), existencia: num(f.existencia) };
    const almacen = texto(f.almacen) ? almacenes.find((a) => norm(a.nombre) === norm(f.almacen)) : null;
    if (!d.sku) errores.push('falta el SKU'); else if (vistos.has(d.sku)) errores.push('SKU repetido en el archivo');
    if (!d.nombre) errores.push('falta el nombre');
    if (d.costo < 0 || d.precio_venta < 0) errores.push('costo o precio negativo');
    if (d.existencia < 0) errores.push('existencia negativa');
    if (d.existencia > 0 && !almacen) errores.push(texto(f.almacen) ? `almacén "${texto(f.almacen)}" no existe` : 'indica el almacén de la existencia');
    const previo = porSku.get(d.sku);
    const actual = previo && almacen ? Number(previo.stock[almacen.id_almacen] ?? 0) : 0;
    if (almacen && d.existencia > 0 && d.existencia < actual) errores.push(`ya hay ${actual} en el almacén: para bajar la existencia registra un ajuste`);
    if (d.sku) vistos.add(d.sku);
    return { fila: f.fila, nombre: d.nombre || '—', resumen: `${d.sku} · ${previo ? 'actualiza' : 'nuevo'}${almacen && d.existencia > actual ? ` · entrada de ${d.existencia - actual} en ${almacen.nombre}` : ''}`,
      errores, d, previo, almacen, entrada: almacen ? d.existencia - actual : 0 };
  });

  const validas = revisadas.filter((r) => !r.errores.length);
  let guardadas = 0;
  if (confirmar && validas.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of validas) {
        const { d } = r;
        const { rows: [p] } = await client.query(`
          INSERT INTO productos (id_empresa, sku, codigo_barras, nombre, categoria, unidad, costo, precio_venta, stock_minimo, alto_riesgo)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT (id_empresa, sku) DO UPDATE SET codigo_barras = EXCLUDED.codigo_barras, nombre = EXCLUDED.nombre,
            categoria = EXCLUDED.categoria, unidad = EXCLUDED.unidad, costo = EXCLUDED.costo, precio_venta = EXCLUDED.precio_venta,
            stock_minimo = EXCLUDED.stock_minimo, alto_riesgo = EXCLUDED.alto_riesgo
          RETURNING id_producto`,
        [idEmpresa, d.sku, d.codigo_barras, d.nombre, d.categoria, d.unidad, d.costo, d.precio_venta, d.stock_minimo, d.alto_riesgo]);
        if (r.entrada > 0) {
          await aplicarMovimiento(client, { id_empresa: idEmpresa, id_almacen: r.almacen.id_almacen, id_producto: p.id_producto, tipo: 'ENTRADA',
            cantidad: r.entrada, costo_unitario: d.costo, id_usuario: usuario.id_usuario, motivo: 'Carga inicial desde Excel', origen: 'IMPORTADO' });
        }
        guardadas += 1;
      }
      await client.query('COMMIT');
    } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  }
  return { total: revisadas.length, validas: validas.length, con_errores: revisadas.length - validas.length, guardadas,
    filas: revisadas.map(({ fila, nombre, resumen, errores }) => ({ fila, nombre, resumen, errores })) };
}
