# AdminRHN · Plataforma de RRHH y nómina multiempresa

Sistema para un despacho contable que administra a varias empresas cliente:
empleados, asistencias (registro electrónico 2027), permisos, nómina y auditoría con IA.

**Stack:** React + Vite · Node.js + Express · PostgreSQL · Gemini / Claude API (opcional)

## Base de datos
- **PostgreSQL 14+**: empresas, empleados, contratos, asistencias, permisos, nómina, usuarios, sesiones, respaldos y registros flexibles en columnas `JSONB` (alertas de auditoría `bitacora_auditoria`, expedientes digitales `expedientes_digitales` y evaluaciones de desempeño `evaluaciones_desempeno`).

Para una base nueva basta con cargar `database/schema.sql`. **Al arrancar, el backend completa el esquema solo**
(`backend/src/config/esquema.js` lee `database/schema.sql`): crea las tablas faltantes, el historial de
respaldos y los datos de cuenta iniciales de forma idempotente, sin tocar lo que ya existe.

## Levantar en local
Doble clic en `iniciar.bat`, o a mano en dos ventanas:
```cmd
cd /d "D:\PROYECTO RH\Adminrhn-main\backend"  &&  npm run dev      & rem http://localhost:3000
cd /d "D:\PROYECTO RH\Adminrhn-main\frontend" &&  npm run dev      & rem http://localhost:5173