import { useEffect, useState } from 'react';
import { api, getUltimaActividad } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const AVISAR_ANTES_MS = 2 * 60 * 1000;

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/*
 * Cuenta el tiempo sin actividad. A 2 minutos de cerrarse avisa y deja
 * "seguir conectado"; al llegar a cero cierra la sesión.
 */
export default function SesionMonitor() {
  const { infoSesion, limpiar } = useAuth();
  const [ahora, setAhora] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!infoSesion) return null;
  const limiteInactividad = getUltimaActividad() + infoSesion.inactividad_min * 60 * 1000;
  const limiteMaximo = new Date(infoSesion.expira_en).getTime();
  const fin = Math.min(limiteInactividad, limiteMaximo);
  const restante = fin - ahora;
  const porMaximo = limiteMaximo <= limiteInactividad;

  if (restante <= 0) {
    // El servidor también la rechazaría; cerramos de este lado sin esperar otra petición
    setTimeout(() => limpiar(porMaximo
      ? 'Tu sesión llegó a su duración máxima. Vuelve a iniciar sesión.'
      : 'Tu sesión se cerró por inactividad.'), 0);
    return null;
  }

  if (restante > AVISAR_ANTES_MS) {
    return <p className="sesion-reloj" title="Tiempo antes de que la sesión se cierre por inactividad">
      Sesión activa · se cierra tras {infoSesion.inactividad_min} min sin actividad
    </p>;
  }

  return (
    <div className="sesion-aviso" role="alert">
      <div>
        <strong>Tu sesión se cerrará en {mmss(restante)}</strong>
        <span>{porMaximo ? 'Llegó a su duración máxima; guarda tu trabajo.' : 'No ha habido actividad en un rato.'}</span>
      </div>
      {!porMaximo && <button className="btn primary small" onClick={() => api.me().catch(() => {})}>Seguir conectado</button>}
    </div>
  );
}
