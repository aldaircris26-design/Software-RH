import { Router } from 'express';
import multer from 'multer';
import * as p from '../services/portal.service.js';
import { documentos } from '../services/rh.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { exigirEmpresa, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

// Portal del empleado: lo propio de cada quien. RH puede consultar o actuar sobre un empleado de sus empresas.
const router = Router();
const ADMINISTRA = ['SUPER_ADMIN', 'ADMIN_EMPRESA'];
const subir = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ? cb(null, true)
    : cb(Object.assign(new Error('Sube un PDF o una imagen (JPG, PNG, WEBP)'), { status: 400 }))) });

// Empleado objetivo: el propio, o el que indique RH (dentro de sus empresas)
async function objetivo(req, idParam) {
  const pedido = Number(idParam || 0);
  if (!STAFF.includes(req.user.rol) || !pedido) {
    if (!req.user.id_empleado) throw errorHttp(403, 'Tu cuenta no está ligada a un empleado');
    if (pedido && pedido !== req.user.id_empleado) throw errorHttp(403, 'Solo puedes consultar tu propia información');
    return req.user.id_empleado;
  }
  const emp = await empresaDeEmpleado(pedido);
  if (!emp) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, emp.id_empresa);
  return pedido;
}

router.get('/resumen', h(async (req, res) => {
  const id = await objetivo(req, req.query.id_empleado);
  const [horario, periodo, prestamos] = await Promise.all([p.horario(id), p.incidenciasPeriodo(id), p.misPrestamos(id)]);
  res.json({ horario, periodo, prestamos });
}));

router.put('/horario/:idEmpleado', h(async (req, res) => {
  if (!ADMINISTRA.includes(req.user.rol)) throw errorHttp(403, 'Solo RH puede cambiar horarios');
  res.json(await p.guardarHorario(await objetivo(req, req.params.idEmpleado), req.body.dias));
}));

router.put('/contacto', h(async (req, res) => {
  // Solo el propio empleado actualiza sus datos de contacto; los datos fiscales siguen bloqueados
  if (!req.user.id_empleado) throw errorHttp(403, 'Tu cuenta no está ligada a un empleado');
  res.json(await p.actualizarContacto(req.user.id_empleado, req.body ?? {}));
}));

router.get('/constancia', h(async (req, res) => {
  const id = await objetivo(req, req.query.id_empleado);
  const { doc, nombreArchivo } = await p.constancia(id, req.query.con_sueldo === '1', req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  doc.pipe(res);
}));

router.get('/documentos', h(async (req, res) => res.json(await documentos(await objetivo(req, req.query.id_empleado)))));

router.post('/documentos/:tipo', subir.single('documento'), h(async (req, res) => {
  if (!req.file) throw errorHttp(400, 'Adjunta el archivo');
  const id = await objetivo(req, req.query.id_empleado);
  if (STAFF.includes(req.user.rol) && !ADMINISTRA.includes(req.user.rol)) throw errorHttp(403, 'Solo RH o el propio empleado pueden subir documentos');
  res.json(await p.subirDocumento(id, req.params.tipo, req.file, id === req.user.id_empleado, req.user));
}));

router.get('/documentos/:tipo/archivo', h(async (req, res) => {
  const id = await objetivo(req, req.query.id_empleado);
  const d = await p.archivoDocumento(id, req.params.tipo);
  if (!d) throw errorHttp(404, 'Ese documento no tiene archivo');
  res.setHeader('Content-Type', d.archivo_mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(d.archivo_nombre)}"`);
  res.send(d.archivo);
}));

router.get('/avisos', h(async (req, res) => res.json(await p.comunicadosDe(await objetivo(req)))));
router.post('/avisos/:id/enterado', h(async (req, res) => {
  if (!req.user.id_empleado) throw errorHttp(403, 'Tu cuenta no está ligada a un empleado');
  res.json(await p.enterado(Number(req.params.id), req.user.id_empleado));
}));

export default router;
