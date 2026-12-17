import { useState } from 'react';
import { Info, LogIn } from 'lucide-react';
import { MarcaNexora } from '../components/MarcaNexora.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { CampoPassword } from '../components/CampoPassword.jsx';
import { Girando } from '../components/UI.jsx';
import BotonTema from '../components/BotonTema.jsx';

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

    </div>
  );
}
