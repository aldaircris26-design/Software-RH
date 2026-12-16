import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';

/*
 * CFDI 4.0 con complemento de Nómina 1.2.
 * En la demostración el timbre es SIMULADO: el XML tiene la estructura del SAT, pero el sello y el
 * folio fiscal (UUID) no vienen de un PAC, así que no tiene validez fiscal. Para timbrar de verdad
 * se sustituye `timbrarSimulado` por la llamada al PAC (Facturama, SW Sapien, Finkok…) con los
 * certificados de sello digital (CSD) del patrón.
 */

const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const CURP = /^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/;
const CP = /^\d{5}$/;

// Catálogos del SAT para el complemento de nómina
const TIPO_PERCEPCION = { P001: ['001', 'Sueldos, salarios, rayas y jornales'], P002: ['010', 'Premios por puntualidad'],
  P003: ['019', 'Horas extra'], P004: ['019', 'Horas extra'], P005: ['021', 'Prima vacacional'], P006: ['002', 'Gratificación anual (aguinaldo)'] };
const TIPO_DEDUCCION = { D001: ['002', 'ISR'], D002: ['001', 'Seguridad social'], D003: ['004', 'Otros (préstamo)'], D004: ['010', 'Pago por crédito de vivienda (INFONAVIT)'] };
const PERIODICIDAD = { SEMANAL: '02', CATORCENAL: '03', QUINCENAL: '04', MENSUAL: '05', EXTRAORDINARIA: '99' };
const TIPO_CONTRATO = { INDETERMINADO: '01', DETERMINADO: '03', PRUEBA: '05' };

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const m = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// Antigüedad en semanas para el atributo Antigüedad (formato P{n}W)
const semanas = (desde, hasta) => `P${Math.max(Math.floor((new Date(`${hasta}T12:00:00`) - new Date(`${desde}T12:00:00`)) / (7 * 864e5)), 0)}W`;

async function datos(idNomina) {
  const { rows: [n] } = await pool.query(`
    SELECT n.*, em.rfc AS rfc_emisor, em.razon_social, em.regimen_fiscal, em.codigo_postal AS cp_emisor, em.registro_patronal
    FROM nominas_cabecera n JOIN empresas em ON em.id_empresa = n.id_empresa WHERE n.id_nomina = $1`, [idNomina]);
  if (!n) throw errorHttp(404, 'Nómina no encontrada');
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido, e.segundo_apellido, e.curp, e.rfc, e.nss,
           e.codigo_postal, e.fecha_ingreso, p.titulo_puesto AS puesto, dep.nombre AS departamento,
           ct.tipo_contrato, ct.salario_diario, ct.salario_diario_integrado,
           c.codigo, c.tipo, SUM(d.monto)::float AS monto, MAX(nc.detalle::text) AS calculo
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    JOIN empleados e ON e.id_empleado = d.id_empleado
    JOIN puestos p ON p.id_puesto = e.id_puesto JOIN departamentos dep ON dep.id_departamento = p.id_departamento
    LEFT JOIN v_contrato_actual ct ON ct.id_empleado = e.id_empleado
    LEFT JOIN nominas_calculo nc ON nc.id_nomina = d.id_nomina AND nc.id_empleado = d.id_empleado
    WHERE d.id_nomina = $1
    GROUP BY e.id_empleado, p.titulo_puesto, dep.nombre, ct.tipo_contrato, ct.salario_diario, ct.salario_diario_integrado, c.codigo, c.tipo
    ORDER BY e.numero_empleado`, [idNomina]);
  const recibos = new Map();
  for (const r of rows) {
    const x = recibos.get(r.id_empleado) ?? { ...r, calculo: r.calculo ? JSON.parse(r.calculo) : null, lineas: [] };
    x.lineas.push({ codigo: r.codigo, tipo: r.tipo, monto: r.monto });
    recibos.set(r.id_empleado, x);
  }
  return { n, recibos: [...recibos.values()] };
}

// Qué le falta a un recibo para poder timbrarse
function validar(n, r) {
  const faltan = [];
  if (!RFC.test(r.rfc ?? '') || r.rfc.length !== 13) faltan.push('RFC del trabajador');
  if (!CURP.test(r.curp ?? '')) faltan.push('CURP');
  if (!/^\d{11}$/.test(r.nss ?? '')) faltan.push('NSS');
  if (!CP.test(r.codigo_postal ?? '')) faltan.push('código postal del trabajador');
  if (!r.salario_diario) faltan.push('contrato con salario');
  if (!r.calculo) faltan.push('cálculo de ISR/IMSS (vuelve a generar los sueldos)');
  return faltan;
}

export function validarEmisor(n) {
  const faltan = [];
  if (!RFC.test(n.rfc_emisor ?? '')) faltan.push('RFC de la empresa');
  if (!CP.test(n.cp_emisor ?? '')) faltan.push('código postal de la empresa');
  if (!n.registro_patronal) faltan.push('registro patronal');
  return faltan;
}

function xmlRecibo(n, r, uuid, fecha) {
  const per = r.lineas.filter((l) => l.tipo === 'PERCEPCION');
  const ded = r.lineas.filter((l) => l.tipo === 'DEDUCCION');
  const totalPer = per.reduce((t, l) => t + l.monto, 0);
  const totalDed = ded.reduce((t, l) => t + l.monto, 0);
  const exentoDe = (cod) => r.calculo?.percepciones?.find((p) => p.codigo === cod)?.exento ?? 0;
  const isrRet = ded.filter((l) => l.codigo === 'D001').reduce((t, l) => t + l.monto, 0);
  const otrasDed = totalDed - isrRet;
  const inicio = String(n.fecha_inicio).slice(0, 10); const fin = String(n.fecha_fin).slice(0, 10); const pago = String(n.fecha_pago).slice(0, 10);
  const nombre = sinAcentos([r.nombres, r.primer_apellido, r.segundo_apellido].filter(Boolean).join(' '));
  const subsidio = r.calculo?.isr?.subsidio ?? 0;
  const tipoNomina = n.tipo_periodo === 'EXTRAORDINARIA' ? 'E' : 'O';
  const folio = `${n.id_nomina}-${r.numero_empleado}`;
  const hora = new Date(fecha).toISOString().slice(0, 19);

  const percepciones = per.map((l) => {
    const [clave, concepto] = TIPO_PERCEPCION[l.codigo] ?? ['038', 'Otros ingresos por salarios'];
    const exento = Math.min(exentoDe(l.codigo), l.monto);
    let extra = '';
    if (l.codigo === 'P003' || l.codigo === 'P004') {
      const porHora = (r.salario_diario || 0) / 8 * (l.codigo === 'P003' ? 2 : 3);
      const horas = porHora ? Math.max(Math.round(l.monto / porHora), 1) : 1;
      extra = `\n          <nomina12:HorasExtra ${attrs({ Dias: Math.max(Math.ceil(horas / 3), 1), TipoHoras: l.codigo === 'P003' ? 'Dobles' : 'Triples', HorasExtra: horas, ImportePagado: m(l.monto) })}/>\n        `;
    }
    return `        <nomina12:Percepcion ${attrs({ TipoPercepcion: clave, Clave: l.codigo, Concepto: concepto, ImporteGravado: m(l.monto - exento), ImporteExento: m(exento) })}${extra ? `>${extra}</nomina12:Percepcion>` : '/>'}`;
  }).join('\n');
  const deducciones = ded.map((l) => {
    const [clave, concepto] = TIPO_DEDUCCION[l.codigo] ?? ['004', 'Otros'];
    return `        <nomina12:Deduccion ${attrs({ TipoDeduccion: clave, Clave: l.codigo, Concepto: concepto, Importe: m(l.monto) })}/>`;
  }).join('\n');
  const gravado = per.reduce((t, l) => t + l.monto - Math.min(exentoDe(l.codigo), l.monto), 0);
  const sueldos = per.filter((l) => !['P006'].includes(l.codigo)).reduce((t, l) => t + l.monto, 0);

  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- CFDI SIMULADO PARA DEMOSTRACIÓN: NO FUE TIMBRADO POR UN PAC Y NO TIENE VALIDEZ FISCAL -->
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:nomina12="http://www.sat.gob.mx/nomina12" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.sat.gob.mx/cfd/4 http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd http://www.sat.gob.mx/nomina12 http://www.sat.gob.mx/sitio_internet/cfd/nomina/nomina12.xsd" ${attrs({
    Version: '4.0', Serie: 'NOM', Folio: folio, Fecha: hora, Sello: 'SIMULADO', NoCertificado: '00000000000000000000', Certificado: 'SIMULADO',
    SubTotal: m(totalPer), Descuento: m(totalDed), Moneda: 'MXN', Total: m(totalPer - totalDed), TipoDeComprobante: 'N', Exportacion: '01',
    MetodoPago: 'PUE', LugarExpedicion: n.cp_emisor })}>
  <cfdi:Emisor ${attrs({ Rfc: n.rfc_emisor, Nombre: sinAcentos(n.razon_social), RegimenFiscal: n.regimen_fiscal || '601' })}/>
  <cfdi:Receptor ${attrs({ Rfc: r.rfc, Nombre: nombre, DomicilioFiscalReceptor: r.codigo_postal, RegimenFiscalReceptor: '605', UsoCFDI: 'CN01' })}/>
  <cfdi:Conceptos>
    <cfdi:Concepto ${attrs({ ClaveProdServ: '84111505', Cantidad: '1', ClaveUnidad: 'ACT', Descripcion: 'Pago de nómina', ValorUnitario: m(totalPer), Importe: m(totalPer), Descuento: m(totalDed), ObjetoImp: '01' })}/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <nomina12:Nomina ${attrs({ Version: '1.2', TipoNomina: tipoNomina, FechaPago: pago, FechaInicialPago: inicio, FechaFinalPago: fin,
    NumDiasPagados: m(r.calculo?.dias ?? 1), TotalPercepciones: m(totalPer), TotalDeducciones: totalDed ? m(totalDed) : undefined, TotalOtrosPagos: tipoNomina === 'O' ? '0.00' : undefined })}>
      <nomina12:Emisor ${attrs({ RegistroPatronal: n.registro_patronal })}/>
      <nomina12:Receptor ${attrs({ Curp: r.curp, NumSeguridadSocial: r.nss, FechaInicioRelLaboral: String(r.fecha_ingreso).slice(0, 10),
    'Antigüedad': semanas(String(r.fecha_ingreso).slice(0, 10), fin), TipoContrato: TIPO_CONTRATO[r.tipo_contrato] ?? '01', TipoJornada: '01',
    TipoRegimen: '02', NumEmpleado: r.numero_empleado, Departamento: r.departamento, Puesto: r.puesto, RiesgoPuesto: '1',
    PeriodicidadPago: PERIODICIDAD[n.tipo_periodo] ?? '99', SalarioBaseCotApor: m(r.calculo?.imss?.sbc ?? r.salario_diario_integrado),
    SalarioDiarioIntegrado: m(r.salario_diario_integrado), ClaveEntFed: 'MIC' })}/>
      <nomina12:Percepciones ${attrs({ TotalSueldos: m(sueldos), TotalGratificacionAnual: undefined, TotalGravado: m(gravado), TotalExento: m(totalPer - gravado) })}>
${percepciones}
      </nomina12:Percepciones>${ded.length ? `
      <nomina12:Deducciones ${attrs({ TotalOtrasDeducciones: otrasDed ? m(otrasDed) : undefined, TotalImpuestosRetenidos: isrRet ? m(isrRet) : undefined })}>
${deducciones}
      </nomina12:Deducciones>` : ''}${tipoNomina === 'O' ? `
      <nomina12:OtrosPagos>
        <nomina12:OtroPago ${attrs({ TipoOtroPago: '002', Clave: 'S001', Concepto: 'Subsidio para el empleo (aplicado contra el ISR)', Importe: '0.00' })}>
          <nomina12:SubsidioAlEmpleo ${attrs({ SubsidioCausado: m(subsidio) })}/>
        </nomina12:OtroPago>
      </nomina12:OtrosPagos>` : ''}
    </nomina12:Nomina>
    <tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" ${attrs({ Version: '1.1', UUID: uuid.toUpperCase(), FechaTimbrado: hora,
    RfcProvCertif: 'SIM010101000', SelloCFD: 'SIMULADO', NoCertificadoSAT: '00000000000000000000', SelloSAT: 'SIMULADO-SIN-VALIDEZ-FISCAL' })}/>
  </cfdi:Complemento>
</cfdi:Comprobante>
`;
}

// Estado de timbrado de una nómina: qué recibos están timbrados y qué les falta a los demás
export async function estado(idNomina) {
  const { n, recibos } = await datos(idNomina);
  const { rows: cfdis } = await pool.query('SELECT id_empleado, uuid, timbrado_en, simulado, estado, total FROM cfdi_nomina WHERE id_nomina = $1', [idNomina]);
  const porEmp = new Map(cfdis.map((c) => [c.id_empleado, c]));
  return {
    emisor_faltan: validarEmisor(n),
    recibos: recibos.map((r) => ({
      id_empleado: r.id_empleado, numero_empleado: r.numero_empleado,
      nombre: [r.nombres, r.primer_apellido].join(' '), cfdi: porEmp.get(r.id_empleado) ?? null, faltan: validar(n, r),
    })),
  };
}

// Timbra (en simulación) todos los recibos pendientes de una nómina pagada
export async function timbrar(idNomina, usuario) {
  const { n, recibos } = await datos(idNomina);
  if (n.estatus !== 'PAGADA') throw errorHttp(409, 'Primero marca la nómina como pagada: el CFDI de nómina se emite al pagar');
  const faltaEmisor = validarEmisor(n);
  if (faltaEmisor.length) throw errorHttp(400, `Faltan datos fiscales de la empresa: ${faltaEmisor.join(', ')}`);
  const { rows: ya } = await pool.query('SELECT id_empleado FROM cfdi_nomina WHERE id_nomina = $1', [idNomina]);
  const hechos = new Set(ya.map((x) => x.id_empleado));
  const resultado = { timbrados: 0, ya_timbrados: hechos.size, con_errores: [] };
  for (const r of recibos) {
    if (hechos.has(r.id_empleado)) continue;
    const faltan = validar(n, r);
    if (faltan.length) { resultado.con_errores.push({ nombre: [r.nombres, r.primer_apellido].join(' '), faltan }); continue; }
    const uuid = randomUUID(); const fecha = Date.now();
    const total = r.lineas.reduce((t, l) => t + (l.tipo === 'PERCEPCION' ? l.monto : -l.monto), 0);
    await pool.query(`INSERT INTO cfdi_nomina (id_nomina, id_empleado, uuid, serie_folio, total, xml, simulado, id_usuario)
      VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7) ON CONFLICT DO NOTHING`,
    [idNomina, r.id_empleado, uuid, `NOM-${n.id_nomina}-${r.numero_empleado}`, total, xmlRecibo(n, r, uuid, fecha), usuario?.id_usuario ?? null]);
    resultado.timbrados += 1;
  }
  return resultado;
}

export async function xml(idNomina, idEmpleado) {
  const { rows: [c] } = await pool.query('SELECT * FROM cfdi_nomina WHERE id_nomina = $1 AND id_empleado = $2', [idNomina, idEmpleado]);
  return c ?? null;
}

export async function todos(idNomina) {
  const { rows } = await pool.query('SELECT * FROM cfdi_nomina WHERE id_nomina = $1 ORDER BY serie_folio', [idNomina]);
  return rows;
}
