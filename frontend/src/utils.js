export const nombreCompleto = (e) =>
  [e.nombres, e.primer_apellido, e.segundo_apellido].filter(Boolean).join(' ');

export const fecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

export const dinero = (n) =>
  n == null ? '—' : Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

export const iniciales = (e) => `${e.nombres?.[0] ?? ''}${e.primer_apellido?.[0] ?? ''}`;

export const hoyISO = () => new Date().toLocaleDateString('en-CA');

export const sumarDias = (iso, dias) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('en-CA');
};
