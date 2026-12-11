import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAviso, Girando } from '../components/UI.jsx';
import { CampoPassword, ReglasPassword, reglasPassword } from '../components/CampoPassword.jsx';

export default function CambioObligatorio() {
  const { usuario, passwordActualizada, salir } = useAuth();
  const avisar = useAviso();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const valida = reglasPassword(nueva, usuario.correo).every(([, ok]) => ok) && nueva === repetir;

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setEnviando(true);
    try {
      await api.cambiarPassword(actual, nueva);
      passwordActualizada();
      avisar('Contraseña guardada. Ya puedes usar el sistema.');
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="cambio-pass">
      <form className="card" onSubmit={guardar}>
        <h1 style={{ fontSize: '1.4rem', display: 'flex', gap: 10, alignItems: 'center' }}><KeyRound /> Elige tu contraseña</h1>
        <p className="sub" style={{ marginBottom: 18 }}>
          Entraste con una contraseña temporal. Antes de continuar, cámbiala por una que solo tú conozcas.
        </p>
        <div style={{ display: 'grid', gap: 14 }}>
          <CampoPassword label="Contraseña temporal" value={actual} onChange={setActual} autoFocus />
          <CampoPassword label="Nueva contraseña" value={nueva} onChange={setNueva} autoComplete="new-password" />
          <ReglasPassword password={nueva} correo={usuario.correo} />
          <CampoPassword label="Repite la nueva contraseña" value={repetir} onChange={setRepetir} autoComplete="new-password" />
          {repetir && nueva !== repetir && <small className="hint-danger">Las contraseñas no coinciden</small>}
          {error && <div className="alert-box">{error}</div>}
        </div>
        <div className="actions inline">
          <button type="button" className="btn ghost" onClick={() => salir()}>Salir</button>
          <button className="btn primary" disabled={!valida || enviando}>{enviando ? <Girando /> : null}Guardar contraseña</button>
        </div>
      </form>
    </div>
  );
}
