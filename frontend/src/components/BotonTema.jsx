import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { aplicarTema, temaActual } from '../tema.js';

export default function BotonTema({ className = '' }) {
  const [tema, setTema] = useState(temaActual());
  const siguiente = tema === 'oscuro' ? 'claro' : 'oscuro';
  return (
    <button type="button" className={`icon-btn boton-tema ${className}`} onClick={() => setTema(aplicarTema(siguiente))}
      title={`Cambiar a tema ${siguiente}`} aria-label={`Cambiar a tema ${siguiente}`}>
      {tema === 'oscuro' ? <Sun /> : <Moon />}
    </button>
  );
}
