import { Router } from 'express';
import * as s from '../services/nominas.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { auditarNomina } from '../ia/auditoria.js';
import { datosRecibos, enviarPDF, misRecibos } from '../services/recibos.service.js';
import { alcance, exigirEmpresa, permitir, STAFF, NOMINA } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';
import archiver from 'archiver';
import * as cfdi from '../services/cfdi.service.js';
import { enviar as enviarExcel, hojaContador } from '../services/excel.service.js';

const router = Router();
const ver = permitir(...STAFF);
const operar = permitir(...NOMINA);

// Carga la nómina y verifica que el usuario tenga acceso a su empresa
async function cargar(req, { editable = false } = {}) {
  const n = await s.cabecera(req.params.id);
  if (!n) throw errorHttp(404, 'Nómina no encontrada');
  exigirEmpresa(req, n.id_empresa);
  if (editable && !['BORRADOR', 'CALCULADA'].includes(n.estatus)) {
    throw errorHttp(409, `La nómina está ${n.estatus} y ya no se puede modificar`);
  }
  return n;
}

router.get('/', ver, h(async (req, res) => res.json(await s.listar(req.query, alcance(req)))));

// Recibos del propio empleado (cualquier rol con empleado ligado): solo nóminas pagadas
router.get('/mis-recibos', h(async (req, res) => {
  if (!req.user.id_empleado) throw errorHttp(403, 'Tu cuenta no está ligada a un empleado');
  res.json(await misRecibos(req.user.id_empleado));
}));

const nombrePDF = (n, sufijo) => `recibos-${n.periodo_nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-')}${sufijo}.pdf`;

// Todos los recibos de una nómina en un PDF (una hoja por empleado, para firmar)
router.get('/:id/recibos-pdf', ver, h(async (req, res) => {
  await cargar(req);
  const d = await datosRecibos(Number(req.params.id));
  if (!d.recibos.length) throw errorHttp(400, 'La nómina no tiene recibos');
  enviarPDF(res, nombrePDF(d.nomina, ''), d.nomina, d.recibos);
}));

// Recibo de un empleado: RH/contador de la empresa, o el propio empleado si ya se pagó
router.get('/:id/recibos/:idEmpleado/pdf', h(async (req, res) => {
  const idEmpleado = Number(req.params.idEmpleado);
  const propio = req.user.id_empleado === idEmpleado;
  const d = await datosRecibos(Number(req.params.id), idEmpleado);
  if (!d) throw errorHttp(404, 'Nómina no encontrada');
  if (STAFF.includes(req.user.rol)) exigirEmpresa(req, d.nomina.id_empresa);
  else if (!propio) throw errorHttp(403, 'Solo puedes descargar tus propios recibos');
  else if (d.nomina.estatus !== 'PAGADA') throw errorHttp(403, 'El recibo estará disponible cuando se pague la nómina');
  if (!d.recibos.length) throw errorHttp(404, 'No hay recibo para ese empleado en esta nómina');
  enviarPDF(res, nombrePDF(d.nomina, `-${d.recibos[0].numero_empleado}`), d.nomina, d.recibos);
}));

router.get('/:id', ver, h(async (req, res) => {
  await cargar(req);
  res.json(await s.detalle(req.params.id));
}));

router.post('/', operar, h(async (req, res) => {
  const d = req.body;
  for (const c of ['id_empresa', 'periodo_nombre', 'tipo_periodo', 'fecha_inicio', 'fecha_fin', 'fecha_pago']) {
    if (!d[c]) throw errorHttp(400, `Falta el campo ${c}`);
  }
  if (d.fecha_fin < d.fecha_inicio) throw errorHttp(400, 'La fecha de fin no puede ser antes del inicio');
  exigirEmpresa(req, d.id_empresa);
  res.status(201).json(await s.crear(d));
}));

router.post('/:id/detalles', operar, h(async (req, res) => {
  const n = await cargar(req, { editable: true });
  const { id_empleado, id_concepto, monto } = req.body;
  if (!id_empleado || !id_concepto || !(Number(monto) >= 0)) throw errorHttp(400, 'Empleado, concepto y monto (≥ 0) son obligatorios');
  const emp = await empresaDeEmpleado(id_empleado);
  if (!emp || emp.id_empresa !== n.id_empresa) throw errorHttp(400, 'El empleado no pertenece a la empresa de esta nómina');
  res.status(201).json(await s.guardarLinea(n.id_nomina, req.body));
}));

router.delete('/:id/detalles/:idDetalle', operar, h(async (req, res) => {
  const n = await cargar(req, { editable: true });
  if (!(await s.borrarLinea(n.id_nomina, req.params.idDetalle))) throw errorHttp(404, 'Renglón no encontrado');
  res.status(204).end();
}));

router.post('/:id/generar-sueldos', operar, h(async (req, res) => {
  const n = await cargar(req, { editable: true });
  res.json({ renglones: await s.generarSueldos(n) });
}));

router.post('/:id/auditar', operar, h(async (req, res) => {
  await cargar(req);
  res.json(await auditarNomina(req.params.id));
}));

const TRANSICIONES = {
  BORRADOR: ['CALCULADA', 'CANCELADA'],
  CALCULADA: ['BORRADOR', 'PAGADA', 'CANCELADA'],
  PAGADA: [],
  CANCELADA: [],
};

router.patch('/:id/estatus', operar, h(async (req, res) => {
  const n = await cargar(req);
  const { estatus } = req.body;
  if (!TRANSICIONES[n.estatus]?.includes(estatus)) {
    throw errorHttp(409, `No se puede pasar de ${n.estatus} a ${estatus}`);
  }
  if (estatus === 'PAGADA') {
    const pendientes = await s.alertasAltasPendientes(n.id_nomina);
    if (pendientes) throw errorHttp(409, `Hay ${pendientes} alerta(s) de severidad ALTA sin revisar. Revísalas antes de pagar.`);
  }
  res.json(await s.cambiarEstatus(n.id_nomina, estatus));
}));

// Hoja de Excel con el cálculo de ISR e IMSS para que la revise el contador
router.get('/:id/calculo-excel', ver, h(async (req, res) => {
  await cargar(req);
  const { wb, nombre } = await hojaContador(Number(req.params.id));
  await enviarExcel(res, wb, nombre);
}));

// Costo de la nómina para la empresa: cuotas patronales IMSS, fondo de retiro e INFONAVIT
router.get('/:id/costo-patronal', ver, h(async (req, res) => {
  await cargar(req);
  res.json(await s.costoPatronal(Number(req.params.id)));
}));

// CFDI de nómina (timbrado simulado en la demo)
router.get('/:id/cfdi', ver, h(async (req, res) => {
  await cargar(req);
  res.json(await cfdi.estado(Number(req.params.id)));
}));

router.post('/:id/timbrar', operar, h(async (req, res) => {
  await cargar(req);
  res.json(await cfdi.timbrar(Number(req.params.id), req.user));
}));

router.get('/:id/cfdi-zip', ver, h(async (req, res) => {
  const n = await cargar(req);
  const lista = await cfdi.todos(n.id_nomina);
  if (!lista.length) throw errorHttp(404, 'Esta nómina aún no tiene recibos timbrados');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="cfdi-nomina-${n.id_nomina}.zip"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  const zip = archiver('zip', { zlib: { level: 9 } });
  zip.pipe(res);
  for (const c of lista) zip.append(c.xml, { name: `${c.serie_folio}_${c.uuid}.xml` });
  await zip.finalize();
}));

router.get('/:id/cfdi/:idEmpleado/xml', h(async (req, res) => {
  const idEmpleado = Number(req.params.idEmpleado);
  const n = await s.cabecera(req.params.id);
  if (!n) throw errorHttp(404, 'Nómina no encontrada');
  if (STAFF.includes(req.user.rol)) exigirEmpresa(req, n.id_empresa);
  else if (req.user.id_empleado !== idEmpleado) throw errorHttp(403, 'Solo puedes descargar tus propios comprobantes');
  const c = await cfdi.xml(n.id_nomina, idEmpleado);
  if (!c) throw errorHttp(404, 'Este recibo aún no está timbrado');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${c.serie_folio}_${c.uuid}.xml"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.send(c.xml);
}));

export default router;
