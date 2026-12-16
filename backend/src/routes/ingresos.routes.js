import { Router } from 'express';
import multer from 'multer';
import * as s from '../services/ingresos.service.js';
import { alcance, exigirEmpresa, permitir } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const subir = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ? cb(null, true)
    : cb(Object.assign(new Error('Sube un PDF o una foto (JPG, PNG o WEBP)'), { status: 400 }))) });

// Límite sencillo por IP para el enlace público (evita que alguien pruebe enlaces al azar)
const visitas = new Map();
function limitar(req, res, next) {
  const ahora = Date.now();
  const r = visitas.get(req.ip) ?? { n: 0, desde: ahora };
  if (ahora - r.desde > 10 * 60 * 1000) { r.n = 0; r.desde = ahora; }
  r.n += 1;
  visitas.set(req.ip, r);
  if (r.n > 120) return next(errorHttp(429, 'Demasiadas solicitudes. Espera unos minutos.'));
  if (visitas.size > 5000) visitas.clear();
  return next();
}

// ---------- Públicas: /api/bienvenida/:token ----------
export const publicas = Router();
publicas.use(limitar);
publicas.get('/:token', h(async (req, res) => res.json(await s.verPublico(req.params.token))));
publicas.post('/:token/documentos/:tipo', subir.single('documento'), h(async (req, res) => {
  if (!req.file) throw errorHttp(400, 'Adjunta el archivo');
  res.json(await s.subirPublico(req.params.token, req.params.tipo, req.file));
}));
publicas.delete('/:token/documentos/:tipo', h(async (req, res) => res.json(await s.quitarPublico(req.params.token, req.params.tipo))));
publicas.post('/:token/enviar', h(async (req, res) => res.json(await s.enviarPublico(req.params.token, req.body))));

// ---------- Para RH: /api/rh/ingresos ----------
export const privadas = Router();
privadas.use(permitir('SUPER_ADMIN', 'ADMIN_EMPRESA'));
privadas.get('/', h(async (req, res) => res.json(await s.listar(alcance(req)))));
privadas.post('/', h(async (req, res) => {
  if (!req.body.id_empresa) throw errorHttp(400, 'Elige la empresa');
  exigirEmpresa(req, Number(req.body.id_empresa));
  res.status(201).json(await s.crear(req.body, req.user));
}));
privadas.get('/:id', h(async (req, res) => res.json(await s.detalle(Number(req.params.id), alcance(req)))));
privadas.get('/:id/documentos/:tipo', h(async (req, res) => {
  const d = await s.archivo(Number(req.params.id), req.params.tipo, alcance(req));
  res.setHeader('Content-Type', d.archivo_mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(d.archivo_nombre)}"`);
  res.send(d.archivo);
}));
privadas.post('/:id/enlace', h(async (req, res) => res.json(await s.renovar(Number(req.params.id), alcance(req)))));
privadas.post('/:id/devolver', h(async (req, res) => res.json(await s.devolver(Number(req.params.id), alcance(req)))));
privadas.post('/:id/cancelar', h(async (req, res) => res.json(await s.cancelar(Number(req.params.id), alcance(req)))));
privadas.post('/:id/activar', h(async (req, res) => res.json(await s.activar(Number(req.params.id), req.body, alcance(req), req.user))));
