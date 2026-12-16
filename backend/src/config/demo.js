import bcrypt from 'bcryptjs';

/*
 * Datos de demostración: "Grupo Valle Verde", un negocio que vende abarrotes, limpieza,
 * higiene y algo de electrónica en dos tiendas y una bodega, con 3 razones sociales.
 *
 * Solo se cargan si el .env tiene DATOS_DEMO=true, una sola vez por base de datos.
 * Las fechas se calculan a partir de HOY, así que la demo siempre se ve reciente.
 *
 * La historia que cuentan los datos (para la presentación):
 *  - En Tienda Centro aparecen faltantes de productos pequeños y caros (pilas, cargadores,
 *    rastrillos...). Los cajeros rotan de turno cada semana, y los faltantes aparecen
 *    casi siempre en el turno en que está una misma persona. El sistema no acusa: muestra el patrón.
 *  - La nómina en curso trae 3 detalles para la auditoría: un bono de puntualidad pagado
 *    con retardos, un contrato vencido y un sueldo capturado con un error.
 */

const PASSWORD_DEMO = () => process.env.DEMO_PASSWORD || 'ValleVerde2026!';

// Generador pseudoaleatorio con semilla: la demo sale igual cada vez
function azar(semilla) {
  let a = semilla;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sumarDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const hora = (h, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

// CURP, RFC y NSS ficticios pero con formato válido
function identidad(nombre, ap1, ap2, nacimiento, sexo, i) {
  const n = sinAcentos(nombre.split(' ')[0]); const a = sinAcentos(ap1); const b = sinAcentos(ap2);
  const vocal = (s) => s.slice(1).match(/[AEIOU]/)?.[0] ?? 'X';
  const consonante = (s) => s.slice(1).match(/[B-DF-HJ-NP-TV-Z]/)?.[0] ?? 'X';
  const fecha = nacimiento.replace(/-/g, '').slice(2);
  const base = `${a[0]}${vocal(a)}${b[0]}${n[0]}${fecha}`;
  const siglo = Number(nacimiento.slice(0, 4)) >= 2000 ? 'A' : '0';
  const curp = `${base}${sexo}MN${consonante(a)}${consonante(b)}${consonante(n)}${siglo}${i % 10}`;
  const rfc = `${base}${'ABCDEFGHJK'[i % 10]}${(i * 7) % 10}${'LMNPQRSTUV'[i % 10]}`;
  const nss = `${10 + i}${fecha}${String(100 + i).slice(-3)}`;
  return { curp, rfc, nss };
}

async function insertarVarios(client, tabla, columnas, filas, retorno = '') {
  const salida = [];
  for (let i = 0; i < filas.length; i += 400) {
    const lote = filas.slice(i, i + 400);
    const valores = [];
    const marcas = lote.map((fila, j) => `(${fila.map((_, k) => `$${j * fila.length + k + 1}`).join(', ')})`);
    lote.forEach((f) => valores.push(...f));
    const { rows } = await client.query(
      `INSERT INTO ${tabla} (${columnas.join(', ')}) VALUES ${marcas.join(', ')} ${retorno}`, valores);
    salida.push(...rows);
  }
  return salida;
}

const EMPRESAS = [
  { clave: 'tienda', rfc: 'CVV150301AB1', razon: 'Comercial Valle Verde S.A. de C.V.', nombre: 'Comercial Valle Verde' },
  { clave: 'bodega', rfc: 'DVV180715QX2', razon: 'Distribuidora Valle Verde S.A. de C.V.', nombre: 'Distribuidora Valle Verde' },
  { clave: 'oficina', rfc: 'SAV190110KL3', razon: 'Servicios Administrativos Valle Verde S.C.', nombre: 'Servicios Admvos. Valle Verde' },
];

const SUCURSALES = [
  { clave: 'centro', empresa: 'tienda', nombre: 'Tienda Centro', direccion: 'Av. Madero Poniente 410, Centro, Morelia, Mich.' },
  { clave: 'americas', empresa: 'tienda', nombre: 'Tienda Las Américas', direccion: 'Av. Camelinas 2100, Las Américas, Morelia, Mich.' },
  { clave: 'bodega', empresa: 'bodega', nombre: 'Bodega Industrial', direccion: 'Calle 2 No. 115, Ciudad Industrial, Morelia, Mich.' },
  { clave: 'oficina', empresa: 'oficina', nombre: 'Oficina Corporativa', direccion: 'Av. Acueducto 880, Chapultepec Nte., Morelia, Mich.' },
];

const PUESTOS = [
  { clave: 'encargado', empresa: 'tienda', depto: 'Ventas', titulo: 'Encargado de tienda', sueldo: 14000 },
  { clave: 'cajero', empresa: 'tienda', depto: 'Ventas', titulo: 'Cajero(a)', sueldo: 9500 },
  { clave: 'jefe', empresa: 'bodega', depto: 'Almacén y reparto', titulo: 'Jefe de almacén', sueldo: 15500 },
  { clave: 'almacenista', empresa: 'bodega', depto: 'Almacén y reparto', titulo: 'Almacenista', sueldo: 10500 },
  { clave: 'chofer', empresa: 'bodega', depto: 'Almacén y reparto', titulo: 'Chofer repartidor', sueldo: 11200 },
  { clave: 'rh', empresa: 'oficina', depto: 'Administración', titulo: 'Gerente de Recursos Humanos', sueldo: 22000 },
  { clave: 'auxiliar', empresa: 'oficina', depto: 'Administración', titulo: 'Auxiliar contable', sueldo: 12500 },
];

// turno: MAT | VESP | ROTA (los cajeros de Centro rotan cada semana) | OFI
const EMPLEADOS = [
  ['luis', 'Luis Alberto', 'Hernández', 'Mora', 'H', '1988-03-14', 'centro', 'encargado', 'MAT', 1500],
  ['miguel', 'Miguel Ángel', 'Ramos', 'Vidal', 'H', '1995-06-30', 'centro', 'encargado', 'VESP', 900],
  ['ana', 'Ana Karen', 'Torres', 'Ruiz', 'M', '1999-07-22', 'centro', 'cajero', 'ROTA', 700],
  ['brenda', 'Brenda Paola', 'Ruiz', 'Ortega', 'M', '2001-02-05', 'centro', 'cajero', 'ROTA', 420],
  ['carlos', 'Carlos Eduardo', 'Medina', 'Solís', 'H', '1997-09-11', 'centro', 'cajero', 'ROTA', 300],
  ['diana', 'Diana Laura', 'Flores', 'Cázares', 'M', '2000-04-18', 'centro', 'cajero', 'ROTA', 560],
  ['jorge', 'Jorge Iván', 'Pérez', 'Lara', 'H', '1990-01-27', 'americas', 'encargado', 'MAT', 1200],
  ['erika', 'Erika Yazmín', 'Salas', 'Pineda', 'M', '1998-09-03', 'americas', 'cajero', 'MAT', 640],
  ['fernando', 'Fernando José', 'Díaz', 'Espinoza', 'H', '2002-05-12', 'americas', 'cajero', 'VESP', 95],
  ['raul', 'Raúl', 'Ortega', 'Galván', 'H', '1985-08-19', 'bodega', 'jefe', 'MAT', 2100],
  ['gabriel', 'Gabriel', 'Núñez', 'Tapia', 'H', '1996-01-01', 'bodega', 'almacenista', 'MAT', 800],
  ['hugo', 'Hugo', 'Castillo', 'Reyes', 'H', '1999-03-17', 'bodega', 'almacenista', 'MAT', 510],
  ['julio', 'Julio César', 'Méndez', 'Ávalos', 'H', '1992-06-25', 'bodega', 'chofer', 'MAT', 1000],
  ['karla', 'Karla', 'Vega', 'Montiel', 'M', '1987-02-05', 'oficina', 'rh', 'OFI', 1800],
  ['laura', 'Laura', 'Campos', 'Bautista', 'M', '1994-09-11', 'oficina', 'auxiliar', 'OFI', 1100],
];

// Rotación semanal de cajeros en Tienda Centro (semana 0..3): M = matutino, V = vespertino
const ROTACION = { ana: 'MVMV', brenda: 'VMMV', carlos: 'VMVM', diana: 'MVVM' };

// sku, código de barras, nombre, categoría, costo, precio, mínimo en tienda, alto riesgo, venta diaria por tienda
const PRODUCTOS = [
  ['ABA-001', '7501001000011', 'Aceite vegetal 1 L', 'Abarrotes', 32.5, 42, 24, false, 6],
  ['ABA-002', '7501001000028', 'Arroz súper extra 1 kg', 'Abarrotes', 21, 28, 30, false, 8],
  ['ABA-003', '7501001000035', 'Frijol negro 1 kg', 'Abarrotes', 26, 35, 30, false, 7],
  ['ABA-004', '7501001000042', 'Azúcar estándar 1 kg', 'Abarrotes', 24, 31, 30, false, 8],
  ['ABA-005', '7501001000059', 'Atún en agua 140 g', 'Abarrotes', 14.5, 21, 40, false, 10],
  ['ABA-006', '7501001000066', 'Café soluble 200 g', 'Abarrotes', 78, 109, 12, true, 3],
  ['ABA-007', '7501001000073', 'Leche en polvo 1 kg', 'Abarrotes', 145, 189, 8, true, 2],
  ['ABA-008', '7501001000080', 'Huevo blanco 18 pzas', 'Abarrotes', 52, 68, 12, false, 4],
  ['LIM-001', '7502002000010', 'Detergente en polvo 1 kg', 'Limpieza', 34, 45, 20, false, 5],
  ['LIM-002', '7502002000027', 'Cloro 950 ml', 'Limpieza', 12, 18, 24, false, 6],
  ['LIM-003', '7502002000034', 'Jabón de tocador 3 pzas', 'Limpieza', 28, 39, 15, false, 4],
  ['HIG-001', '7503003000019', 'Papel higiénico 4 rollos', 'Higiene', 31, 42, 24, false, 7],
  ['HIG-002', '7503003000026', 'Shampoo 750 ml', 'Higiene', 58, 79, 10, true, 3],
  ['HIG-003', '7503003000033', 'Desodorante en barra', 'Higiene', 42, 62, 12, true, 3],
  ['HIG-004', '7503003000040', 'Rastrillos desechables 4 pzas', 'Higiene', 48, 72, 10, true, 2],
  ['FER-001', '7504004000018', 'Pilas AA 4 pzas', 'Ferretería', 52, 79, 12, true, 2],
  ['FER-002', '7504004000025', 'Foco LED 9 W', 'Ferretería', 22, 35, 15, false, 2],
  ['FER-003', '7504004000032', 'Cinta canela 48 mm', 'Ferretería', 19, 29, 10, false, 1],
  ['ELE-001', '7505005000017', 'Audífonos alámbricos', 'Electrónica', 65, 129, 6, true, 1],
  ['ELE-002', '7505005000024', 'Cargador USB tipo C', 'Electrónica', 85, 159, 6, true, 1],
  ['BEB-001', '7506006000016', 'Refresco de cola 2 L', 'Bebidas', 24, 33, 36, false, 12],
  ['BEB-002', '7506006000023', 'Agua natural 1.5 L', 'Bebidas', 9.5, 15, 48, false, 14],
  ['DUL-001', '7507007000015', 'Chocolate de barra 40 g', 'Dulcería', 11, 18, 30, true, 8],
  ['DUL-002', '7507007000022', 'Galletas surtidas 360 g', 'Dulcería', 33, 46, 15, false, 3],
];

export async function cargarDemo(client) {
  const r = azar(20261214);
  const entero = (min, max) => min + Math.floor(r() * (max - min + 1));
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const ayer = sumarDias(hoy, -1);
  // Arranca el lunes de hace 4 semanas
  const lunes = sumarDias(hoy, -((hoy.getDay() + 6) % 7) - 28);

  // ---------- Empresas y estructura ----------
  const empresas = {};
  for (const e of EMPRESAS) {
    const { rows: [x] } = await client.query(`INSERT INTO empresas (rfc, razon_social, nombre_comercial) VALUES ($1, $2, $3)
      RETURNING id_empresa`, [e.rfc, e.razon, e.nombre]);
    empresas[e.clave] = x.id_empresa;
  }
  const sucursales = {};
  for (const s of SUCURSALES) {
    const { rows: [x] } = await client.query(`INSERT INTO sucursales (id_empresa, nombre, direccion) VALUES ($1, $2, $3)
      RETURNING id_sucursal`, [empresas[s.empresa], s.nombre, s.direccion]);
    sucursales[s.clave] = x.id_sucursal;
  }
  const deptos = {}; const puestos = {};
  for (const p of PUESTOS) {
    const k = `${p.empresa}-${p.depto}`;
    if (!deptos[k]) {
      const { rows: [x] } = await client.query('INSERT INTO departamentos (id_empresa, nombre) VALUES ($1, $2) RETURNING id_departamento',
        [empresas[p.empresa], p.depto]);
      deptos[k] = x.id_departamento;
    }
    const { rows: [x] } = await client.query(`INSERT INTO puestos (id_departamento, titulo_puesto, salario_base_mensual)
      VALUES ($1, $2, $3) RETURNING id_puesto`, [deptos[k], p.titulo, p.sueldo]);
    puestos[p.clave] = { id: x.id_puesto, sueldo: p.sueldo };
  }

  // Inicio de la quincena en curso (el contrato temporal vence justo antes)
  const inicioQuincena = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() <= 15 ? 1 : 16);

  // ---------- Empleados y contratos ----------
  const emp = {};
  let n = 0;
  for (const [clave, nombres, ap1, ap2, sexo, nac, suc, puesto, turno, antiguedad] of EMPLEADOS) {
    n += 1;
    const id = identidad(nombres, ap1, ap2, nac, sexo, n);
    const empresaClave = SUCURSALES.find((s) => s.clave === suc).empresa;
    const ingreso = ymd(sumarDias(hoy, -antiguedad));
    const correo = `${sinAcentos(nombres.split(' ')[0]).toLowerCase()}.${sinAcentos(ap1).toLowerCase()}@valleverde.mx`;
    const { rows: [x] } = await client.query(`
      INSERT INTO empleados (id_empresa, id_puesto, id_sucursal, numero_empleado, nombres, primer_apellido, segundo_apellido,
                             curp, rfc, nss, correo_institucional, fecha_ingreso)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id_empleado`,
    [empresas[empresaClave], puestos[puesto].id, sucursales[suc], `VV-${String(n).padStart(3, '0')}`,
      nombres, ap1, ap2, id.curp, id.rfc, id.nss, correo, ingreso]);
    const sd = Math.round((puestos[puesto].sueldo / 30) * 100) / 100;
    // Fernando: contrato temporal que ya venció y se sigue pagando (lo detecta la auditoría)
    const temporal = clave === 'fernando';
    await client.query(`INSERT INTO contratos (id_empleado, tipo_contrato, fecha_inicio, fecha_fin, salario_diario, salario_diario_integrado)
      VALUES ($1, $2, $3, $4, $5, $6)`,
    [x.id_empleado, temporal ? 'DETERMINADO' : 'INDETERMINADO', ingreso, temporal ? ymd(sumarDias(inicioQuincena, -4)) : null,
      sd, Math.round(sd * 1.0493 * 100) / 100]);
    emp[clave] = { id: x.id_empleado, empresa: empresaClave, sucursal: suc, turno, sd, sdi: Math.round(sd * 1.0493 * 100) / 100 };
  }

  // ---------- Asistencias (checador de huella) ----------
  const turnoDe = (clave, fecha) => {
    const t = emp[clave].turno;
    if (t !== 'ROTA') return t;
    const semana = Math.floor((fecha - lunes) / (7 * 864e5)) % 4;
    return ROTACION[clave][semana] === 'M' ? 'MAT' : 'VESP';
  };
  const HORARIO = { MAT: [8, 16], VESP: [14, 22], OFI: [9, 18] };
  const presentes = {}; // fecha -> clave -> turno (solo quien vino)
  const asistencias = [];
  const retardos = {}; // clave -> [fechas]
  const faltas = {}; // clave -> [fechas]
  for (let d = new Date(lunes); d <= ayer; d = sumarDias(d, 1)) {
    const dow = d.getDay(); // 0 domingo
    if (dow === 0) continue;
    const f = ymd(d);
    presentes[f] = {};
    for (const clave of Object.keys(emp)) {
      const t = turnoDe(clave, d);
      if (t === 'OFI' && dow === 6) continue; // la oficina no abre sábado
      const [hEnt, hSal] = HORARIO[t];
      const falta = r() < 0.02;
      // Carlos llega tarde dos veces en la quincena más reciente (para la auditoría)
      const forzarRetardo = clave === 'carlos' && (sumarDias(hoy, -3) <= d || ymd(d) === ymd(sumarDias(hoy, -6)));
      const retardo = !falta && (forzarRetardo || r() < 0.04);
      if (falta) {
        asistencias.push([emp[clave].id, f, null, null, 'FALTA', 'RELOJ']);
        (faltas[clave] ??= []).push(f);
        continue;
      }
      const minEnt = retardo ? entero(12, 26) : -entero(0, 9);
      const ent = hora(hEnt + Math.floor(minEnt / 60), ((minEnt % 60) + 60) % 60);
      const sal = hora(hSal, entero(0, 12));
      asistencias.push([emp[clave].id, f, ent, sal, retardo ? 'RETARDO' : 'ASISTENCIA', 'RELOJ']);
      if (retardo) (retardos[clave] ??= []).push(f);
      presentes[f][clave] = t;
    }
  }
  await insertarVarios(client, 'asistencias', ['id_empleado', 'fecha', 'hora_entrada', 'hora_salida', 'estatus', 'origen'], asistencias);

  // ---------- Permisos ----------
  await client.query(`INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
    VALUES ($1, 'VACACIONES', $2, $3, 'PENDIENTE'), ($4, 'PERMISO_GOCE', $5, $5, 'APROBADO')`,
  [emp.ana.id, ymd(sumarDias(hoy, 7)), ymd(sumarDias(hoy, 11)), emp.gabriel.id, ymd(sumarDias(hoy, -10))]);

  // ---------- Nóminas: quincena pasada (pagada) y la actual (calculada, lista para auditar) ----------
  const quincena = (fecha) => {
    const y = fecha.getFullYear(); const m = fecha.getMonth();
    if (fecha.getDate() <= 15) return [new Date(y, m, 1), new Date(y, m, 15)];
    return [new Date(y, m, 16), new Date(y, m + 1, 0)];
  };
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const nombreQ = ([ini]) => `${ini.getDate() === 1 ? 'Primera' : 'Segunda'} Quincena ${MESES[ini.getMonth()]} ${ini.getFullYear()}`;
  const actual = quincena(hoy);
  const anterior = quincena(sumarDias(actual[0], -1));
  const { rows: conceptos } = await client.query('SELECT id_concepto, codigo FROM conceptos_nomina');
  const concepto = Object.fromEntries(conceptos.map((c) => [c.codigo, c.id_concepto]));

  for (const [periodo, estatus] of [[anterior, 'PAGADA'], [actual, 'CALCULADA']]) {
    const [ini, fin] = periodo;
    for (const eClave of Object.keys(empresas)) {
      const { rows: [nom] } = await client.query(`
        INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
        VALUES ($1, $2, 'QUINCENAL', $3, $4, $4, $5) RETURNING id_nomina`,
      [empresas[eClave], nombreQ(periodo), ymd(ini), ymd(fin), estatus]);
      const detalles = [];
      for (const [clave, e] of Object.entries(emp)) {
        if (e.empresa !== eClave) continue;
        const enPeriodo = (lista) => (lista ?? []).filter((f) => f >= ymd(ini) && f <= ymd(fin)).length;
        const diasFalta = enPeriodo(faltas[clave]);
        let sueldo = Math.round(e.sd * (15 - diasFalta) * 100) / 100; // las faltas se descuentan
        // Error de captura en la quincena actual: el sueldo de Hugo quedó triplicado
        if (estatus === 'CALCULADA' && clave === 'hugo') sueldo = Math.round(sueldo * 3 * 100) / 100;
        const puntual = !enPeriodo(retardos[clave]) && !diasFalta;
        const bono = puntual || (estatus === 'CALCULADA' && clave === 'carlos') ? 300 : 0;
        const isr = Math.round(Math.max(0, (sueldo + bono) * 0.105 - 120) * 100) / 100;
        const imss = Math.round(e.sdi * 15 * 0.0275 * 100) / 100;
        detalles.push([nom.id_nomina, e.id, concepto.P001, sueldo]);
        if (bono) detalles.push([nom.id_nomina, e.id, concepto.P002, bono]);
        detalles.push([nom.id_nomina, e.id, concepto.D001, isr]);
        detalles.push([nom.id_nomina, e.id, concepto.D002, imss]);
      }
      if (detalles.length) await insertarVarios(client, 'nominas_detalles', ['id_nomina', 'id_empleado', 'id_concepto', 'monto'], detalles);
    }
  }

  // ---------- Usuarios de la demo ----------
  const hash = await bcrypt.hash(PASSWORD_DEMO(), 10);
  const todas = Object.values(empresas);
  const USUARIOS = [
    ['dueno@valleverde.mx', 'SUPER_ADMIN', 'Dirección general (demo)', null, []],
    ['rh@valleverde.mx', 'ADMIN_EMPRESA', null, 'karla', todas],
    ['almacen@valleverde.mx', 'ALMACEN', null, 'raul', [empresas.tienda, empresas.bodega]],
    ['contador@valleverde.mx', 'CONTADOR', 'Despacho contable externo', null, todas],
    ['ana.torres@valleverde.mx', 'EMPLEADO', null, 'ana', [empresas.tienda]],
  ];
  for (const [correo, rol, nombre, empleado, lista] of USUARIOS) {
    const e = empleado ? emp[empleado] : null;
    const { rows: [u] } = await client.query(`
      INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol, nombre, debe_cambiar_password)
      VALUES ($1, $2, $3, $4, $5, $6, FALSE) ON CONFLICT (correo) DO NOTHING RETURNING id_usuario`,
    [rol === 'SUPER_ADMIN' ? null : (e ? empresas[e.empresa] : lista[0]), e?.id ?? null, correo, hash, rol, nombre]);
    if (u) for (const id of lista) {
      await client.query('INSERT INTO usuarios_empresas (id_usuario, id_empresa) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.id_usuario, id]);
    }
  }
  const { rows: [usrAlmacen] } = await client.query("SELECT id_usuario FROM usuarios WHERE correo = 'almacen@valleverde.mx'");

  // ---------- Inventario ----------
  const ALMACENES = [
    { clave: 'centro', empresa: 'tienda', nombre: 'Tienda Centro', escala: 1 },
    { clave: 'americas', empresa: 'tienda', nombre: 'Tienda Las Américas', escala: 0.8 },
    { clave: 'bodega', empresa: 'bodega', nombre: 'Bodega Industrial', escala: 4 },
  ];
  const alm = {};
  for (const a of ALMACENES) {
    const { rows: [x] } = await client.query(`INSERT INTO almacenes (id_empresa, id_sucursal, nombre) VALUES ($1, $2, $3)
      RETURNING id_almacen`, [empresas[a.empresa], sucursales[a.clave], a.nombre]);
    alm[a.clave] = { ...a, id: x.id_almacen, sistema: {}, robado: {} };
  }
  const prod = { tienda: {}, bodega: {} };
  for (const eClave of ['tienda', 'bodega']) {
    const filas = PRODUCTOS.map(([sku, cb, nombre, cat, costo, precio, minimo, riesgo]) =>
      [empresas[eClave], sku, cb, nombre, cat, 'PZA', costo, eClave === 'bodega' ? Math.round(precio * 0.88 * 100) / 100 : precio,
        eClave === 'bodega' ? minimo * 4 : minimo, riesgo]);
    const creados = await insertarVarios(client, 'productos',
      ['id_empresa', 'sku', 'codigo_barras', 'nombre', 'categoria', 'unidad', 'costo', 'precio_venta', 'stock_minimo', 'alto_riesgo'],
      filas, 'RETURNING id_producto, sku');
    for (const c of creados) prod[eClave][c.sku] = c.id_producto;
  }
  const info = Object.fromEntries(PRODUCTOS.map(([sku, , , , costo, , minimo, riesgo, venta]) => [sku, { costo, minimo, riesgo, venta }]));
  const riesgosos = PRODUCTOS.filter((p) => p[7]).map((p) => p[0]);

  const movs = [];
  const mov = (a, sku, tipo, signo, cantidad, cuando, extra = {}) => {
    if (!(cantidad > 0)) return;
    const antes = a.sistema[sku] ?? 0;
    a.sistema[sku] = antes + signo * cantidad;
    movs.push([empresas[a.empresa], a.id, prod[a.empresa][sku], tipo, signo, cantidad, info[sku].costo, a.sistema[sku],
      extra.responsable ?? null, extra.usuario ?? null, extra.conteo ?? null, extra.motivo ?? null, extra.referencia ?? null,
      extra.origen ?? 'MANUAL', cuando]);
  };
  const fisico = (a, sku) => (a.sistema[sku] ?? 0) - (a.robado[sku] ?? 0);
  const conteosFilas = [];

  // Un conteo ciego al cerrar turno: lo contado es lo que físicamente hay
  async function contar(a, fecha, turno, contador, cuando, productos) {
    const { rows: [c] } = await client.query(`
      INSERT INTO conteos_inventario (id_empresa, id_almacen, fecha, turno, id_empleado_contador, id_usuario, estado, creado_en, cerrado_en)
      VALUES ($1, $2, $3, $4, $5, $6, 'CERRADO', $7, $7) RETURNING id_conteo`,
    [empresas[a.empresa], a.id, fecha, turno, contador, usrAlmacen?.id_usuario ?? null, cuando]);
    for (const sku of productos) {
      const esperado = a.sistema[sku] ?? 0;
      let contado = fisico(a, sku);
      if (r() < 0.03) contado += r() < 0.5 ? 1 : -1; // error de conteo ocasional
      contado = Math.max(0, contado);
      conteosFilas.push([c.id_conteo, prod[a.empresa][sku], contado, esperado, info[sku].costo]);
      const dif = contado - esperado;
      if (dif !== 0) {
        mov(a, sku, dif < 0 ? 'FALTANTE' : 'SOBRANTE', dif < 0 ? -1 : 1, Math.abs(dif), cuando,
          { responsable: contador, usuario: usrAlmacen?.id_usuario, conteo: c.id_conteo, origen: 'CONTEO',
            motivo: `Conteo de turno ${turno.toLowerCase()} del ${fecha}` });
      }
      a.robado[sku] = 0;
    }
  }

  const surtir = (a, cuando, responsable, inicial) => {
    for (const [sku, p] of Object.entries(info)) {
      const minimo = p.minimo * (a.clave === 'bodega' ? 4 : 1);
      const objetivo = Math.round((minimo * 2 + p.venta * 7) * a.escala);
      const actual = a.sistema[sku] ?? 0;
      if (inicial || actual < minimo * 1.6) {
        mov(a, sku, 'ENTRADA', 1, objetivo - Math.max(actual, 0), cuando, {
          responsable, usuario: usrAlmacen?.id_usuario,
          referencia: a.clave === 'bodega' ? `Factura proveedor F-${entero(10000, 99999)}` : `Remisión Distribuidora Valle Verde R-${entero(1000, 9999)}`,
        });
      }
    }
  };

  const vender = (a, cuando, factor, responsable) => {
    for (const [sku, p] of Object.entries(info)) {
      const esperado = p.venta * a.escala * factor;
      const cantidad = Math.min(Math.max(0, Math.round(esperado * (0.6 + r() * 0.8))), fisico(a, sku));
      mov(a, sku, 'VENTA', -1, cantidad, cuando, {
        responsable, origen: 'IMPORTADO', referencia: a.clave === 'bodega' ? 'Pedidos de mayoreo del día' : 'Corte de caja del punto de venta' });
    }
  };

  const robar = (a, prob) => {
    if (r() >= prob) return;
    const veces = entero(1, 2);
    for (let i = 0; i < veces; i++) {
      const sku = riesgosos[entero(0, riesgosos.length - 1)];
      const cant = Math.min(entero(1, 2), fisico(a, sku));
      if (cant > 0) a.robado[sku] = (a.robado[sku] ?? 0) + cant;
    }
  };

  // Mermas y un ajuste manual en días recientes (aparecen en "movimientos que revisar")
  const dia = (n) => ymd(sumarDias(ayer, -n));
  const extras = {
    [dia(9)]: () => mov(alm.americas, 'ABA-007', 'MERMA', -1, 2, `${dia(9)} 10:15`, { responsable: emp.jorge.id, usuario: usrAlmacen?.id_usuario, motivo: 'Producto caducado, se retira del anaquel' }),
    [dia(6)]: () => mov(alm.centro, 'LIM-002', 'MERMA', -1, 3, `${dia(6)} 18:40`, { responsable: emp.miguel.id, usuario: usrAlmacen?.id_usuario, motivo: 'Envases rotos al acomodar' }),
    [dia(4)]: () => mov(alm.centro, 'ELE-001', 'MERMA', -1, 2, `${dia(4)} 21:30`, { responsable: emp.miguel.id, usuario: usrAlmacen?.id_usuario, motivo: 'Audífonos dañados, no funcionan' }),
    [dia(2)]: () => mov(alm.centro, 'FER-001', 'AJUSTE', -1, 3, `${dia(2)} 21:45`, { responsable: emp.miguel.id, usuario: usrAlmacen?.id_usuario, motivo: 'Corrección: no cuadraba con el sistema' }),
  };

  const primerDia = ymd(lunes);
  surtir(alm.bodega, `${primerDia} 07:20`, emp.raul.id, true);
  surtir(alm.centro, `${primerDia} 07:40`, emp.luis.id, true);
  surtir(alm.americas, `${primerDia} 07:45`, emp.jorge.id, true);

  for (let d = new Date(lunes); d <= ayer; d = sumarDias(d, 1)) {
    if (d.getDay() === 0) continue;
    const f = ymd(d);
    const hay = presentes[f] ?? {};
    const lunesDia = d.getDay() === 1 && f !== primerDia;
    if (lunesDia || d.getDay() === 4) {
      surtir(alm.centro, `${f} 07:40`, emp.luis.id, false);
      surtir(alm.americas, `${f} 07:45`, emp.jorge.id, false);
    }
    if (lunesDia) surtir(alm.bodega, `${f} 07:20`, emp.raul.id, false);

    extras[f]?.();

    // Tienda Centro: dos turnos, conteo al cerrar cada uno
    for (const [turno, cierre, encargado, ventaHora] of [['MAT', '14:05', 'luis', '13:55'], ['VESP', '22:05', 'miguel', '21:55']]) {
      const enTurno = Object.entries(hay).filter(([k, t]) => t === turno && emp[k].sucursal === 'centro').map(([k]) => k);
      robar(alm.centro, enTurno.includes('carlos') ? 0.62 : 0.06);
      vender(alm.centro, `${f} ${ventaHora}`, 0.5, emp[encargado].id);
      const contador = hay[encargado] ? emp[encargado].id : emp[enTurno[0] ?? 'luis'].id;
      await contar(alm.centro, f, turno === 'MAT' ? 'MATUTINO' : 'VESPERTINO', contador, `${f} ${cierre}`, riesgosos);
    }

    // Las Américas: un conteo al cierre
    robar(alm.americas, 0.07);
    vender(alm.americas, `${f} 21:50`, 1, emp.jorge.id);
    await contar(alm.americas, f, 'VESPERTINO', hay.fernando ? emp.fernando.id : emp.erika.id, `${f} 22:00`, riesgosos);

    // Bodega: salidas de mayoreo diarias y conteo los sábados
    vender(alm.bodega, `${f} 15:30`, 1, emp.raul.id);
    if (d.getDay() === 6) {
      robar(alm.bodega, 0.12);
      await contar(alm.bodega, f, 'MATUTINO', emp.gabriel.id, `${f} 14:30`, riesgosos);
    }
  }

  await insertarVarios(client, 'movimientos_inventario',
    ['id_empresa', 'id_almacen', 'id_producto', 'tipo', 'signo', 'cantidad', 'costo_unitario', 'existencia_resultante',
      'id_empleado_responsable', 'id_usuario', 'id_conteo', 'motivo', 'referencia', 'origen', 'fecha_hora'], movs);
  await insertarVarios(client, 'conteos_detalle', ['id_conteo', 'id_producto', 'contado', 'esperado', 'costo_unitario'], conteosFilas);

  const existencias = [];
  for (const a of Object.values(alm)) {
    for (const [sku, cantidad] of Object.entries(a.sistema)) existencias.push([a.id, prod[a.empresa][sku], cantidad]);
  }
  await insertarVarios(client, 'existencias', ['id_almacen', 'id_producto', 'cantidad'], existencias);

  return { empleados: Object.keys(emp).length, movimientos: movs.length, conteos: new Set(conteosFilas.map((c) => c[0])).size };
}

// Extras de Recursos Humanos para la demo (se aplican también a una demo ya cargada)
export async function cargarDemoRH(client) {
  const { rows: emps } = await client.query(`
    SELECT e.id_empleado, e.id_empresa, e.id_sucursal, e.id_puesto, e.correo_institucional, e.curp, e.rfc
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    WHERE em.rfc IN ('CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3')`);
  if (!emps.length) return null;
  const por = (prefijo) => emps.find((e) => e.correo_institucional?.startsWith(prefijo));
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);

  // Una cajera nueva en periodo de prueba (12 días)
  const erika = por('erika.');
  let sofia = por('sofia.');
  if (!sofia && erika) {
    const id = identidad('Sofía', 'Morales', 'Pineda', '2003-11-02', 'M', 16);
    const ingreso = ymd(sumarDias(hoy, -12));
    const { rows: [x] } = await client.query(`
      INSERT INTO empleados (id_empresa, id_puesto, id_sucursal, numero_empleado, nombres, primer_apellido, segundo_apellido,
                             curp, rfc, nss, correo_institucional, fecha_ingreso)
      VALUES ($1, $2, $3, 'VV-016', 'Sofía', 'Morales', 'Pineda', $4, $5, $6, 'sofia.morales@valleverde.mx', $7)
      RETURNING id_empleado, id_empresa`, [erika.id_empresa, erika.id_puesto, erika.id_sucursal, id.curp, id.rfc, id.nss, ingreso]);
    await client.query(`INSERT INTO contratos (id_empleado, tipo_contrato, fecha_inicio, fecha_fin, salario_diario, salario_diario_integrado)
      VALUES ($1, 'DETERMINADO', $2, $3, 316.67, 332.28)`, [x.id_empleado, ingreso, ymd(sumarDias(hoy, 78))]);
    sofia = { ...x, correo_institucional: 'sofia.morales@valleverde.mx' };
  }

  // Contrato temporal de Erika que vence en 18 días
  if (erika) {
    await client.query(`UPDATE contratos SET tipo_contrato = 'DETERMINADO', fecha_fin = $2
      WHERE id_contrato = (SELECT id_contrato FROM contratos WHERE id_empleado = $1 ORDER BY fecha_inicio DESC LIMIT 1)`,
    [erika.id_empleado, ymd(sumarDias(hoy, 18))]);
  }

  // Cumpleaños próximo de Laura (la CURP guarda la fecha de nacimiento)
  const laura = por('laura.');
  if (laura) {
    const f = sumarDias(hoy, 4);
    const aammdd = `94${String(f.getMonth() + 1).padStart(2, '0')}${String(f.getDate()).padStart(2, '0')}`;
    await client.query('UPDATE empleados SET curp = $2, rfc = $3 WHERE id_empleado = $1',
      [laura.id_empleado, laura.curp.slice(0, 4) + aammdd + laura.curp.slice(10), laura.rfc.slice(0, 4) + aammdd + laura.rfc.slice(10)]);
  }

  // Documentos del expediente: casi todos completos, con algunos faltantes
  const TODOS = ['INE', 'CURP', 'ACTA_NACIMIENTO', 'COMPROBANTE_DOMICILIO', 'CONSTANCIA_FISCAL', 'CONTRATO_FIRMADO'];
  const FALTAN = { 'fernando.': ['CONTRATO_FIRMADO', 'COMPROBANTE_DOMICILIO'], 'erika.': ['CONSTANCIA_FISCAL'],
    'hugo.': ['INE'], 'sofia.': ['ACTA_NACIMIENTO', 'CONSTANCIA_FISCAL', 'CONTRATO_FIRMADO'] };
  for (const e of [...emps, ...(sofia && !emps.includes(sofia) ? [sofia] : [])]) {
    const faltan = Object.entries(FALTAN).find(([k]) => e.correo_institucional?.startsWith(k))?.[1] ?? [];
    for (const t of TODOS.filter((x) => !faltan.includes(x))) {
      await client.query(`INSERT INTO documentos_empleado (id_empleado, tipo, entregado_en) VALUES ($1, $2, $3)
        ON CONFLICT DO NOTHING`, [e.id_empleado, t, ymd(sumarDias(hoy, -entero(20, 400)))]);
    }
  }

  // Préstamo al chofer: $3,000 a $500 por quincena, con un abono ya aplicado
  const julio = por('julio.');
  if (julio) {
    const { rows: [p] } = await client.query(`
      INSERT INTO prestamos_empleado (id_empleado, monto, descuento_periodo, saldo, motivo, fecha_otorgado)
      VALUES ($1, 3000, 500, 2500, 'Adelanto para reparación de su motocicleta', $2) RETURNING id_prestamo`,
    [julio.id_empleado, ymd(sumarDias(hoy, -40))]);
    const { rows: [n] } = await client.query(`SELECT id_nomina FROM nominas_cabecera WHERE id_empresa = $1 AND estatus = 'PAGADA'
      ORDER BY fecha_fin DESC LIMIT 1`, [julio.id_empresa]);
    if (n) await client.query('INSERT INTO prestamos_abonos (id_prestamo, id_nomina, monto, fecha) VALUES ($1, $2, 500, $3)',
      [p.id_prestamo, n.id_nomina, ymd(sumarDias(hoy, -14))]);
  }

  // Horas extra del jefe de almacén en los últimos 10 días
  const raul = por('raul.');
  if (raul) {
    await client.query(`UPDATE asistencias SET hora_salida = CASE WHEN EXTRACT(DOW FROM fecha) IN (2, 4) THEN TIME '19:40' ELSE TIME '18:40' END
      WHERE id_empleado = $1 AND fecha > CURRENT_DATE - 10 AND estatus IN ('ASISTENCIA', 'RETARDO')`, [raul.id_empleado]);
  }

  // Vacaciones aprobadas dentro de la quincena actual (genera prima vacacional)
  const gabriel = por('gabriel.');
  if (gabriel) {
    let ini = sumarDias(hoy, -6); while (ini.getDay() === 0 || ini.getDay() === 6) ini = sumarDias(ini, 1);
    const fin = sumarDias(ini, 1);
    await client.query(`INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
      VALUES ($1, 'VACACIONES', $2, $3, 'APROBADO')`, [gabriel.id_empleado, ymd(ini), ymd(fin)]);
    await client.query(`UPDATE asistencias SET estatus = 'VACACIONES', hora_entrada = NULL, hora_salida = NULL
      WHERE id_empleado = $1 AND fecha BETWEEN $2 AND $3`, [gabriel.id_empleado, ymd(ini), ymd(fin)]);
  }
  return true;
}

const entero = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

// Datos fiscales de la demo (registro patronal, códigos postales) y cálculo real de ISR/IMSS de sus nóminas
export async function cargarDemoFiscal(client) {
  const { rows: emps } = await client.query(`SELECT id_empresa, rfc FROM empresas WHERE rfc IN ('CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3') ORDER BY id_empresa`);
  if (!emps.length) return null;
  const datos = { CVV150301AB1: ['B5510234109', '58000'], DVV180715QX2: ['B5510871102', '58200'], SAV190110KL3: ['B5511456107', '58260'] };
  for (const e of emps) {
    const [rp, cp] = datos[e.rfc];
    await client.query('UPDATE empresas SET registro_patronal = $2, codigo_postal = $3 WHERE id_empresa = $1', [e.id_empresa, rp, cp]);
  }
  const ids = emps.map((e) => e.id_empresa);
  const cps = ['58000', '58010', '58020', '58060', '58088', '58110', '58147', '58190', '58218', '58260', '58337'];
  const { rows: personas } = await client.query('SELECT id_empleado FROM empleados WHERE id_empresa = ANY($1) ORDER BY id_empleado', [ids]);
  for (const [i, p] of personas.entries()) {
    await client.query('UPDATE empleados SET codigo_postal = COALESCE(codigo_postal, $2) WHERE id_empleado = $1', [p.id_empleado, cps[i % cps.length]]);
  }
  const { calcularImpuestos } = await import('../services/impuestos.service.js');
  const { rows: nominas } = await client.query("SELECT * FROM nominas_cabecera WHERE id_empresa = ANY($1) AND estatus <> 'CANCELADA'", [ids]);
  for (const n of nominas) await calcularImpuestos(client, n);
  return nominas.length;
}

// Fotos de ejemplo (retratos ilustrados, no son personas reales) para los empleados de la demo
export async function cargarDemoFotos(client) {
  const { readdir, readFile } = await import('node:fs/promises');
  const carpeta = new URL('./demo-fotos/', import.meta.url);
  const archivos = (await readdir(carpeta).catch(() => [])).filter((f) => f.endsWith('.jpg'));
  let n = 0;
  for (const archivo of archivos) {
    const { rows: [e] } = await client.query(`
      SELECT e.id_empleado FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
      WHERE e.numero_empleado = $1 AND em.rfc IN ('CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3') LIMIT 1`, [archivo.replace('.jpg', '')]);
    if (!e) continue;
    const r = await client.query(`INSERT INTO empleados_fotos (id_empleado, mime, contenido) VALUES ($1, 'image/jpeg', $2)
      ON CONFLICT (id_empleado) DO NOTHING`, [e.id_empleado, await readFile(new URL(archivo, carpeta))]);
    n += r.rowCount;
  }
  return n;
}

// Solicitudes de ejemplo con motivo, justificante y comentarios de RH
export async function cargarDemoPermisos(client) {
  const { readFile } = await import('node:fs/promises');
  const { rows: emps } = await client.query(`
    SELECT e.id_empleado, e.numero_empleado FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    WHERE em.rfc IN ('CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3')`);
  const id = Object.fromEntries(emps.map((e) => [e.numero_empleado, e.id_empleado]));
  if (!id['VV-003']) return;
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const habil = (n) => { const d = sumarDias(hoy, n); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return ymd(d); };
  const insertar = async (emp, tipo, ini, fin, estado, motivo, comentario) => {
    if (!id[emp]) return null;
    const { rows: [s] } = await client.query(`
      INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion, motivo, comentario_admin, resuelto_en)
      VALUES ($1, $2, $3, $4, $5::varchar, $6, $7, CASE WHEN $5::varchar = 'PENDIENTE' THEN NULL ELSE CURRENT_TIMESTAMP END) RETURNING id_solicitud`,
    [id[emp], tipo, ini, fin, estado, motivo, comentario]);
    return s.id_solicitud;
  };
  // Pendientes para que RH decida con o sin goce
  const conJustificante = await insertar('VV-006', 'PERMISO', habil(3), habil(3), 'PENDIENTE', 'Cita médica en el IMSS (control prenatal)', null);
  if (conJustificante) {
    const img = await readFile(new URL('./demo-fotos/justificante-ejemplo.jpg', import.meta.url)).catch(() => null);
    if (img) await client.query("INSERT INTO permisos_evidencias (id_solicitud, nombre, mime, contenido) VALUES ($1, 'constancia-cita.jpg', 'image/jpeg', $2)", [conJustificante, img]);
  }
  await insertar('VV-005', 'PERMISO', habil(5), habil(5), 'PENDIENTE', 'Trámite escolar de mi hija (inscripción)', null);
  // Historial de Ana con notas de RH
  await insertar('VV-003', 'VACACIONES', habil(20), habil(24), 'RECHAZADO', 'Viaje familiar', 'Cierre de inventario anual: esa semana no se autorizan vacaciones. Propón otras fechas.');
  await insertar('VV-003', 'PERMISO_SIN_GOCE', habil(9), habil(9), 'APROBADO', 'Mudanza', 'Aprobado sin goce de sueldo: no es un motivo previsto en el reglamento interno.');
}

// Portal del empleado: horarios, datos de contacto, expediente y avisos de la empresa
export async function cargarDemoPortal(client) {
  const { rows: emps } = await client.query(`
    SELECT e.id_empleado, e.id_empresa, e.numero_empleado, p.titulo_puesto AS puesto,
           (SELECT a.hora_entrada FROM asistencias a WHERE a.id_empleado = e.id_empleado AND a.hora_entrada IS NOT NULL
             ORDER BY a.fecha DESC LIMIT 1) AS ultima_entrada
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa JOIN puestos p ON p.id_puesto = e.id_puesto
    WHERE em.rfc IN ('CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3')`);
  if (!emps.length) return null;
  for (const e of emps) {
    let dias;
    if (/cajer/i.test(e.puesto)) {
      const vespertino = e.ultima_entrada && String(e.ultima_entrada) >= '12:00';
      dias = [1, 2, 3, 4, 5, 6].map((d) => [d, vespertino ? '14:00' : '08:00', vespertino ? '22:00' : '16:00']);
    } else if (/almac/i.test(e.puesto)) {
      dias = [1, 2, 3, 4, 5, 6].map((d) => [d, '08:00', '17:00']);
    } else {
      dias = [[1, '09:00', '18:00'], [2, '09:00', '18:00'], [3, '09:00', '18:00'], [4, '09:00', '18:00'], [5, '09:00', '18:00'], [6, '09:00', '14:00']];
    }
    for (const [d, ent, sal] of dias) {
      await client.query('INSERT INTO horarios_empleado (id_empleado, dia_semana, entrada, salida) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [e.id_empleado, d, ent, sal]);
    }
    // La constancia de NSS se agregó al expediente: casi todos ya la entregaron
    if (!['VV-005', 'VV-016'].includes(e.numero_empleado)) {
      await client.query("INSERT INTO documentos_empleado (id_empleado, tipo, entregado_en) VALUES ($1, 'NSS', CURRENT_DATE - 120) ON CONFLICT DO NOTHING", [e.id_empleado]);
    }
  }
  const ana = emps.find((e) => e.numero_empleado === 'VV-003');
  if (ana) {
    await client.query(`UPDATE empleados SET telefono = '443 218 4471', domicilio = 'Av. Madero Poniente 1450, Col. Centro, Morelia, Mich.',
      contacto_emergencia_nombre = 'María Ruiz Pérez', contacto_emergencia_parentesco = 'Madre', contacto_emergencia_telefono = '443 315 9902'
      WHERE id_empleado = $1`, [ana.id_empleado]);
  }
  const brenda = emps.find((e) => e.numero_empleado === 'VV-004');
  if (brenda) {
    await client.query("UPDATE empleados SET telefono = '443 590 1123' WHERE id_empleado = $1", [brenda.id_empleado]);
    await client.query('INSERT INTO cambios_datos_empleado (id_empleado, cambios) VALUES ($1, $2)',
      [brenda.id_empleado, { 'Teléfono': { antes: '443 590 0087', despues: '443 590 1123' } }]);
  }

  const avisos = [
    ['REGLAMENTO', 'Reglamento Interior de Trabajo 2026', 'Resumen de las reglas principales:\n\n1. Jornada y puntualidad: se considera retardo la llegada después de 10 minutos de la hora de entrada. Tres retardos en una quincena equivalen a una falta.\n2. Faltas: deben justificarse con documento a más tardar el día hábil siguiente.\n3. Uniforme y gafete: son obligatorios dentro de la tienda.\n4. Manejo de caja: cada cajero firma su corte al terminar el turno; los faltantes se investigan con el conteo y el registro de asistencia.\n5. Inventario: está prohibido sacar mercancía sin ticket de venta o vale autorizado.\n\nEl documento completo está disponible con Recursos Humanos.'],
    ['POLITICA', 'Política de retardos y bono de puntualidad', 'El bono de puntualidad se paga en la quincena en que no hay ningún retardo ni falta. Los permisos y vacaciones aprobados no afectan el bono. Si tienes una cita médica, pide el permiso con anticipación desde el portal y adjunta tu justificante.'],
    ['COMUNICADO', 'Cierre de inventario anual', 'Del 22 al 26 de diciembre se hará el conteo anual de inventario en todas las sucursales. Esa semana no se autorizan vacaciones. Gracias por tu apoyo.'],
  ];
  const ids = [];
  for (const [tipo, titulo, cuerpo] of avisos) {
    const { rows: [c] } = await client.query(`INSERT INTO comunicados (id_empresa, tipo, titulo, cuerpo, publicado_en)
      VALUES (NULL, $1, $2, $3, CURRENT_TIMESTAMP - ($4 || ' days')::interval) RETURNING id_comunicado`, [tipo, titulo, cuerpo, String(30 - ids.length * 12)]);
    ids.push(c.id_comunicado);
  }
  // La mayoría ya dio "Enterado" al reglamento; Ana todavía no ha leído el comunicado del inventario
  for (const e of emps) {
    if (e.numero_empleado !== 'VV-009') await client.query('INSERT INTO comunicados_enterados (id_comunicado, id_empleado) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ids[0], e.id_empleado]);
    if (Number(e.numero_empleado.slice(3)) % 3 === 0 && e.numero_empleado !== 'VV-003') {
      await client.query('INSERT INTO comunicados_enterados (id_comunicado, id_empleado) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ids[2], e.id_empleado]);
    }
  }
  return true;
}

// Prima de riesgo de cada empresa, créditos INFONAVIT de ejemplo y recálculo con cuotas patronales
export async function cargarDemoInfonavit(client) {
  const primas = { CVV150301AB1: 1.13065, DVV180715QX2: 2.5984, SAV190110KL3: 0.54355 };
  const { rows: emps } = await client.query('SELECT id_empresa, rfc FROM empresas WHERE rfc = ANY($1)', [Object.keys(primas)]);
  if (!emps.length) return null;
  for (const e of emps) await client.query('UPDATE empresas SET prima_riesgo_trabajo = $2 WHERE id_empresa = $1', [e.id_empresa, primas[e.rfc]]);
  const ids = emps.map((e) => e.id_empresa);
  const creditos = [
    ['VV-002', '1523847961', 'PORCENTAJE', 20], ['VV-003', '1622038475', 'CUOTA_FIJA', 980],
    ['VV-011', '1418273645', 'VSM', 22.5], ['VV-015', '1720394851', 'CUOTA_FIJA', 2150],
  ];
  for (const [num, credito, tipo, valor] of creditos) {
    await client.query(`
      INSERT INTO creditos_infonavit (id_empleado, numero_credito, tipo_descuento, valor, fecha_inicio)
      SELECT e.id_empleado, $2, $3, $4, '2026-09-01' FROM empleados e
      WHERE e.numero_empleado = $1 AND e.id_empresa = ANY($5)
        AND NOT EXISTS (SELECT 1 FROM creditos_infonavit c WHERE c.id_empleado = e.id_empleado)`, [num, credito, tipo, valor, ids]);
  }
  // Las nóminas pagadas o ya timbradas conservan sus descuentos; solo se les agrega el cálculo patronal
  const { calcularImpuestos } = await import('../services/impuestos.service.js');
  const { rows: nominas } = await client.query(`
    SELECT n.*, EXISTS (SELECT 1 FROM cfdi_nomina c WHERE c.id_nomina = n.id_nomina) AS timbrada
    FROM nominas_cabecera n WHERE n.id_empresa = ANY($1) AND n.estatus <> 'CANCELADA'`, [ids]);
  for (const n of nominas) await calcularImpuestos(client, n, { aplicarCredito: n.estatus !== 'PAGADA' && !n.timbrada });
  return nominas.length;
}

const RFC_DEMO = ['CVV150301AB1', 'DVV180715QX2', 'SAV190110KL3'];

// PDF de muestra para los documentos del expediente de la demo (no son documentos reales)
async function pdfMuestra(titulo, nombre) {
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'LETTER', margin: 64 });
  const partes = [];
  doc.on('data', (b) => partes.push(b));
  const fin = new Promise((ok) => doc.on('end', ok));
  doc.fontSize(9).fillColor('#b42318').text('DOCUMENTO DE MUESTRA PARA LA DEMOSTRACIÓN · SIN VALIDEZ', { align: 'center' });
  doc.moveDown(2).fillColor('#111').fontSize(20).text(titulo);
  doc.moveDown(0.5).fontSize(12).fillColor('#444').text(nombre);
  doc.moveDown(2).fontSize(10).fillColor('#666')
    .text('En un expediente real aquí estaría el archivo que entregó el trabajador (PDF o foto). '
      + 'Nexora Systems RH lo guarda cifrado en la base de datos y solo lo ven el propio empleado y Recursos Humanos.');
  doc.end();
  await fin;
  return Buffer.concat(partes);
}

// Ajustes del portal: asistencias que coinciden con el horario, archivos del expediente, un documento
// rechazado y una solicitud pendiente de Ana para enseñar cómo se cancela
export async function cargarDemoPortal2(client) {
  const { rows: emps } = await client.query(`SELECT e.id_empleado, e.numero_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido, e.segundo_apellido) AS nombre
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa WHERE em.rfc = ANY($1)`, [RFC_DEMO]);
  if (!emps.length) return null;
  const ids = emps.map((e) => e.id_empleado);

  // Checadas del reloj que no coinciden con el turno asignado (más de hora y media de diferencia): se alinean
  await client.query(`
    UPDATE asistencias a SET
      hora_entrada = h.entrada + CASE WHEN a.estatus = 'RETARDO' THEN make_interval(mins => 12 + (EXTRACT(DAY FROM a.fecha)::int % 14))
                                      ELSE -make_interval(mins => (EXTRACT(DAY FROM a.fecha)::int * 7 + a.id_empleado) % 10) END,
      hora_salida = h.salida + make_interval(mins => (EXTRACT(DAY FROM a.fecha)::int * 3 + a.id_empleado) % 12)
    FROM horarios_empleado h
    WHERE h.id_empleado = a.id_empleado AND h.dia_semana = EXTRACT(DOW FROM a.fecha) AND a.origen = 'RELOJ'
      AND a.hora_entrada IS NOT NULL AND a.id_empleado = ANY($1)
      AND ABS(EXTRACT(EPOCH FROM (a.hora_entrada - h.entrada))) > 5400`, [ids]);

  // Archivo de muestra para cada documento entregado sin archivo
  const { rows: docs } = await client.query(`SELECT id_empleado, tipo FROM documentos_empleado WHERE archivo IS NULL AND id_empleado = ANY($1)`, [ids]);
  const { DOCUMENTOS } = await import('../services/rh.service.js');
  for (const d of docs) {
    const e = emps.find((x) => x.id_empleado === d.id_empleado);
    const pdf = await pdfMuestra(DOCUMENTOS[d.tipo] ?? d.tipo, e.nombre);
    await client.query(`UPDATE documentos_empleado SET archivo = $3, archivo_mime = 'application/pdf', archivo_nombre = $4, revisado_en = COALESCE(revisado_en, entregado_en)
      WHERE id_empleado = $1 AND tipo = $2`, [d.id_empleado, d.tipo, pdf, `${d.tipo.toLowerCase()}-${e.numero_empleado}.pdf`]);
  }

  const ana = emps.find((e) => e.numero_empleado === 'VV-003');
  if (ana) {
    // Su comprobante de domicilio se rechazó por antiguo: le toca subir uno nuevo
    const r = await client.query("DELETE FROM documentos_empleado WHERE id_empleado = $1 AND tipo = 'COMPROBANTE_DOMICILIO'", [ana.id_empleado]);
    if (r.rowCount) {
      await client.query(`INSERT INTO documentos_rechazos (id_empleado, tipo, motivo) VALUES ($1, 'COMPROBANTE_DOMICILIO',
        'El comprobante tiene más de 3 meses. Sube un recibo de luz, agua o teléfono reciente.')`, [ana.id_empleado]);
    }
    // Una solicitud pendiente para enseñar el botón de cancelar
    const { rows: [pend] } = await client.query("SELECT 1 FROM solicitudes_permisos WHERE id_empleado = $1 AND estado_aprobacion = 'PENDIENTE'", [ana.id_empleado]);
    if (!pend) {
      const d = sumarDias(new Date(), 21);
      while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
      await client.query(`INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion, motivo)
        VALUES ($1, 'VACACIONES', $2, $3, 'PENDIENTE', 'Visita a mi familia')`, [ana.id_empleado, ymd(d), ymd(sumarDias(d, 1))]);
    }
  }
  return emps.length;
}

// La demo no se queda congelada: cada vez que arranca el servidor se llenan las checadas que faltan
// hasta ayer, siguiendo el horario de cada quien (sin tocar lo capturado a mano)
export async function rellenarAsistenciasDemo(client) {
  const { rows } = await client.query(`
    SELECT e.id_empleado, MAX(a.fecha) AS ultima,
           ARRAY_AGG(DISTINCT h.dia_semana || '|' || h.entrada || '|' || h.salida) FILTER (WHERE h.dia_semana IS NOT NULL) AS horario
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    JOIN horarios_empleado h ON h.id_empleado = e.id_empleado
    LEFT JOIN asistencias a ON a.id_empleado = e.id_empleado AND a.origen = 'RELOJ' AND a.fecha < CURRENT_DATE
    WHERE em.rfc = ANY($1) AND e.estatus = 'ACTIVO' GROUP BY e.id_empleado`, [RFC_DEMO]);
  const ayer = sumarDias(new Date(`${ymd(new Date())}T12:00:00`), -1);
  const filas = [];
  for (const r of rows) {
    if (!r.ultima) continue;
    const dias = new Map(r.horario.map((x) => { const [d, ent, sal] = x.split('|'); return [Number(d), [ent, sal]]; }));
    let d = sumarDias(new Date(`${ymd(new Date(r.ultima))}T12:00:00`), 1);
    const limite = sumarDias(ayer, -30);
    if (d < limite) d = limite;
    for (; d <= ayer; d = sumarDias(d, 1)) {
      const t = dias.get(d.getDay());
      if (!t) continue;
      const semilla = d.getDate() * 31 + r.id_empleado * 7;
      const retardo = semilla % 29 === 0;
      const [hE, mE] = t[0].split(':').map(Number); const [hS, mS] = t[1].split(':').map(Number);
      const ent = hE * 60 + mE + (retardo ? 12 + (semilla % 10) : -(semilla % 10));
      const sal = hS * 60 + mS + (semilla % 12);
      const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      filas.push([r.id_empleado, ymd(d), hhmm(ent), hhmm(sal), retardo ? 'RETARDO' : 'ASISTENCIA']);
    }
  }
  let n = 0;
  for (const f of filas) {
    // No se pisa un día con vacaciones, permiso o incapacidad aprobados
    const r = await client.query(`INSERT INTO asistencias (id_empleado, fecha, hora_entrada, hora_salida, estatus, origen)
      SELECT $1, $2, $3, $4, $5, 'RELOJ' WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos s WHERE s.id_empleado = $1
        AND s.estado_aprobacion = 'APROBADO' AND $2::date BETWEEN s.fecha_inicio AND s.fecha_fin)
      ON CONFLICT (id_empleado, fecha) DO NOTHING`, f);
    n += r.rowCount;
  }
  return n;
}
