import { Router } from 'express';
import * as s from '../services/permisos.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { alcance, exigirEmpresa, permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
const TIPOS = ['VACACIONES', 'INCAPACIDAD', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'];

router.get('/', h(async (req, res) => {
  const filtros = { ...req.query };
  if (req.user.rol === 'EMPLEADO') filtros.id_empleado = req.user.id_empleado; // solo las suyas
  res.json(await s.listar(filtros, req.user.rol === 'EMPLEADO' ? null : alcance(req)));
}));

router.get('/saldo/:idEmpleado', h(async (req, res) => {
  if (req.user.rol === 'EMPLEADO' && Number(req.params.idEmpleado) !== req.user.id_empleado) {
    throw errorHttp(403, 'Solo puedes consultar tu propio saldo');
  }
  res.json(await s.saldoVacaciones(req.params.idEmpleado));
}));

router.post('/', h(async (req, res) => {
  const datos = { ...req.body };
  if (req.user.rol === 'EMPLEADO') datos.id_empleado = req.user.id_empleado;
  if (!datos.id_empleado || !TIPOS.includes(datos.tipo) || !datos.fecha_inicio || !datos.fecha_fin) {
    throw errorHttp(400, 'Empleado, tipo y fechas son obligatorios');
  }
  if (datos.fecha_fin < datos.fecha_inicio) throw errorHttp(400, 'La fecha de fin no puede ser antes del inicio');
  if (req.user.rol !== 'EMPLEADO') {
    const emp = await empresaDeEmpleado(datos.id_empleado);
    if (!emp) throw errorHttp(404, 'Empleado no encontrado');
    exigirEmpresa(req, emp.id_empresa);
  }
  res.status(201).json(await s.crear(datos));
}));

router.patch('/:id', permitir(...STAFF), h(async (req, res) => {
  const { estado_aprobacion } = req.body;
  if (!['APROBADO', 'RECHAZADO'].includes(estado_aprobacion)) throw errorHttp(400, 'Estado inválido');
  const sol = await s.obtener(req.params.id);
  if (!sol) throw errorHttp(404, 'Solicitud no encontrada');
  exigirEmpresa(req, sol.id_empresa);
  if (sol.estado_aprobacion !== 'PENDIENTE') throw errorHttp(409, 'Esta solicitud ya fue resuelta');
  res.json(await s.resolver(sol, estado_aprobacion));
}));

export default router;
