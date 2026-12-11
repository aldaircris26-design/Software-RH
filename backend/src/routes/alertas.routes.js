import { Router } from 'express';
import * as alertas from '../services/alertas.service.js';
import { alcance, exigirEmpresa, permitir, STAFF, NOMINA } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();

router.get('/', permitir(...STAFF), h(async (req, res) => {
  res.json(await alertas.listar(req.query, alcance(req)));
}));

router.patch('/:id', permitir(...NOMINA), h(async (req, res) => {
  const doc = await alertas.buscar(req.params.id);
  if (!doc) throw errorHttp(404, 'Alerta no encontrada');
  if (doc.id_empresa) exigirEmpresa(req, Number(doc.id_empresa));
  res.json(await alertas.marcar(doc, Boolean(req.body.revisada), req.user.id_usuario));
}));

export default router;
