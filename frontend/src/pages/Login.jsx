import { useState } from 'react';
import { Banknote, Info, LogIn, PackageSearch, UsersRound } from 'lucide-react';
import { IsotipoNexora, MarcaNexora } from '../components/MarcaNexora.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CampoPassword } from '../components/CampoPassword.jsx';
import { Girando } from '../components/UI.jsx';
import BotonTema from '../components/BotonTema.jsx';

// Lo que resuelve el sistema, en tres líneas
const PILARES = [
  { icono: Banknote, titulo: 'Nómina al día', texto: 'ISR, IMSS, aguinaldo y recibos timbrados, revisados antes de pagar.' },
  { icono: UsersRound, titulo: 'Tu gente, en orden', texto: 'Expedientes, permisos, vacaciones y un portal para cada empleado.' },
  { icono: PackageSearch, titulo: 'Inventario sin fugas', texto: 'Conteos por turno que muestran dónde y cuándo falta mercancía.' },
];

export default function Login() {
  const { entrar, aviso } = useAuth();
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      await entrar(correo.trim(), password);
    } catch (err) {
      setError(err.message);
      setPassword('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="login">
      <BotonTema className="login-tema" />
      <section className="login-form">
        <div className="brand"><MarcaNexora /></div>
        <h1>Inicia sesión</h1>
        <p>Usa el correo y la contraseña que te dio Recursos Humanos.</p>

        {aviso && <div className="info-box"><Info /><span>{aviso.texto}</span></div>}

        <form onSubmit={enviar}>
          <label className="field">
            <span>Correo</span>
            <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" autoFocus required />
          </label>
          <CampoPassword label="Contraseña" value={password} onChange={setPassword} />
          {error && <div className="alert-box" role="alert">{error}</div>}
          <button className="btn primary big full" disabled={enviando}>
            {enviando ? <><Girando /> Entrando…</> : <><LogIn /> Entrar</>}
          </button>
        </form>
        <p className="login-pie">¿Olvidaste tu contraseña? Pide a Recursos Humanos que la restablezca desde Usuarios y sesiones.</p>
      </section>

      <section className="login-arte">
        <div className="arte-fondo" aria-hidden="true"><span /><span /><span /></div>
        <div className="arte-contenido">
          <div className="arte-marca">
            <IsotipoNexora size={64} />
            <h2><span>NEXORA</span><span>SYSTEMS RH</span></h2>
          </div>
          <p className="arte-lema">Tu gente, tu nómina y tu inventario en un solo sistema.</p>
          <ul className="arte-pilares">
            {PILARES.map(({ icono: I, titulo, texto }) => (
              <li key={titulo}>
                <span className="pilar-icono"><I aria-hidden="true" /></span>
                <span><strong>{titulo}</strong><small>{texto}</small></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="arte-pie">© {new Date().getFullYear()} Nexora Systems · Hecho en México</p>
      </section>
    </div>
  );
}
