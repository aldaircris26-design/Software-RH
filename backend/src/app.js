import express from 'express';
import cors from 'cors';
import { requireAuth } from './middlewares/auth.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import panelRoutes from './routes/panel.routes.js';
import catalogosRoutes from './routes/catalogos.routes.js';
import empleadosRoutes from './routes/empleados.routes.js';
import asistenciasRoutes from './routes/asistencias.routes.js';
import permisosRoutes from './routes/permisos.routes.js';
import nominasRoutes from './routes/nominas.routes.js';
import alertasRoutes from './routes/alertas.routes.js';
import iaRoutes from './routes/ia.routes.js';
import usuariosRoutes from './routes/usuarios.routes.js';
import respaldosRoutes from './routes/respaldos.routes.js';
import inventarioRoutes from './routes/inventario.routes.js';
import rhRoutes from './routes/rh.routes.js';
import costosRoutes from './routes/costos.routes.js';
import importarRoutes from './routes/importar.routes.js';
import portalRoutes from './routes/portal.routes.js';
import { publicas as bienvenidaRoutes, privadas as ingresosRoutes } from './routes/ingresos.routes.js';

const app = express();

// Para registrar la IP real del usuario en sus sesiones
app.set('trust proxy', 1);

const allowedOrigins = [
  'https://adminrhn.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
];

app.use(cors({
  origin(origin, callback) {
    // En desarrollo se acepta cualquier puerto de localhost (Vite cambia de puerto si el 5173 está ocupado)
    const local = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin ?? '');
    if (!origin || local || allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
      return callback(null, true);
    }
    return callback(Object.assign(new Error(`Origen no permitido: ${origin}`), { status: 403 }));
  },
  credentials: true,
}));

app.use(express.json());

// Rutas públicas
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
// Enlace de bienvenida: la persona contratada aún no tiene cuenta (el token del enlace es su acceso)
app.use('/api/bienvenida', bienvenidaRoutes);

// A partir de aquí todo requiere sesión
app.use('/api', requireAuth);
app.use('/api/panel', panelRoutes);
app.use('/api', catalogosRoutes);
app.use('/api/empleados', empleadosRoutes);
app.use('/api/asistencias', asistenciasRoutes);
app.use('/api/permisos', permisosRoutes);
app.use('/api/nominas', nominasRoutes);
app.use('/api/alertas', alertasRoutes);
app.use('/api/ia', iaRoutes);
app.use('/api/inventario', inventarioRoutes);
app.use('/api/rh/ingresos', ingresosRoutes);
app.use('/api/rh', rhRoutes);
app.use('/api/costos', costosRoutes);
app.use('/api/importar', importarRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/admin/respaldos', respaldosRoutes);
app.use('/api/admin', usuariosRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Traduce errores a mensajes entendibles
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message, ...(err.codigo ? { codigo: err.codigo } : {}), ...(err.errores ? { errores: err.errores } : {}) });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'El archivo no puede pesar más de 5 MB' });

  switch (err.code) {
    case '23505': { // UNIQUE
      const campo = err.detail?.match(/\((.+?)\)=/)?.[1] ?? 'dato';
      return res.status(409).json({ error: `Ya existe un registro con ese ${campo}` });
    }
    case '23503':
      return res.status(400).json({ error: 'Hace referencia a un registro que no existe' });
    case '23514':
      return res.status(400).json({ error: 'Algún valor no cumple las reglas de la base de datos' });
    case '22P02': // incluye UUID mal formado
    case '22007':
    case '22008':
      return res.status(400).json({ error: 'Formato de dato inválido' });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

export default app;
