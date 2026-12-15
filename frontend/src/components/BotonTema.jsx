import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { aplicarTema, temaActual } from '../tema.js';

// Sol = pasar a claro (día) · Luna = pasar a oscuro (noche)
export default function BotonTema({ className = '' }) {
  const [tema, setTema] = useState(temaActual());
  useEffect(() => {
    const escuchar = (e) => setTema(e.detail);
    window.addEventListener('cambio-tema', escuchar);
    return () => window.removeEventListener('cambio-tema', escuchar);
  }, []);
  const siguiente = tema === 'oscuro' ? 'claro' : 'oscuro';
  const texto = siguiente === 'claro' ? 'Cambiar a tema claro (día)' : 'Cambiar a tema oscuro (noche)';
  return (
    <button type="button" className={`icon-btn boton-tema ${className}`} onClick={() => aplicarTema(siguiente)}
      title={texto} aria-label={texto}>
      {tema === 'oscuro' ? <Sun /> : <Moon />}
    </button>
  );
}
