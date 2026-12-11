import 'dotenv/config';
import app from './app.js';
import { pool } from './config/db.js';
import { asegurarEsquema } from './config/esquema.js';
import { cerrarVencidasTodas } from './services/sesiones.service.js';
import { estadoIA } from './ia/cliente.js';

const PORT = process.env.PORT || 3000;

try {
  await pool.query('SELECT 1');
  console.log('✅ Conectado a PostgreSQL');
  await asegurarEsquema();
  console.log('✅ Esquema verificado');
  const ia = estadoIA();
  console.log(ia.disponible ? `✅ IA: ${ia.proveedor} (${ia.modelo})` : 'ℹ️  IA no configurada: se usarán solo reglas');
  app.listen(PORT, () => {
    console.log(`🚀 API corriendo en http://localhost:${PORT}`);
  });
  // Limpieza de sesiones vencidas cada minuto
  setInterval(() => cerrarVencidasTodas().catch((e) => console.error('Limpieza de sesiones:', e.message)), 60 * 1000);
} catch (error) {
  console.error('❌ No se pudo iniciar:', error.message);
  process.exit(1);
}