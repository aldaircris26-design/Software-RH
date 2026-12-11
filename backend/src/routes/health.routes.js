import { Router } from 'express';
import { pool } from '../config/db.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT NOW() AS hora_servidor,
             (SELECT COUNT(*) FROM empresas)::int  AS empresas,
             (SELECT COUNT(*) FROM empleados)::int AS empleados
    `);
    res.json({ ok: true, ...rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
