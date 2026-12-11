import { Router } from 'express';
import * as sesiones from '../services/sesiones.service.js';
import * as usuarios from '../services/usuarios.service.js';
import { estadoIA, probarIA } from '../ia/cliente.js';
import { permitir } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

// Administración del despacho: solo el dueño (SUPER_ADMIN)
const router = Router();
router.use(permitir('SUPER_ADMIN'));

const soloEnteros = (lista) => (Array.isArray(lista) ? lista.map(Number).filter(Number.isInteger) : undefined);

router.get('/usuarios', h(async (req, res) => {
  res.json({ usuarios: await sesiones.usuariosConSesion(), config: sesiones.config() });
}));

router.get('/usuarios/empleados-sin-cuenta', h(async (req, res) => res.json(await usuarios.empleadosSinCuenta())));

router.post('/usuarios', h(async (req, res) => {
  const { correo, rol, nombre, id_empleado } = req.body;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo ?? '')) throw errorHttp(400, 'Correo inválido');
  if (!usuarios.ROLES.includes(rol)) throw errorHttp(400, 'Rol inválido');
  if (rol === 'EMPLEADO' && !id_empleado) throw errorHttp(400, 'Una cuenta de empleado debe ligarse a un empleado');
  const empresas = soloEnteros(req.body.empresas) ?? [];
  if (['CONTADOR', 'ADMIN_EMPRESA'].includes(rol) && !empresas.length) throw errorHttp(400, 'Asigna al menos una empresa');
  if (!id_empleado && rol !== 'SUPER_ADMIN' && !nombre) throw errorHttp(400, 'Escribe el nombre de la persona');
  res.status(201).json(await usuarios.crear({ correo, rol, nombre, id_empleado: id_empleado || null, empresas }));
}));

router.patch('/usuarios/:id', h(async (req, res) => {
  const id = Number(req.params.id);
  // Activar o desactivar
  if (typeof req.body.activo === 'boolean') {
    if (id === req.user.id_usuario) throw errorHttp(400, 'No puedes desactivar tu propia cuenta');
    const r = await sesiones.cambiarActivo(id, req.body.activo);
    if (!r) throw errorHttp(404, 'Usuario no encontrado');
    return res.json(r);
  }
  // Rol, nombre y empresas
  const { rol, nombre } = req.body;
  if (rol && !usuarios.ROLES.includes(rol)) throw errorHttp(400, 'Rol inválido');
  if (id === req.user.id_usuario && rol && rol !== 'SUPER_ADMIN') throw errorHttp(400, 'No puedes quitarte el rol de administrador');
  const r = await usuarios.actualizar(id, { rol, nombre, empresas: soloEnteros(req.body.empresas) });
  if (!r) throw errorHttp(404, 'Usuario no encontrado');
  res.json(r);
}));

router.post('/usuarios/:id/restablecer', h(async (req, res) => {
  if (Number(req.params.id) === req.user.id_usuario) throw errorHttp(400, 'Para cambiar tu contraseña usa "Mi perfil"');
  const r = await usuarios.restablecer(req.params.id);
  if (!r) throw errorHttp(404, 'Usuario no encontrado');
  res.json(r);
}));

router.get('/sesiones', h(async (req, res) => res.json(await sesiones.historial())));

router.delete('/sesiones/:id', h(async (req, res) => {
  if (req.params.id === req.user.sid) throw errorHttp(400, 'Para cerrar tu propia sesión usa "Cerrar sesión"');
  if (!(await sesiones.cerrar(req.params.id, 'ADMIN'))) throw errorHttp(404, 'La sesión ya estaba cerrada');
  res.status(204).end();
}));

// Estado y prueba de la IA
router.get('/ia', h(async (req, res) => res.json(estadoIA())));
router.post('/ia/probar', h(async (req, res) => res.json(await probarIA())));

export default router;
