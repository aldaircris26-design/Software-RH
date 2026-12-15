import { Router } from 'express';
import { porSucursal } from '../services/costos.service.js';
import { alcance, permitir, STAFF } from '../middlewares/auth.js';
import { h } from '../utils.js';

const router = Router();
router.use(permitir(...STAFF));

// Costo de personal, pérdidas de inventario y valor del inventario por sucursal
router.get('/sucursales', h(async (req, res) => res.json(await porSucursal(alcance(req), req.query))));

export default router;
