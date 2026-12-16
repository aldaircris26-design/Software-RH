import { ArrowLeft, Check, FileText, Star, UserMinus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import { Cargando, ErrorCarga, Girando, Modal, useAviso } from '../components/UI.jsx';
import { nombreCompleto, fecha, dinero, hoyISO } from '../utils.js';
import { AvatarEmpleado, CambiarFoto } from '../components/Foto.jsx';
import Credencial from '../components/Credencial.jsx';
import { TIPOS as TIPOS_PERMISO } from '../components/Solicitudes.jsx';

const Dato = ({ label, children, mono }) => (
  <div className="dato">
    <span>{label}</span>
    <strong className={mono ? 'mono' : ''}>{children ?? '—'}</strong>
  </div>
);

export default function EmpleadoFicha() {
  const { id } = useParams();
  const { state } = useLocation();
  const { usuario } = useAuth();
  const esEmpleado = usuario.rol === 'EMPLEADO';
  const esStaff = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'].includes(usuario.rol);
  const administra = ['SUPER_ADMIN', 'ADMIN_EMPRESA'].includes(usuario.rol);
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  const [baja, setBaja] = useState(false);

  const cargar = () => api.empleado(id).then(setE).catch((err) => setError(err.message));
  useEffect(() => { cargar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorCarga error={error} />;
  if (!e) return <section className="card"><Cargando filas={6} /></section>;

  const c = e.contrato;
  const esPropio = usuario.id_empleado === e.id_empleado;

  return (
    <>
      {!esEmpleado && <Link to="/empleados" className="back"><ArrowLeft aria-hidden="true" /> Empleados</Link>}
      {state?.creado && <div className="ok-box">Empleado y contrato registrados.</div>}

      <header className="page-head">
        <div className="person big">
          <AvatarEmpleado id={e.id_empleado} version={e.foto_version} persona={e} />
          <div>
            <h1>{nombreCompleto(e)}</h1>
            <p className="sub">{e.puesto} · {e.departamento} · {e.empresa}</p>
            {(esPropio || administra) && <CambiarFoto idEmpleado={e.id_empleado} onCambio={cargar} texto={e.foto_version ? 'Cambiar foto' : 'Subir foto'} />}
          </div>
        </div>
        <div className="head-actions">
          <Badge>{e.estatus}</Badge>
          {esEmpleado && <Link to="/permisos" className="btn primary">Solicitar permiso</Link>}
          {administra && e.estatus !== 'BAJA' && <button className="btn" onClick={() => setBaja(true)}><UserMinus /> Dar de baja</button>}
        </div>
      </header>

      {e.estatus === 'BAJA' && e.fecha_baja && (
        <div className="info-box">Baja el {fecha(e.fecha_baja)}{e.motivo_baja && ` · ${MOTIVOS[e.motivo_baja] ?? e.motivo_baja}`}{e.nota_baja && ` · ${e.nota_baja}`}</div>
      )}

      <Credencial e={e} />

      {c?.vencido && (
        <div className="alert-box">
          El contrato de {c.tipo_contrato.toLowerCase()} venció el {fecha(c.fecha_fin)} y el empleado sigue como {e.estatus}.
          Hay que renovarlo o registrar la baja.
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>Datos laborales</h2>
          <div className="datos">
            <Dato label="Puesto">{e.puesto}</Dato>
            <Dato label="Departamento">{e.departamento}</Dato>
            <Dato label="Empresa">{e.empresa}</Dato>
            <Dato label="Sucursal">{e.sucursal ?? 'Sin sucursal'}</Dato>
            <Dato label="No. de empleado" mono>{e.numero_empleado}</Dato>
            <Dato label="Fecha de ingreso">{fecha(e.fecha_ingreso)}</Dato>
            <Dato label="Antigüedad">{antiguedad(e.fecha_ingreso, e.fecha_baja)}</Dato>
            <Dato label="Correo">{e.correo_institucional}</Dato>
          </div>
        </section>

        <div className="columna">
        <section className="card">
          <h2>Datos personales</h2>
          <div className="datos">
            <Dato label="CURP" mono>{e.curp}</Dato>
            <Dato label="RFC" mono>{e.rfc}</Dato>
            <Dato label="NSS" mono>{e.nss}</Dato>
          </div>
        </section>

        <section className="card">
          <h2>Contrato vigente</h2>
          {c ? (
            <div className="datos">
              <Dato label="Tipo">{{ INDETERMINADO: 'Indeterminado', DETERMINADO: 'Determinado', PRUEBA: 'Periodo de prueba' }[c.tipo_contrato] ?? c.tipo_contrato}</Dato>
              <Dato label="Vigencia">{fecha(c.fecha_inicio)} – {c.fecha_fin ? fecha(c.fecha_fin) : 'Indefinida'}</Dato>
              <Dato label="Salario diario">{dinero(c.salario_diario)}</Dato>
              <Dato label="Salario diario integrado">{dinero(c.salario_diario_integrado)}</Dato>
              <Dato label="Salario base del puesto (mensual)">{dinero(e.salario_base_mensual)}</Dato>
            </div>
          ) : <p className="sub">Sin contrato registrado.</p>}
        </section>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Asistencias recientes</h2>
          <div className="table-wrap"><table className="compact">
            <thead><tr><th>Fecha</th><th>Entrada</th><th>Salida</th><th>Estatus</th></tr></thead>
            <tbody>
              {e.asistencias.map((a) => (
                <tr key={a.id_asistencia}>
                  <td>{fecha(a.fecha)}</td>
                  <td className="mono">{a.hora_entrada?.slice(0, 5) ?? '—'}</td>
                  <td className="mono">{a.hora_salida?.slice(0, 5) ?? '—'}</td>
                  <td><Badge>{a.estatus}</Badge></td>
                </tr>
              ))}
              {!e.asistencias.length && <tr><td colSpan="4" className="empty">Sin registros.</td></tr>}
            </tbody>
          </table></div>
        </section>

        <section className="card">
          <h2>Permisos e incapacidades</h2>
          <div className="table-wrap"><table className="compact">
            <thead><tr><th>Tipo</th><th>Del</th><th>Al</th><th>Estado</th></tr></thead>
            <tbody>
              {e.permisos.map((p) => (
                <tr key={p.id_solicitud}>
                  <td>{TIPOS_PERMISO[p.tipo] ?? p.tipo}</td>
                  <td>{fecha(p.fecha_inicio)}</td>
                  <td>{fecha(p.fecha_fin)}</td>
                  <td><Badge>{p.estado_aprobacion}</Badge></td>
                </tr>
              ))}
              {!e.permisos.length && <tr><td colSpan="4" className="empty">Sin solicitudes.</td></tr>}
            </tbody>
          </table></div>
        </section>
      </div>

      {esStaff && <ChecklistDocumentos idEmpleado={e.id_empleado} editable={administra} />}

      {(e.expedientes_digitales?.length > 0 || e.evaluaciones_desempeno?.length > 0) && (
        <div className="grid-2">
          <DocumentosJsonb titulo="Expediente digital" icono={FileText} docs={e.expedientes_digitales} vacio="Sin documentos en el expediente." />
          <DocumentosJsonb titulo="Evaluaciones de desempeño" icono={Star} docs={e.evaluaciones_desempeno} vacio="Sin evaluaciones registradas." />
        </div>
      )}

      {baja && <DarDeBaja empleado={e} onCerrar={() => setBaja(false)} onHecho={() => { setBaja(false); cargar(); }} />}
    </>
  );
}

// "2 años y 3 meses" desde la fecha de ingreso (hasta la baja, si ya salió)
function antiguedad(ingreso, baja) {
  if (!ingreso) return null;
  const a = new Date(`${String(ingreso).slice(0, 10)}T12:00:00`);
  const b = baja ? new Date(`${String(baja).slice(0, 10)}T12:00:00`) : new Date();
  let meses = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) meses -= 1;
  if (meses < 1) return 'Menos de un mes';
  const anios = Math.floor(meses / 12); const resto = meses % 12;
  const txt = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  return [anios && txt(anios, 'año', 'años'), resto && txt(resto, 'mes', 'meses')].filter(Boolean).join(' y ');
}

const MOTIVOS = { RENUNCIA: 'Renuncia voluntaria', FIN_CONTRATO: 'Fin de contrato', DESPIDO_JUSTIFICADO: 'Despido justificado', DESPIDO_INJUSTIFICADO: 'Despido injustificado' };

// Documentos obligatorios del expediente (se marcan como entregados)
function ChecklistDocumentos({ idEmpleado, editable }) {
  const aviso = useAviso();
  const [docs, setDocs] = useState(null);
  const [guardando, setGuardando] = useState('');
  useEffect(() => { api.documentosEmpleado(idEmpleado).then(setDocs).catch(() => setDocs([])); }, [idEmpleado]);
  async function marcar(d) {
    setGuardando(d.tipo);
    try {
      await api.marcarDocumento(idEmpleado, d.tipo, !d.entregado_en);
      setDocs(await api.documentosEmpleado(idEmpleado));
    } catch (err) { aviso(err.message, 'error'); } finally { setGuardando(''); }
  }
  if (!docs) return <section className="card"><Cargando filas={3} /></section>;
  const faltan = docs.filter((d) => !d.entregado_en).length;
  return (
    <section className="card">
      <div className="card-head">
        <h2>Documentos del expediente</h2>
        <Badge tono={faltan ? 'warn' : 'ok'}>{faltan ? `Faltan ${faltan}` : 'Completo'}</Badge>
      </div>
      <ul className="checklist">
        {docs.map((d) => (
          <li key={d.tipo} className={d.entregado_en ? 'hecho' : ''}>
            <button className="check" disabled={!editable || guardando === d.tipo} onClick={() => marcar(d)}
              aria-pressed={Boolean(d.entregado_en)} aria-label={`${d.nombre}: ${d.entregado_en ? 'entregado' : 'pendiente'}`}>
              {guardando === d.tipo ? <Girando /> : d.entregado_en && <Check />}
            </button>
            <span>{d.nombre}</span>
            <small className="muted">{d.entregado_en ? `Entregado el ${fecha(d.entregado_en)}` : 'Pendiente'}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Baja con cálculo del finiquito y lista de pendientes
function DarDeBaja({ empleado, onCerrar, onHecho }) {
  const aviso = useAviso();
  const [f, setF] = useState({ motivo: 'RENUNCIA', fecha_baja: hoyISO(), nota: '' });
  const [previa, setPrevia] = useState(null);
  const [errorPrevia, setErrorPrevia] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    setPrevia(null);
    api.previaBaja(empleado.id_empleado, { motivo: f.motivo, fecha_baja: f.fecha_baja })
      .then((p) => { setPrevia(p); setErrorPrevia(''); }).catch((err) => setErrorPrevia(err.message));
  }, [empleado.id_empleado, f.motivo, f.fecha_baja]);
  async function confirmar() {
    setGuardando(true);
    try { await api.darDeBaja(empleado.id_empleado, f); aviso('Baja registrada; su acceso al sistema quedó desactivado'); onHecho(); } catch (err) { aviso(err.message, 'error'); setGuardando(false); }
  }
  return (
    <Modal titulo={`Dar de baja a ${nombreCompleto(empleado)}`} onCerrar={onCerrar} ancho
      pie={<><button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className="btn danger" onClick={confirmar} disabled={guardando || !previa}>{guardando && <Girando />} Registrar baja</button></>}>
      <div className="form-grid">
        <label className="field"><span>Motivo</span>
          <select value={f.motivo} onChange={(ev) => setF({ ...f, motivo: ev.target.value })}>
            {Object.entries(previa?.motivos ?? MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field"><span>Último día laborado</span>
          <input type="date" value={f.fecha_baja} onChange={(ev) => setF({ ...f, fecha_baja: ev.target.value })} />
        </label>
      </div>
      <label className="field" style={{ marginTop: 14 }}><span>Nota interna</span>
        <input value={f.nota} onChange={(ev) => setF({ ...f, nota: ev.target.value })} placeholder="Opcional" />
      </label>

      {errorPrevia ? <div className="alert-box top">{errorPrevia}</div> : !previa ? <Cargando filas={3} /> : (
        <div className="finiquito">
          <h3>{f.motivo === 'DESPIDO_INJUSTIFICADO' ? 'Liquidación estimada' : 'Finiquito estimado'}</h3>
          <table className="compact">
            <tbody>
              {previa.conceptos.map((c) => (
                <tr key={c.concepto}><td>{c.concepto}</td><td className="num">{dinero(c.monto)}</td></tr>
              ))}
              {previa.saldo_prestamo > 0 && <tr><td>Saldo de préstamo por descontar</td><td className="num">−{dinero(previa.saldo_prestamo)}</td></tr>}
              <tr className="total"><td>Total</td><td className="num">{dinero(previa.total)}</td></tr>
            </tbody>
          </table>
          <small className="muted block">{previa.nota}</small>
          <h3>Pendientes</h3>
          <ul className="pendientes">{previa.pendientes.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
    </Modal>
  );
}

// Registros flexibles almacenados en columnas JSONB de PostgreSQL
const OCULTOS = new Set(['_id', 'id', 'id_empleado', 'id_empresa', '__v']);
const TITULOS = ['titulo', 'nombre', 'tipo', 'tipo_documento', 'periodo', 'documento'];
const FECHAS = ['fecha', 'fecha_carga', 'fecha_evaluacion', 'creado_en', 'fecha_creacion'];
const legible = (k) => k.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const valor = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v));

function DocumentosJsonb({ titulo, icono: Icono, docs = [], vacio }) {
  return (
    <section className="card">
      <h2>{titulo}</h2>
      {!docs.length ? <p className="sub">{vacio}</p> : (
        <div className="doc-lista">
          {docs.map((d, i) => {
            const t = TITULOS.find((k) => d[k]);
            const f = FECHAS.find((k) => d[k]);
            const resto = Object.entries(d).filter(([k, v]) => !OCULTOS.has(k) && k !== t && k !== f && v !== null && v !== '');
            return (
              <div key={d.id ?? d._id ?? i} className="doc-item">
                <Icono />
                <div>
                  <strong>{t ? valor(d[t]) : `Registro ${i + 1}`}</strong>
                  {f && <small className="block">{fecha(String(d[f]).slice(0, 10))}</small>}
                  {resto.slice(0, 4).map(([k, v]) => <small key={k} className="block">{legible(k)}: {valor(v)}</small>)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}