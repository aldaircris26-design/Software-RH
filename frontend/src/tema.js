// Tema claro / oscuro. La preferencia se guarda solo en este navegador.
const CLAVE = 'adminrhn_tema';
const COLOR_BARRA = { oscuro: '#0a1120', claro: '#f2f4f7' };

export function temaActual() {
  return document.documentElement.dataset.theme === 'claro' ? 'claro' : 'oscuro';
}

export function aplicarTema(tema, guardar = true) {
  const t = tema === 'claro' ? 'claro' : 'oscuro';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[t]);
  if (guardar) {
    try { localStorage.setItem(CLAVE, t); } catch { /* modo privado */ }
  }
  return t;
}

// Al abrir: lo que eligió antes, o el tema oscuro (el diseño original)
export function temaInicial() {
  let guardado = null;
  try { guardado = localStorage.getItem(CLAVE); } catch { /* modo privado */ }
  return aplicarTema(guardado ?? 'oscuro', false);
}
