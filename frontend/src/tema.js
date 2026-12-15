// Tema claro (día) y oscuro (noche).
// Si la persona no ha elegido, se usa el del sistema (Windows, Mac, Android o iPhone),
// que suele cambiar solo entre día y noche. Si elige con el botón, se recuerda en este navegador.
const CLAVE = 'adminrhn_tema';
const COLOR_BARRA = { oscuro: '#0e0e10', claro: '#f6f6f7' };
const sistema = () => (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro');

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
  const t = aplicarTema(leerGuardado() ?? sistema(), false);
  // Mientras no haya elección guardada, seguir al sistema cuando cambie (de día a noche)
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (!leerGuardado()) aplicarTema(sistema(), false);
  });
  return t;
}
