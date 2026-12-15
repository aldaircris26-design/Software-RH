import { useState } from 'react';
import { LogIn, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { CampoPassword } from '../components/CampoPassword.jsx';
import { Girando } from '../components/UI.jsx';
import BotonTema from '../components/BotonTema.jsx';

// Una corrida de auditoría de ejemplo, línea por línea: la pieza memorable del inicio de sesión
const LINEAS = [
  <><span className="yo">contador@despacho</span> $ auditar nomina --periodo "1a quincena octubre"</>,
  <>Revisando 8 recibos de Nexos Agro…</>,
  <><span className="ok">✓</span> Sueldos contra contratos vigentes <span className="ok">8/8</span></>,
  <><span className="ok">✓</span> Deducciones de ISR e IMSS dentro de rango</>,
  <><span className="warn">!</span> Bono de puntualidad con 5 retardos en el periodo</>,
  <><span className="mal">✗</span> Contrato vencido el 30/09 con pago en esta nómina</>,
  <><span className="ia">IA</span>  El empleado 0142 cobra bono aunque llegó tarde 5 días;</>,
  <>    revisa si aplica antes de pagar.</>,
  <>Resultado: <span className="warn">2 alertas</span>, pago <span className="mal">bloqueado</span> hasta revisarlas.</>,
];

function TerminalAuditoria() {
  return (
    <div className="terminal" aria-hidden="true">
      <div className="terminal-cab"><i /><i /><i /><span>auditoría de nómina</span></div>
      <div className="terminal-cuerpo">
        {LINEAS.map((l, i) => (
          <div key={i} className="t-linea" style={{ animationDelay: `${0.35 + i * (i === 0 ? 0 : 0.38)}s` }}>{l}</div>
        ))}
        <div className="t-linea" style={{ animationDelay: `${0.35 + LINEAS.length * 0.38}s` }}>
          <span className="yo">contador@despacho</span> $ <span className="t-cursor" />
        </div>
      </div>
    </div>
  );
}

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
        <div className="brand">
          <span className="brand-mark">RH</span>
          <div>
            <strong>AdminRHN</strong>
            <small>Nómina y RRHH multiempresa</small>
          </div>
        </div>
        <h1>Inicia sesión</h1>
        <p>Usa el correo y la contraseña que te dio el administrador del despacho.</p>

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
        <p className="login-pie">¿Olvidaste tu contraseña? Pide al administrador del despacho que la restablezca desde Usuarios y sesiones.</p>
      </section>

      <section className="login-arte">
        <h2>Cada nómina se revisa antes de pagarse.</h2>
        <p>Asistencias, permisos y recibos de todas tus empresas cliente en un solo lugar. Las reglas revisan cada recibo y la IA explica lo que no cuadra.</p>
        <TerminalAuditoria />
      </section>
    </div>
  );
}
