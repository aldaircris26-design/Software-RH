import { Router } from 'express';
import multer from 'multer';
import { enviar, importarEmpleados, importarProductos, plantilla } from '../services/excel.service.js';
import { exigirEmpresa, permitir } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.use(permitir('SUPER_ADMIN', 'ADMIN_EMPRESA'));

router.get('/plantilla/:tipo', h(async (req, res) => {
  const { wb, nombre } = await plantilla(req.params.tipo);
  await enviar(res, wb, nombre);
}));

// Sin ?confirmar=1 solo revisa el archivo y devuelve la vista previa con los errores de cada fila
router.post('/:tipo', upload.single('documento'), h(async (req, res) => {
  if (!req.file) throw errorHttp(400, 'Adjunta el archivo de Excel');
  const idEmpresa = Number(req.query.id_empresa);
  if (!idEmpresa) throw errorHttp(400, 'Elige la empresa');
  exigirEmpresa(req, idEmpresa);
  const confirmar = req.query.confirmar === '1';
  if (req.params.tipo === 'empleados') return res.json(await importarEmpleados(req.file.buffer, idEmpresa, confirmar));
  if (req.params.tipo === 'productos') return res.json(await importarProductos(req.file.buffer, idEmpresa, confirmar, req.user));
  throw errorHttp(404, 'Tipo de carga no válido');
}));

export default router;
