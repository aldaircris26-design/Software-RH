import { Router } from 'express';
import * as s from '../services/inventario.service.js';
import { alcance, exigirEmpresa, permitir } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();

// Quién entra al módulo: dirección, RH/administración de la empresa y almacén.
// El contador externo no lo necesita y el empleado no lo ve.
export const INVENTARIO = ['SUPER_ADMIN', 'ADMIN_EMPRESA', 'ALMACEN'];
// El cruce de faltantes con personas solo lo ve la dirección y RH
const DIRECCION = ['SUPER_ADMIN', 'ADMIN_EMPRESA'];

router.use(permitir(...INVENTARIO));

const requeridos = (body, campos) => {
  const faltan = campos.filter((c) => body[c] === undefined || body[c] === null || body[c] === '');
  if (faltan.length) throw errorHttp(400, `Faltan datos: ${faltan.join(', ')}`);
};

const hoy = () => new Date().toISOString().slice(0, 10);
const haceDias = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

router.get('/almacenes', h(async (req, res) => res.json(await s.almacenes(alcance(req)))));
router.post('/almacenes', permitir(...DIRECCION), h(async (req, res) => {
  requeridos(req.body, ['id_empresa', 'nombre']);
  exigirEmpresa(req, req.body.id_empresa);
  res.status(201).json(await s.crearAlmacen(req.body));
}));

router.get('/personal', h(async (req, res) => res.json(await s.personal(alcance(req)))));

router.get('/productos', h(async (req, res) => res.json(await s.productos(req.query, alcance(req)))));
router.post('/productos', h(async (req, res) => {
  requeridos(req.body, ['id_empresa', 'sku', 'nombre']);
  exigirEmpresa(req, req.body.id_empresa);
  res.status(201).json(await s.crearProducto(req.body));
}));
router.patch('/productos/:id', h(async (req, res) => {
  res.json(await s.actualizarProducto(Number(req.params.id), req.body, alcance(req)));
}));

router.get('/existencias', h(async (req, res) => res.json(await s.existencias(req.query, alcance(req)))));

router.get('/movimientos', h(async (req, res) => res.json(await s.movimientos(req.query, alcance(req)))));
router.post('/movimientos', h(async (req, res) => {
  requeridos(req.body, ['tipo', 'id_almacen', 'id_producto', 'cantidad']);
  res.status(201).json(await s.registrarMovimiento(req.body, req.user, alcance(req)));
}));

router.get('/conteos', h(async (req, res) => res.json(await s.conteos(req.query, alcance(req)))));
router.post('/conteos', h(async (req, res) => {
  requeridos(req.body, ['id_almacen', 'turno']);
  res.status(201).json(await s.crearConteo(req.body, req.user, alcance(req)));
}));
router.get('/conteos/:id', h(async (req, res) => res.json(await s.conteo(Number(req.params.id), alcance(req)))));
router.put('/conteos/:id/captura', h(async (req, res) => {
  res.json(await s.capturar(Number(req.params.id), req.body.detalles, alcance(req)));
}));
router.post('/conteos/:id/cerrar', h(async (req, res) => {
  res.json(await s.cerrarConteo(Number(req.params.id), req.user, alcance(req)));
}));

router.get('/reportes/faltantes', permitir(...DIRECCION), h(async (req, res) => {
  const desde = req.query.desde || haceDias(30);
  const hasta = req.query.hasta || hoy();
  res.json(await s.reporteFaltantes({ ...req.query, desde, hasta }, alcance(req)));
}));

router.get('/resumen', permitir(...DIRECCION), h(async (req, res) => res.json(await s.resumenPanel(alcance(req)))));

export default router;
