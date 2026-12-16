const CLAVE = 'nomina_sesion';
const API_BASE = `${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/api`;

export const sesion = {
  leer() {
    try { return JSON.parse(localStorage.getItem(CLAVE)); } catch { return null; }
  },
  guardar(datos) {
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* modo privado */ }
  },
  borrar() {
    try { localStorage.removeItem(CLAVE); } catch { /* modo privado */ }
  },
};

let alExpirar = () => {};
export const onSesionExpirada = (fn) => { alExpirar = fn; };

let ultimaActividad = Date.now();
export const getUltimaActividad = () => ultimaActividad;

async function request(path, { body, method = 'GET', archivo } = {}) {
  const token = sesion.leer()?.token;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (archivo) {
    payload = new FormData();
    payload.append('documento', archivo);
    // Campos de texto que viajan junto con el archivo
    if (body) Object.entries(body).forEach(([k, v]) => { if (v !== undefined && v !== null) payload.append(k, v); });
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}${path}`, { method, headers, body: payload });
  if (res.ok && token) ultimaActividad = Date.now();
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) alExpirar(data.error);
  if (!res.ok) {
    const error = new Error(data.error || `Error ${res.status}`);
    error.errores = data.errores;
    error.status = res.status;
    throw error;
  }
  return data;
}

// Descarga un archivo binario (por ejemplo el ZIP del respaldo) con la sesión actual
async function descargar(path, { method = 'POST', nombrePorDefecto = 'respaldo.zip' } = {}) {
  const token = sesion.leer()?.token;
  const res = await fetch(`${API_BASE}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token) alExpirar(data.error);
    throw new Error(data.error || `Error ${res.status}`);
  }
  ultimaActividad = Date.now();
  const nombre = res.headers.get('Content-Disposition')?.match(/filename="(.+?)"/)?.[1] ?? nombrePorDefecto;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { nombre, tamano: blob.size };
}

// Trae un archivo protegido (foto, justificante) y devuelve una URL local para mostrarlo; null si no existe
export async function blobUrl(path) {
  const token = sesion.leer()?.token;
  const res = await fetch(`${API_BASE}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token) alExpirar(data.error);
    throw new Error(data.error || `Error ${res.status}`);
  }
  return URL.createObjectURL(await res.blob());
}

const qs = (params = {}) => {
  const limpio = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));
  const s = new URLSearchParams(limpio).toString();
  return s ? `?${s}` : '';
};

const post = (path, body) => request(path, { method: 'POST', body });
const patch = (path, body) => request(path, { method: 'PATCH', body });
const put = (path, body) => request(path, { method: 'PUT', body });

export const api = {
  login: (correo, password) => post('/auth/login', { correo, password }),
  me: () => request('/auth/me'),
  logout: () => post('/auth/logout'),
  cambiarPassword: (actual, nueva) => post('/auth/cambiar-password', { actual, nueva }),

  adminUsuarios: () => request('/admin/usuarios'),
  crearUsuario: (d) => post('/admin/usuarios', d),
  actualizarUsuario: (id, d) => patch(`/admin/usuarios/${id}`, d),
  restablecerPassword: (id) => post(`/admin/usuarios/${id}/restablecer`),
  empleadosSinCuenta: () => request('/admin/usuarios/empleados-sin-cuenta'),
  activarUsuario: (id, activo) => patch(`/admin/usuarios/${id}`, { activo }),
  estadoIA: () => request('/admin/ia'),
  probarIA: () => post('/admin/ia/probar'),
  respaldos: () => request('/admin/respaldos'),
  crearRespaldo: () => descargar('/admin/respaldos'),
  historialSesiones: () => request('/admin/sesiones'),
  cerrarSesionDe: (idSesion) => request(`/admin/sesiones/${idSesion}`, { method: 'DELETE' }),
  panel: () => request('/panel'),
  graficas: (filtros) => request(`/panel/graficas${qs(filtros)}`),

  empresas: () => request('/empresas'),
  crearEmpresa: (d) => post('/empresas', d),
  sucursales: (id_empresa) => request(`/sucursales${qs({ id_empresa })}`),
  crearSucursal: (d) => post('/sucursales', d),
  departamentos: (id_empresa) => request(`/departamentos${qs({ id_empresa })}`),
  crearDepartamento: (d) => post('/departamentos', d),
  puestos: (id_empresa) => request(`/puestos${qs({ id_empresa })}`),
  crearPuesto: (d) => post('/puestos', d),
  conceptos: () => request('/conceptos'),
  crearConcepto: (d) => post('/conceptos', d),

  empleados: (filtros) => request(`/empleados${qs(filtros)}`),
  empleado: (id) => request(`/empleados/${id}`),
  crearEmpleado: (d) => post('/empleados', d),
  extraerDocumento: (archivo) => request('/ia/extraer-documento', { method: 'POST', archivo }),

  asistencias: (filtros) => request(`/asistencias${qs(filtros)}`),
  resumenAsistencias: (filtros) => request(`/asistencias/resumen${qs(filtros)}`),
  guardarAsistencia: (d) => post('/asistencias', d),

  permisos: (filtros) => request(`/permisos${qs(filtros)}`),
  saldoVacaciones: (id) => request(`/permisos/saldo/${id}`),
  misRecibos: () => request('/nominas/mis-recibos'),
  miPago: () => request('/rh/mi-pago'),

  costosSucursales: (d) => request(`/costos/sucursales${qs(d)}`),

  rhAvisos: () => request('/rh/avisos'),
  rhIndicadores: () => request('/rh/indicadores'),
  calendarioPagos: () => request('/rh/calendario'),
  configurarPago: (idEmpresa, d) => patch(`/rh/empresas/${idEmpresa}/pago`, d),
  aguinaldo: (anio) => request(`/rh/aguinaldo${qs({ anio })}`),
  generarAguinaldo: (idEmpresa, anio) => post(`/rh/aguinaldo/${idEmpresa}`, { anio }),
  prestamos: () => request('/rh/prestamos'),
  crearPrestamo: (d) => post('/rh/prestamos', d),
  cancelarPrestamo: (id) => post(`/rh/prestamos/${id}/cancelar`, {}),
  documentosEmpleado: (id) => request(`/rh/documentos/${id}`),
  marcarDocumento: (id, tipo, entregado) => put(`/rh/documentos/${id}`, { tipo, entregado }),
  revisarDocumento: (id, tipo, aprobar, motivo) => patch(`/rh/documentos/${id}/revision`, { tipo, aprobar, motivo }),
  documentosPorRevisar: () => request('/rh/documentos-revision'),
  aplicarDatosDocumento: (id, tipo) => patch(`/rh/documentos/${id}/aplicar`, { tipo }),
  ingresos: () => request('/rh/ingresos'),
  crearIngreso: (d) => post('/rh/ingresos', d),
  ingreso: (id) => request(`/rh/ingresos/${id}`),
  archivoIngreso: (id, tipo) => blobUrl(`/rh/ingresos/${id}/documentos/${tipo}`),
  renovarIngreso: (id) => post(`/rh/ingresos/${id}/enlace`, {}),
  devolverIngreso: (id) => post(`/rh/ingresos/${id}/devolver`, {}),
  cancelarIngreso: (id) => post(`/rh/ingresos/${id}/cancelar`, {}),
  activarIngreso: (id, d) => post(`/rh/ingresos/${id}/activar`, d),
  bienvenida: (token) => request(`/bienvenida/${token}`),
  bienvenidaSubir: (token, tipo, archivo) => request(`/bienvenida/${token}/documentos/${tipo}`, { method: 'POST', archivo }),
  bienvenidaQuitar: (token, tipo) => request(`/bienvenida/${token}/documentos/${tipo}`, { method: 'DELETE' }),
  bienvenidaEnviar: (token, d) => post(`/bienvenida/${token}/enviar`, d),
  previaBaja: (id, d) => request(`/rh/bajas/${id}${qs(d)}`),
  darDeBaja: (id, d) => post(`/rh/bajas/${id}`, d),
  reactivarEmpleado: (id) => post(`/rh/bajas/${id}/reactivar`, {}),
  reciboPDF: (idNomina, idEmpleado) => descargar(`/nominas/${idNomina}/recibos/${idEmpleado}/pdf`, { method: 'GET', nombrePorDefecto: 'recibo.pdf' }),
  recibosPDF: (idNomina) => descargar(`/nominas/${idNomina}/recibos-pdf`, { method: 'GET', nombrePorDefecto: 'recibos.pdf' }),
  calculoExcel: (idNomina) => descargar(`/nominas/${idNomina}/calculo-excel`, { method: 'GET', nombrePorDefecto: 'calculo-isr-imss.xlsx' }),
  cfdiEstado: (idNomina) => request(`/nominas/${idNomina}/cfdi`),
  timbrar: (idNomina) => post(`/nominas/${idNomina}/timbrar`, {}),
  cfdiZip: (idNomina) => descargar(`/nominas/${idNomina}/cfdi-zip`, { method: 'GET', nombrePorDefecto: 'cfdi.zip' }),
  cfdiXml: (idNomina, idEmpleado) => descargar(`/nominas/${idNomina}/cfdi/${idEmpleado}/xml`, { method: 'GET', nombrePorDefecto: 'cfdi.xml' }),
  datosFiscalesEmpresa: (idEmpresa, d) => patch(`/empresas/${idEmpresa}/fiscal`, d),
  costoPatronal: (idNomina) => request(`/nominas/${idNomina}/costo-patronal`),
  creditoInfonavit: (id) => request(`/empleados/${id}/infonavit`),
  guardarCreditoInfonavit: (id, d) => put(`/empleados/${id}/infonavit`, d),
  suspenderCreditoInfonavit: (id, fecha) => request(`/empleados/${id}/infonavit`, { method: 'DELETE', body: { fecha } }),
  codigoPostalEmpleado: (id, codigo_postal) => patch(`/empleados/${id}/codigo-postal`, { codigo_postal }),
  plantillaExcel: (tipo) => descargar(`/importar/plantilla/${tipo}`, { method: 'GET', nombrePorDefecto: `plantilla-${tipo}.xlsx` }),
  importarExcel: (tipo, idEmpresa, archivo, confirmar) => request(`/importar/${tipo}${qs({ id_empresa: idEmpresa, confirmar: confirmar ? 1 : '' })}`, { method: 'POST', archivo }),
  crearPermiso: (d, evidencia) => (evidencia
    ? request('/permisos', { method: 'POST', archivo: evidencia, body: d })
    : post('/permisos', d)),
  resolverPermiso: (id, estado_aprobacion, extra = {}) => patch(`/permisos/${id}`, { estado_aprobacion, ...extra }),
  evidenciaPermiso: (id) => blobUrl(`/permisos/${id}/evidencia`),
  cancelarPermiso: (id) => post(`/permisos/${id}/cancelar`, {}),
  portalResumen: (idEmpleado) => request(`/portal/resumen${qs({ id_empleado: idEmpleado })}`),
  guardarHorario: (idEmpleado, dias) => put(`/portal/horario/${idEmpleado}`, { dias }),
  actualizarContacto: (d) => put('/portal/contacto', d),
  constanciaLaboral: (idEmpleado, conSueldo) => descargar(`/portal/constancia${qs({ id_empleado: idEmpleado, con_sueldo: conSueldo ? 1 : '' })}`, { method: 'GET', nombrePorDefecto: 'constancia-laboral.pdf' }),
  expediente: (idEmpleado) => request(`/portal/documentos${qs({ id_empleado: idEmpleado })}`),
  subirDocumento: (tipo, archivo, idEmpleado) => request(`/portal/documentos/${tipo}${qs({ id_empleado: idEmpleado })}`, { method: 'POST', archivo }),
  archivoDocumento: (tipo, idEmpleado) => blobUrl(`/portal/documentos/${tipo}/archivo${qs({ id_empleado: idEmpleado })}`),
  misAvisos: () => request('/portal/avisos'),
  enterado: (id) => post(`/portal/avisos/${id}/enterado`, {}),
  cambiosDatos: () => request('/rh/cambios-datos'),
  revisarCambio: (id) => post(`/rh/cambios-datos/${id}/revisado`, {}),
  comunicados: () => request('/rh/comunicados'),
  enteradosComunicado: (id) => request(`/rh/comunicados/${id}/enterados`),
  publicarComunicado: (d) => post('/rh/comunicados', d),
  archivarComunicado: (id) => request(`/rh/comunicados/${id}`, { method: 'DELETE' }),
  fotoEmpleado: (id) => blobUrl(`/empleados/${id}/foto`),
  subirFoto: (id, archivo) => request(`/empleados/${id}/foto`, { method: 'PUT', archivo }),

  nominas: (filtros) => request(`/nominas${qs(filtros)}`),
  nomina: (id) => request(`/nominas/${id}`),
  crearNomina: (d) => post('/nominas', d),
  guardarLinea: (id, d) => post(`/nominas/${id}/detalles`, d),
  borrarLinea: (id, idDetalle) => request(`/nominas/${id}/detalles/${idDetalle}`, { method: 'DELETE' }),
  generarSueldos: (id) => post(`/nominas/${id}/generar-sueldos`),
  auditarNomina: (id) => post(`/nominas/${id}/auditar`),
  estatusNomina: (id, estatus) => patch(`/nominas/${id}/estatus`, { estatus }),

  alertas: (filtros) => request(`/alertas${qs(filtros)}`),

  // Inventario
  almacenes: () => request('/inventario/almacenes'),
  personalInventario: () => request('/inventario/personal'),
  productos: (filtros) => request(`/inventario/productos${qs(filtros)}`),
  crearProducto: (d) => post('/inventario/productos', d),
  actualizarProducto: (id, d) => patch(`/inventario/productos/${id}`, d),
  existencias: (filtros) => request(`/inventario/existencias${qs(filtros)}`),
  movimientos: (filtros) => request(`/inventario/movimientos${qs(filtros)}`),
  registrarMovimiento: (d) => post('/inventario/movimientos', d),
  conteos: (filtros) => request(`/inventario/conteos${qs(filtros)}`),
  conteo: (id) => request(`/inventario/conteos/${id}`),
  crearConteo: (d) => post('/inventario/conteos', d),
  capturarConteo: (id, detalles) => request(`/inventario/conteos/${id}/captura`, { method: 'PUT', body: { detalles } }),
  cerrarConteo: (id) => post(`/inventario/conteos/${id}/cerrar`),
  reporteFaltantes: (filtros) => request(`/inventario/reportes/faltantes${qs(filtros)}`),
  resumenInventario: () => request('/inventario/resumen'),
  revisarAlerta: (id, revisada) => patch(`/alertas/${id}`, { revisada }),
};
