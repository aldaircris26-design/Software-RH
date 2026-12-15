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
## Inventario con responsables

Módulo para controlar mercancía y saber en qué turno se pierde:

- **Existencias y movimientos** por almacén. Cada entrada, venta, salida, merma, ajuste o traspaso guarda quién fue el responsable y quién lo capturó. Los movimientos **no se pueden editar ni borrar** (lo impide la base de datos); un error se corrige con un ajuste.
- **Lector de código de barras**: en "Registrar movimiento" se escanea el código y se elige el producto solo.
- **Conteo ciego por turno**: al cerrar un turno se cuentan los productos de alto riesgo sin ver cuánto debería haber. Al cerrar, el sistema registra faltantes y sobrantes.
- **Faltantes y responsables** (dirección y RH): cruza cada conteo con las checadas de asistencia para mostrar quién estaba en turno cuando faltó mercancía. Es un indicador, no una prueba.
- **Rol Almacén**: solo ve inventario y conteos; no ve sueldos, nómina ni expedientes.

## Demo "Grupo Valle Verde"

Para presentar el sistema con datos realistas (2 tiendas y una bodega, 15 empleados, 4 semanas de checadas, ventas, conteos y una nómina lista para auditar):

1. Crea una base de datos vacía, por ejemplo `adminrhn_demo`.
2. En `backend/.env` pon `DB_NAME=adminrhn_demo`, `DATOS_DEMO=true` y una contraseña en `DEMO_PASSWORD`.
3. Arranca el backend: la primera vez carga la demo.

Cuentas (todas con la contraseña de `DEMO_PASSWORD`): `dueno@valleverde.mx` (dirección), `rh@valleverde.mx`, `almacen@valleverde.mx`, `contador@valleverde.mx` y `ana.torres@valleverde.mx` (empleada). Nunca actives `DATOS_DEMO` en la base de datos de un cliente real.
