import { Router } from 'express';
import * as s from '../services/nominas.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { auditarNomina } from '../ia/auditoria.js';
import { alcance, exigirEmpresa, permitir, STAFF, NOMINA } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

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

export default router;
