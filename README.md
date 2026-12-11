# AdminRHN · Plataforma de RRHH y nómina multiempresa

Sistema para un despacho contable que administra a varias empresas cliente:
empleados, asistencias (registro electrónico 2027), permisos, nómina y auditoría con IA.

**Stack:** React + Vite · Node.js + Express · PostgreSQL · Claude API (opcional)

## Bases de datos
- **PostgreSQL**: empresas, empleados, contratos, asistencias, permisos, nómina, usuarios, sesiones y respaldos.
- **MongoDB**: alertas de auditoría (`bitacora_auditoria`), expedientes digitales y evaluaciones de desempeño.

Para una base nueva basta con cargar `database/schema.sql`. **Al arrancar, el backend completa el esquema solo**
(`backend/src/config/esquema.sql`): agrega las tablas y columnas de las migraciones 001 y 003, el historial de
respaldos y los datos de cuenta, sin tocar lo que ya existe. Las migraciones de `database/migraciones` quedan
como referencia; la 002 solo carga datos de demostración.

## Levantar en local
Doble clic en `iniciar.bat`, o a mano en dos ventanas:
```cmd
cd /d "D:\proyecto lua\backend"  &&  npm run dev      & rem http://localhost:3000
cd /d "D:\proyecto lua\frontend" &&  npm run dev      & rem http://localhost:5173
```
La primera vez: `npm install` en cada carpeta y copiar `backend\.env.example` a `backend\.env`.

## Módulos
- **Panel:** resumen por empresa cliente (alertas, permisos, incidencias, contratos vencidos).
- **Empleados:** consulta, ficha y alta (empleado + contrato en una transacción).
- **Alta desde documento (IA):** sube CURP, constancia fiscal o NSS y se prellena el formulario.
  Sin IA lee PDF con texto por reglas; con IA también lee imágenes y PDF escaneados.
- **Asistencias:** registro con sugerencia de retardo, límite de 12 h diarias y resumen por empleado.
- **Permisos:** solicitud y bandeja con pre-evaluación (saldo de vacaciones LFT 2023 y empalmes en el departamento).
  Al aprobar vacaciones o incapacidad se reflejan en asistencias.
- **Nómina:** periodos, recibos con neto, captura de conceptos, sueldo base automático con faltas descontadas.
- **Auditoría con IA:** reglas SQL revisan todos los recibos; la IA solo explica los hallazgos y nunca recibe
  nombres, CURP, RFC ni NSS. Una nómina no se puede marcar como PAGADA con alertas ALTA sin revisar.
- **Catálogos:** empresas, sucursales, departamentos, puestos y conceptos.

## Control de sesiones (reto 2)
- Cada inicio de sesión se guarda en la tabla `sesiones` (IP, navegador, inicio, última actividad, motivo de cierre).
- **Una sola sesión activa por usuario**, garantizada por un índice único parcial en PostgreSQL
  (`uk_una_sesion_activa`), aunque lleguen varios inicios al mismo tiempo.
- **Tiempo:** se cierra tras `SESION_INACTIVIDAD_MIN` minutos sin actividad (30 por defecto) o al cumplir
  `SESION_MAX_HORAS` (8). La interfaz avisa 2 minutos antes y permite “Seguir conectado”.
- **Cerrar sesión** la invalida en el servidor (el token deja de servir aunque alguien lo haya copiado).
- `SESION_UNICA=reemplazar` (por defecto): el nuevo inicio cierra el anterior y esa ventana muestra por qué.
  `SESION_UNICA=bloquear`: no deja entrar mientras haya otra sesión activa.
- **Usuarios y sesiones** (solo SUPER_ADMIN): quién está conectado y desde dónde, cerrar la sesión de alguien,
  desactivar o reactivar cuentas, e historial con el motivo de cada cierre.

## Cuentas
Las contraseñas **no** están en el repositorio ni en la pantalla de inicio: solo se guardan cifradas (bcrypt).
El administrador del despacho las entrega en privado y puede crear usuarios, cambiar su rol y empresas,
restablecer contraseñas (genera una temporal que se debe cambiar al entrar) y desactivar cuentas desde
**Usuarios y sesiones**. Cada quien cambia la suya en **Mi perfil**. Tras 5 intentos fallidos, el inicio
de sesión se bloquea 5 minutos.

## Respaldos
En **Respaldos** (solo el dueño del despacho) un botón descarga un ZIP con:
- `postgresql.sql`: datos de todas las tablas en una transacción, ordenados por llaves foráneas.
- `mongodb/*.json`: cada colección en EJSON (conserva ObjectId y fechas).
- `LEEME.txt` con los comandos para restaurar y `manifiesto.json` con los conteos.

No depende de `pg_dump`, así que funciona en cualquier servidor. Cada respaldo queda en el historial
(quién, cuándo, tamaño y si falló). El archivo no se guarda en el servidor.

## Activar la IA (gratis con Gemini)
1. Crea una llave en Google AI Studio (https://aistudio.google.com/apikey).
2. En el `.env` del servidor: `GEMINI_API_KEY=tu_llave` (modelo por defecto `gemini-3.5-flash-lite`).
3. Reinicia el backend. En el **Panel**, el dueño del despacho puede usar **Probar conexión**.

También funciona con Claude (`ANTHROPIC_API_KEY`). Sin ninguna llave, todo funciona solo con reglas,
y si se acaba la cuota gratuita la auditoría sigue con reglas en lugar de fallar.

**Privacidad:** en el plan gratuito, Google puede usar lo que se envía para mejorar sus productos. La auditoría
manda solo ids y montos (nunca nombres, CURP, RFC ni NSS), pero la lectura de documentos sí envía el archivo:
con el plan gratuito úsala solo con documentos de prueba.

## API
| Método | Ruta | Rol |
|---|---|---|
| POST | /api/auth/login · GET /api/auth/me | Público / sesión |
| GET | /api/panel | Staff |
| GET/POST | /api/empresas, /sucursales, /departamentos, /puestos, /conceptos | Staff (alta de empresa: SUPER_ADMIN) |
| GET/POST | /api/empleados · GET /api/empleados/:id | Staff · el empleado solo su ficha |
| POST | /api/ia/extraer-documento | Staff |
| GET/POST | /api/asistencias · GET /api/asistencias/resumen | Staff |
| GET/POST | /api/permisos · PATCH /api/permisos/:id · GET /api/permisos/saldo/:id | Todos (empleado: solo los suyos) |
| GET/POST | /api/nominas · GET /api/nominas/:id | Staff · crear: SUPER_ADMIN, CONTADOR |
| POST/DELETE | /api/nominas/:id/detalles · POST /generar-sueldos · POST /auditar · PATCH /estatus | SUPER_ADMIN, CONTADOR |
| GET | /api/alertas · PATCH /api/alertas/:id | Staff · revisar: SUPER_ADMIN, CONTADOR |
| POST | /api/auth/logout | Sesión |
| GET/PATCH | /api/admin/usuarios · /api/admin/usuarios/:id | SUPER_ADMIN |
| GET/DELETE | /api/admin/sesiones · /api/admin/sesiones/:id | SUPER_ADMIN |
| POST/PATCH | /api/admin/usuarios · /api/admin/usuarios/:id · POST /:id/restablecer | SUPER_ADMIN |
| GET/POST | /api/admin/respaldos | SUPER_ADMIN |
| GET/POST | /api/admin/ia · /api/admin/ia/probar | SUPER_ADMIN |
| POST | /api/auth/cambiar-password | Sesión |
