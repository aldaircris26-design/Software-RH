import { Router } from 'express';
import multer from 'multer';
import * as s from '../services/permisos.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { alcance, exigirEmpresa, permitir } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
// Lo que se puede pedir; con o sin goce lo decide RH al aprobar un PERMISO
const TIPOS = ['VACACIONES', 'INCAPACIDAD', 'PERMISO'];
const MIMES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (MIMES.includes(file.mimetype) ? cb(null, true)
    : cb(Object.assign(new Error('El justificante debe ser PDF o imagen (JPG, PNG, WEBP)'), { status: 400 }))) });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
// La bandeja completa (ver, registrar y resolver) es de Dirección; los demás solo ven y piden lo suyo
const soloPropio = (req) => req.user.rol !== 'SUPER_ADMIN';

router.use((req, res, next) => {
  if (soloPropio(req) && !req.user.id_empleado) {
    return res.status(403).json({ error: 'Tu cuenta no está ligada a un empleado' });
  }
  return next();
});

router.get('/', h(async (req, res) => {
  const filtros = { ...req.query };
  if (soloPropio(req)) filtros.id_empleado = req.user.id_empleado; // solo las suyas
  res.json(await s.listar(filtros, soloPropio(req) ? null : alcance(req)));
}));

router.get('/saldo/:idEmpleado', h(async (req, res) => {
  if (soloPropio(req) && Number(req.params.idEmpleado) !== req.user.id_empleado) {
    throw errorHttp(403, 'Solo puedes consultar tu propio saldo');
  }
  res.json(await s.saldoVacaciones(req.params.idEmpleado));
}));

router.post('/', upload.single('documento'), h(async (req, res) => {
  const datos = { ...req.body };
  if (soloPropio(req)) datos.id_empleado = req.user.id_empleado;
  datos.id_empleado = Number(datos.id_empleado);
  datos.motivo = String(datos.motivo ?? '').trim().slice(0, 200);
  if (!datos.id_empleado || !TIPOS.includes(datos.tipo) || !datos.fecha_inicio || !datos.fecha_fin) {
    throw errorHttp(400, 'Empleado, tipo y fechas son obligatorios');
  }
  if (datos.fecha_fin < datos.fecha_inicio) throw errorHttp(400, 'La fecha de fin no puede ser antes del inicio');
  if (datos.tipo === 'PERMISO' && datos.motivo.length < 3) throw errorHttp(400, 'Escribe el motivo del permiso');
  // Sin el certificado del IMSS nómina no puede justificar la falta ante el Seguro Social
  if (datos.tipo === 'INCAPACIDAD' && !req.file) throw errorHttp(400, 'Adjunta el certificado de incapacidad del IMSS (PDF o foto)');
  if (s.diasHabiles(datos.fecha_inicio, datos.fecha_fin) < 1) throw errorHttp(400, 'Las fechas no incluyen ningún día hábil');
  // Solo una incapacidad puede registrarse con fechas pasadas
  if (datos.tipo !== 'INCAPACIDAD' && datos.fecha_inicio < hoy()) throw errorHttp(400, 'No puedes pedir días que ya pasaron (salvo una incapacidad)');
  if (!soloPropio(req)) {
    const emp = await empresaDeEmpleado(datos.id_empleado);
    if (!emp) throw errorHttp(404, 'Empleado no encontrado');
    exigirEmpresa(req, emp.id_empresa);
  }
  if (datos.tipo === 'VACACIONES') {
    const saldo = await s.saldoVacaciones(datos.id_empleado);
    const libres = Math.max((saldo?.correspondientes ?? 0) - (saldo?.usados ?? 0) - (saldo?.pendientes ?? 0), 0);
    const dias = s.diasHabiles(datos.fecha_inicio, datos.fecha_fin);
    if (dias > libres) throw errorHttp(400, `Excedes tu saldo disponible por ${dias - libres} día(s): pides ${dias} y tienes ${libres}`);
  }
  res.status(201).json(await s.crear(datos, req.file));
}));

// El empleado cancela su propia solicitud mientras siga pendiente
router.post('/:id/cancelar', h(async (req, res) => {
  const sol = await s.obtener(req.params.id);
  if (!sol) throw errorHttp(404, 'Solicitud no encontrada');
  if (soloPropio(req)) { if (sol.id_empleado !== req.user.id_empleado) throw errorHttp(403, 'No es tu solicitud'); } else exigirEmpresa(req, sol.id_empresa);
  if (sol.estado_aprobacion !== 'PENDIENTE') throw errorHttp(409, 'Solo se puede cancelar una solicitud pendiente');
  res.json(await s.cancelar(sol.id_solicitud));
}));

// Justificante adjunto: lo ve el propio empleado o RH de su empresa
router.get('/:id/evidencia', h(async (req, res) => {
  const sol = await s.obtener(req.params.id);
  if (!sol) throw errorHttp(404, 'Solicitud no encontrada');
  if (soloPropio(req)) { if (sol.id_empleado !== req.user.id_empleado) throw errorHttp(403, 'No es tu solicitud'); } else exigirEmpresa(req, sol.id_empresa);
  const ev = await s.evidencia(sol.id_solicitud);
  if (!ev) throw errorHttp(404, 'Esta solicitud no tiene justificante');
  res.setHeader('Content-Type', ev.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(ev.nombre)}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  res.send(ev.contenido);
}));

router.patch('/:id', permitir('SUPER_ADMIN'), h(async (req, res) => {
  const { estado_aprobacion, goce } = req.body;
  const comentario = String(req.body.comentario ?? '').trim().slice(0, 300);
  if (!['APROBADO', 'RECHAZADO'].includes(estado_aprobacion)) throw errorHttp(400, 'Estado inválido');
  const sol = await s.obtener(req.params.id);
  if (!sol) throw errorHttp(404, 'Solicitud no encontrada');
  exigirEmpresa(req, sol.id_empresa);
  if (sol.estado_aprobacion !== 'PENDIENTE') throw errorHttp(409, 'Esta solicitud ya fue resuelta');
  if (estado_aprobacion === 'RECHAZADO' && comentario.length < 3) throw errorHttp(400, 'Escribe el motivo del rechazo para que el empleado lo vea');
  if (estado_aprobacion === 'APROBADO' && sol.tipo === 'PERMISO' && typeof goce !== 'boolean') {
    throw errorHttp(400, 'Indica si el permiso es con goce o sin goce de sueldo');
  }
  res.json(await s.resolver(sol, estado_aprobacion, { goce, comentario, usuario: req.user }));
}));

export default router;
