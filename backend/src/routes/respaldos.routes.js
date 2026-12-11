import { Router } from 'express';
import * as respaldos from '../services/respaldos.service.js';
import { permitir } from '../middlewares/auth.js';
import { h } from '../utils.js';

// Solo el dueño del despacho: el respaldo contiene los datos de todas las empresas
const router = Router();
router.use(permitir('SUPER_ADMIN'));

router.get('/', h(async (req, res) => res.json(await respaldos.historial())));

router.post('/', h(async (req, res) => {
  const { buffer, nombreZip, registro } = await respaldos.generar(req.user.id_usuario);
  res.set({
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${nombreZip}"`,
    'Content-Length': buffer.length,
    'X-Respaldo-Id': registro.id_respaldo,
    'Access-Control-Expose-Headers': 'Content-Disposition, X-Respaldo-Id',
    'Cache-Control': 'no-store',
  });
  res.send(buffer);
}));

export default router;
