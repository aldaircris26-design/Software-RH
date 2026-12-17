// Tema claro (día) y oscuro (noche).
// Por omisión se usa el claro; el oscuro se elige con el botón y se recuerda en este navegador.
const CLAVE = 'adminrhn_tema';
const COLOR_BARRA = { oscuro: '#131518', claro: '#ffffff' };

function leerGuardado() {
  try { return localStorage.getItem(CLAVE); } catch { return null; }
}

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
  window.dispatchEvent(new CustomEvent('cambio-tema', { detail: t }));
  return t;
}

export function temaInicial() {
  return aplicarTema(leerGuardado() ?? 'claro', false);
}
