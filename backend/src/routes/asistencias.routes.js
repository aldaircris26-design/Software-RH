import { Router } from 'express';
import * as s from '../services/asistencias.service.js';
import { alcance, exigirEmpresa, permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
const ESTATUS = ['ASISTENCIA', 'FALTA', 'RETARDO', 'INCAPACIDAD', 'VACACIONES', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'];

router.get('/', permitir(...STAFF), h(async (req, res) => res.json(await s.listar(req.query, alcance(req)))));
router.get('/resumen', permitir(...STAFF), h(async (req, res) => res.json(await s.resumen(req.query, alcance(req)))));

router.post('/', permitir(...STAFF), h(async (req, res) => {
  const { id_empleado, fecha, hora_entrada, hora_salida, estatus } = req.body;
  if (!id_empleado || !fecha || !ESTATUS.includes(estatus)) throw errorHttp(400, 'Empleado, fecha y estatus son obligatorios');

  const emp = await s.empresaDeEmpleado(id_empleado);
  if (!emp) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, emp.id_empresa);

  const conHorario = ['ASISTENCIA', 'RETARDO'].includes(estatus);
  if (conHorario && !hora_entrada) throw errorHttp(400, 'La hora de entrada es obligatoria para asistencias y retardos');
  if (hora_entrada && hora_salida && hora_salida <= hora_entrada) throw errorHttp(400, 'La salida debe ser después de la entrada');
  if (hora_entrada && hora_salida) {
    const [h1, m1] = hora_entrada.split(':').map(Number);
    const [h2, m2] = hora_salida.split(':').map(Number);
    if ((h2 * 60 + m2) - (h1 * 60 + m1) > 12 * 60) {
      throw errorHttp(400, 'La jornada ordinaria más horas extra no puede pasar de 12 horas diarias (LFT, reforma 2026)');
    }
  }

  const fila = await s.guardar({
    ...req.body,
    hora_entrada: conHorario ? hora_entrada : null,
    hora_salida: conHorario ? hora_salida : null,
  });
  res.status(fila.actualizado ? 200 : 201).json(fila);
}));

export default router;
