const TONOS = {
  ACTIVO: 'ok', INACTIVO: 'muted', LICENCIA: 'warn', BAJA: 'danger',
  APROBADO: 'ok', PENDIENTE: 'warn', RECHAZADO: 'danger', CANCELADO: 'muted',
  ASISTENCIA: 'ok', RETARDO: 'warn', FALTA: 'danger', INCAPACIDAD: 'info', VACACIONES: 'info', PERMISO_GOCE: 'info', PERMISO_SIN_GOCE: 'warn',
  BORRADOR: 'muted', CALCULADA: 'info', PAGADA: 'ok', CANCELADA: 'danger',
  OK: 'ok', ERROR: 'danger',
};

// Texto legible para los estados que vienen de la base en mayúsculas
const TEXTO = {
  ACTIVO: 'Activo', INACTIVO: 'Inactivo', LICENCIA: 'Licencia', BAJA: 'Baja',
  APROBADO: 'Aprobado', PENDIENTE: 'Pendiente', RECHAZADO: 'Rechazado', CANCELADO: 'Cancelada',
  ASISTENCIA: 'Asistencia', RETARDO: 'Retardo', FALTA: 'Falta', INCAPACIDAD: 'Incapacidad', VACACIONES: 'Vacaciones', PERMISO_GOCE: 'Permiso con goce', PERMISO_SIN_GOCE: 'Permiso sin goce',
  BORRADOR: 'Borrador', CALCULADA: 'Calculada', PAGADA: 'Pagada', CANCELADA: 'Cancelada',
  ALTA: 'Alta', MEDIA: 'Media', BAJA_SEV: 'Baja', OK: 'Correcto', ERROR: 'Falló',
  PERCEPCION: 'Percepción', DEDUCCION: 'Deducción',
};

export default function Badge({ children, tono }) {
  const texto = typeof children === 'string' ? (TEXTO[children] ?? children) : children;
  return <span className={`badge ${tono ?? TONOS[children] ?? 'muted'}`}>{texto}</span>;
}
