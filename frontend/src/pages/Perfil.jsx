import { useState } from 'react';
import { KeyRound, MonitorSmartphone } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth, ROLES } from '../context/AuthContext.jsx';
import { useAviso, Cargando, ErrorCarga, Girando } from '../components/UI.jsx';
import { CampoPassword, ReglasPassword, reglasPassword } from '../components/CampoPassword.jsx';

const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const Dato = ({ label, children }) => <div className="dato"><span>{label}</span><strong>{children || '—'}</strong></div>;

export default function Perfil() {
  const { usuario, empresas, infoSesion } = useAuth();
  const avisar = useAviso();
  const { datos: me, error, recargar } = useCarga(() => api.me());
  const [f, setF] = useState({ actual: '', nueva: '', repetir: '' });
  const [errorPass, setErrorPass] = useState('');
  const [guardando, setGuardando] = useState(false);
  const valida = f.actual && reglasPassword(f.nueva, usuario.correo).every(([, ok]) => ok) && f.nueva === f.repetir;

  async function cambiar(e) {
    e.preventDefault();
    setErrorPass('');
    setGuardando(true);
    try {
      await api.cambiarPassword(f.actual, f.nueva);
      setF({ actual: '', nueva: '', repetir: '' });
      avisar('Contraseña actualizada');
      recargar();
    } catch (err) {
      setErrorPass(err.message);
    } finally {
      setGuardando(false);
    }
  }

  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  const c = me?.cuenta;
  const iniciales = usuario.nombre.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  return (
    <>
      <header className="page-head">
        <div className="perfil-cab">
          <span className="avatar big">{iniciales}</span>
          <div>
            <h1>{usuario.nombre}</h1>
            <p className="sub">{ROLES[usuario.rol]} · {usuario.correo}</p>
          </div>
        </div>
      </header>

      <div className="grid-2">
        <section className="card">
          <h2>Mi cuenta</h2>
          {!c ? <Cargando /> : (
            <div className="datos">
              <Dato label="Correo">{c.correo}</Dato>
              <Dato label="Rol">{ROLES[c.rol]}</Dato>
              {c.numero_empleado && <Dato label="No. de empleado">{c.numero_empleado}</Dato>}
              {c.puesto && <Dato label="Puesto">{c.puesto}</Dato>}
              <Dato label={usuario.rol === 'SUPER_ADMIN' ? 'Empresas' : 'Empresas asignadas'}>
                {usuario.rol === 'SUPER_ADMIN' ? 'Todas' : empresas.map((e) => e.nombre_comercial).join(', ')}
              </Dato>
              <Dato label="Cuenta creada">{fechaHora(c.creado_en)}</Dato>
              <Dato label="Último cambio de contraseña">{fechaHora(c.password_actualizada_en)}</Dato>
            </div>
          )}
        </section>

        <section className="card">
          <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><MonitorSmartphone size={18} /> Sesión actual</h2>
          {infoSesion && (
            <div className="datos">
              <Dato label="Se cierra por inactividad tras">{infoSesion.inactividad_min} minutos</Dato>
              <Dato label="Vence a más tardar">{fechaHora(infoSesion.expira_en)}</Dato>
            </div>
          )}
          <p className="sub" style={{ marginTop: 14, fontSize: '0.86rem' }}>
            Solo puedes tener una sesión abierta. Si entras desde otro navegador, esta se cerrará.
          </p>
        </section>
      </div>

      <form className="card" onSubmit={cambiar} style={{ marginTop: 18 }}>
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><KeyRound size={18} /> Cambiar contraseña</h2>
        <div className="form-grid">
          <CampoPassword label="Contraseña actual" value={f.actual} onChange={(v) => setF({ ...f, actual: v })} />
          <div>
            <CampoPassword label="Nueva contraseña" value={f.nueva} onChange={(v) => setF({ ...f, nueva: v })} autoComplete="new-password" />
            {f.nueva && <ReglasPassword password={f.nueva} correo={usuario.correo} />}
          </div>
          <div>
            <CampoPassword label="Repite la nueva contraseña" value={f.repetir} onChange={(v) => setF({ ...f, repetir: v })} autoComplete="new-password" />
            {f.repetir && f.nueva !== f.repetir && <small className="hint-danger">Las contraseñas no coinciden</small>}
          </div>
        </div>
        {errorPass && <div className="alert-box top">{errorPass}</div>}
        <div className="actions inline">
          <button className="btn primary" disabled={!valida || guardando}>{guardando && <Girando />}Cambiar contraseña</button>
        </div>
      </form>
    </>
  );
}
