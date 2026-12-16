import { ArrowLeft, Banknote, Check, CircleAlert, Clock3, Eye, FileBadge, FileDown, FileText, House, Pencil, Sparkles, Star, Upload, UserCheck, UserMinus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import { Cargando, ErrorCarga, Girando, Modal, useAviso, useConfirmar } from '../components/UI.jsx';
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

  const [resumen, setResumen] = useState(null);
  const propioId = Number(id) === usuario.id_empleado;

  const cargar = () => api.empleado(id).then(setE).catch((err) => setError(err.message));
  const cargarResumen = () => api.portalResumen(propioId ? undefined : id).then(setResumen).catch(() => setResumen(null));
  useEffect(() => { cargar(); cargarResumen(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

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
            {esPropio && <CambiarFoto idEmpleado={e.id_empleado} onCambio={cargar} texto={e.foto_version ? 'Cambiar foto' : 'Subir foto'} />}
          </div>
        </div>
        <div className="head-actions">
          <Badge>{e.estatus}</Badge>
          {(esPropio || administra) && e.estatus === 'ACTIVO' && <Constancia idEmpleado={e.id_empleado} esPropio={esPropio} />}
          {esEmpleado && <Link to="/permisos" className="btn primary">Solicitar permiso</Link>}
          {administra && e.estatus !== 'BAJA' && <button className="btn" onClick={() => setBaja(true)}><UserMinus /> Dar de baja</button>}
          {administra && e.estatus === 'BAJA' && <Reactivar e={e} onHecho={cargar} />}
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

      {(esStaff || esPropio) && (
        <div className="grid-2">
          {resumen && <Horario horario={resumen.horario} editable={administra} idEmpleado={e.id_empleado} onGuardado={cargarResumen} />}
          <Contacto e={e} editable={esPropio} onGuardado={cargar} />
        </div>
      )}

      <div className="grid-2">
        <section className="card">
          <h2>Asistencias recientes</h2>
          {resumen?.periodo && (
            <p className="contador-periodo">
              En el periodo actual ({fecha(resumen.periodo.inicio)} – {fecha(resumen.periodo.fin)}):{' '}
              <strong>{resumen.periodo.asistencias}</strong> asistencia(s) · <strong>{resumen.periodo.retardos}</strong> retardo(s) · <strong>{resumen.periodo.faltas}</strong> falta(s)
              {resumen.periodo.justificadas > 0 && <> · <strong>{resumen.periodo.justificadas}</strong> justificada(s)</>}
              {resumen.periodo.sin_goce > 0 && <> · <strong>{resumen.periodo.sin_goce}</strong> sin goce</>}
              <span className={`pildora ${resumen.periodo.bono_puntualidad ? 'ok' : 'warn'}`}>
                {resumen.periodo.bono_puntualidad ? 'Con bono de puntualidad' : 'Pierde bono de puntualidad'}
              </span>
            </p>
          )}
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

      {(esStaff || esPropio) && <CreditoInfonavit idEmpleado={e.id_empleado} editable={esStaff} esPropio={esPropio} />}

      {(esStaff || esPropio) && <Expediente idEmpleado={e.id_empleado} puedeMarcar={administra} puedeSubir={esPropio || administra} esPropio={esPropio} empleado={e} onFichaCambio={cargar} />}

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

// Expediente digital con semáforo: verde entregado, ámbar pendiente. El empleado puede subir lo que le falta.
// Campos que se pueden pasar de un documento a la ficha y cómo se comparan
const LEIDOS = [['curp', 'CURP'], ['rfc', 'RFC'], ['nss', 'NSS'], ['codigo_postal', 'C.P.'], ['domicilio', 'Domicilio']];
const normal = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
function diferenciasLeidas(leidos, e) {
  if (!leidos || !e) return [];
  return LEIDOS.filter(([k]) => leidos[k] && normal(leidos[k]) !== normal(e[k])).map(([k, n]) => ({ k, n, v: leidos[k], actual: e[k] }));
}

function Expediente({ idEmpleado, puedeMarcar, puedeSubir, esPropio, empleado, onFichaCambio }) {
  const aviso = useAviso();
  const [docs, setDocs] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [rechazando, setRechazando] = useState(null);
  const [motivo, setMotivo] = useState('');
  const idConsulta = esPropio ? undefined : idEmpleado;
  useEffect(() => { api.expediente(idConsulta).then(setDocs).catch(() => setDocs([])); }, [idConsulta]);
  async function hacer(clave, fn, exito) {
    setOcupado(clave);
    try { await fn(); setDocs(await api.expediente(idConsulta)); if (exito) aviso(exito); } catch (err) { aviso(err.message, 'error'); } finally { setOcupado(''); }
  }
  async function ver(d) {
    setOcupado(`v${d.tipo}`);
    try { const url = await api.archivoDocumento(d.tipo, idConsulta); if (url) window.open(url, '_blank', 'noopener'); } catch (err) { aviso(err.message, 'error'); } finally { setOcupado(''); }
  }
  const subir = (d, texto) => (
    <label className={`btn small ${d.entregado_en ? 'ghost' : ''} ${ocupado === `s${d.tipo}` ? 'deshabilitado' : ''}`}>
      {ocupado === `s${d.tipo}` ? <Girando /> : <Upload />} {ocupado === `s${d.tipo}` ? 'Subiendo…' : texto}
      <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(ev) => {
        const archivo = ev.target.files?.[0]; ev.target.value = '';
        if (archivo && archivo.size > 5 * 1024 * 1024) { aviso('El archivo no puede pesar más de 5 MB', 'error'); return; }
        if (archivo) hacer(`s${d.tipo}`, () => api.subirDocumento(d.tipo, archivo, idConsulta), esPropio ? 'Documento enviado: RH lo revisará' : 'Documento guardado');
      }} />
    </label>
  );
  if (!docs) return <section className="card"><Cargando filas={3} /></section>;
  if (!docs.length) return null;
  const faltan = docs.filter((d) => !d.entregado_en).length;
  const enRevision = docs.filter((d) => d.en_revision).length;
  const pct = Math.round(((docs.length - faltan) / Math.max(docs.length, 1)) * 100);
  return (
    <section className="card expediente">
      <div className="card-head">
        <div>
          <h2>{esPropio ? 'Mi expediente' : 'Documentos del expediente'}</h2>
          <p className="sub">{pct} % completo{faltan ? ` · ${esPropio ? 'te faltan' : 'faltan'} ${faltan}` : ''}{enRevision ? ` · ${enRevision} en revisión de RH` : ''}</p>
        </div>
        <Badge tono={faltan ? 'warn' : 'ok'}>{faltan ? `Faltan ${faltan}` : 'Completo'}</Badge>
      </div>
      <div className="expediente-barra" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <ul className="lista-expediente">
        {docs.map((d) => (
          <li key={d.tipo} className={d.en_revision ? 'revision' : d.entregado_en ? 'hecho' : 'falta'}>
            <button className="check" disabled={!puedeMarcar || d.en_revision || ocupado === d.tipo}
              onClick={() => hacer(d.tipo, () => api.marcarDocumento(idEmpleado, d.tipo, !d.entregado_en))}
              aria-pressed={Boolean(d.entregado_en)} aria-label={`${d.nombre}: ${d.en_revision ? 'en revisión' : d.entregado_en ? 'entregado' : 'pendiente'}`}
              title={puedeMarcar && !d.en_revision ? (d.entregado_en ? 'Marcar como no entregado' : 'Marcar como entregado') : undefined}>
              {ocupado === d.tipo ? <Girando /> : d.en_revision ? <Clock3 /> : d.entregado_en ? <Check /> : <CircleAlert />}
            </button>
            <div className="doc-info">
              <strong>{d.nombre}</strong>
              {puedeMarcar && diferenciasLeidas(d.datos_leidos, empleado).length > 0 && (
                <span className="datos-leidos">
                  <Sparkles aria-hidden="true" /> Leído del documento: {diferenciasLeidas(d.datos_leidos, empleado).map((x) => `${x.n} ${x.v}${x.actual ? ` (en la ficha: ${x.actual})` : ''}`).join(' · ')}
                  <button type="button" className="link-quitar" disabled={!!ocupado}
                    onClick={() => hacer(`a${d.tipo}`, async () => { const r = await api.aplicarDatosDocumento(idEmpleado, d.tipo); aviso(`Ficha actualizada: ${r.aplicados.join(', ')}`); onFichaCambio?.(); })}>Pasar a la ficha</button>
                </span>
              )}
              <small>
                {d.en_revision ? `Enviado el ${fecha(d.entregado_en)} · en revisión de RH`
                  : d.entregado_en ? `Entregado el ${fecha(d.entregado_en)}${d.subido_por_empleado ? ' · subido en línea' : ''}`
                    : d.rechazo ? `Rechazado: ${d.rechazo.motivo}` : 'Pendiente de entregar'}
              </small>
            </div>
            <div className="doc-acciones">
              {d.tiene_archivo && (
                <button type="button" className="btn small ghost" onClick={() => ver(d)} disabled={ocupado === `v${d.tipo}`} title={`Ver ${d.nombre}`} aria-label={`Ver ${d.nombre}`}>
                  {ocupado === `v${d.tipo}` ? <Girando /> : <Eye />} Ver
                </button>
              )}
              {puedeMarcar && d.en_revision && (
                <>
                  <button type="button" className="btn small primary" disabled={!!ocupado} onClick={() => hacer(`r${d.tipo}`, () => api.revisarDocumento(idEmpleado, d.tipo, true), 'Documento validado')}><Check /> Validar</button>
                  <button type="button" className="btn small" disabled={!!ocupado} onClick={() => { setRechazando(d); setMotivo(''); }}>Rechazar</button>
                </>
              )}
              {!d.entregado_en && puedeSubir && subir(d, 'Subir documento')}
              {d.entregado_en && esPropio && !d.en_revision && subir(d, 'Actualizar')}
            </div>
          </li>
        ))}
      </ul>
      {rechazando && (
        <Modal titulo={`Rechazar ${rechazando.nombre.toLowerCase()}`} onCerrar={() => setRechazando(null)}
          pie={<><button className="btn" onClick={() => setRechazando(null)}>Cancelar</button>
            <button className="btn danger" disabled={motivo.trim().length < 3 || !!ocupado}
              onClick={() => hacer(`r${rechazando.tipo}`, () => api.revisarDocumento(idEmpleado, rechazando.tipo, false, motivo), 'Documento rechazado: el empleado verá el motivo').then(() => setRechazando(null))}>Rechazar</button></>}>
          <label className="field"><span>¿Por qué se rechaza? *</span>
            <input value={motivo} maxLength={300} autoFocus onChange={(ev) => setMotivo(ev.target.value)} placeholder='Ej. "El comprobante tiene más de 3 meses"' />
            <small>El empleado lo verá en su expediente para volver a subirlo.</small>
          </label>
        </Modal>
      )}
    </section>
  );
}

// Teléfono, domicilio y contacto de emergencia: los cambia el empleado (RH recibe aviso). CURP, RFC, NSS y sueldo no.
function Contacto({ e, editable, onGuardado }) {
  const aviso = useAviso();
  const CAMPOS = [['telefono', 'Teléfono'], ['domicilio', 'Domicilio'], ['contacto_emergencia_nombre', 'Contacto de emergencia'],
    ['contacto_emergencia_parentesco', 'Parentesco'], ['contacto_emergencia_telefono', 'Teléfono de emergencia']];
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState({});
  const [guardando, setGuardando] = useState(false);
  function abrir() { setF(Object.fromEntries(CAMPOS.map(([k]) => [k, e[k] ?? '']))); setEditando(true); }
  async function guardar() {
    setGuardando(true);
    try {
      const r = await api.actualizarContacto(f);
      aviso(r.cambios ? 'Datos actualizados; RH recibió el aviso del cambio' : 'No hubo cambios');
      setEditando(false); onGuardado();
    } catch (err) { aviso(err.message, 'error'); } finally { setGuardando(false); }
  }
  return (
    <section className="card">
      <div className="card-head">
        <h2>Contacto y emergencias</h2>
        {editable && <button className="btn small" onClick={abrir}><Pencil /> Actualizar</button>}
      </div>
      <div className="datos">
        <Dato label="Teléfono">{e.telefono}</Dato>
        <Dato label="Domicilio">{e.domicilio}</Dato>
        <Dato label="En caso de emergencia avisar a">{e.contacto_emergencia_nombre && `${e.contacto_emergencia_nombre}${e.contacto_emergencia_parentesco ? ` (${e.contacto_emergencia_parentesco})` : ''}`}</Dato>
        <Dato label="Teléfono de emergencia">{e.contacto_emergencia_telefono}</Dato>
      </div>
      {editable && <p className="muted nota">CURP, RFC, NSS y sueldo solo los puede corregir Recursos Humanos.</p>}
      {editando && (
        <Modal titulo="Actualizar mis datos de contacto" onCerrar={() => setEditando(false)}
          pie={<><button className="btn" onClick={() => setEditando(false)}>Cancelar</button><button className="btn primary" disabled={guardando} onClick={guardar}>{guardando && <Girando />} Guardar</button></>}>
          <div className="form-grid">
            {CAMPOS.map(([k, label]) => (
              <label key={k} className="field" style={k === 'domicilio' ? { gridColumn: '1 / -1' } : undefined}><span>{label}</span>
                <input value={f[k]} onChange={(ev) => setF({ ...f, [k]: ev.target.value })} maxLength={k === 'domicilio' ? 250 : 120}
                  inputMode={k.endsWith('telefono') ? 'tel' : undefined} />
              </label>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}

// Crédito INFONAVIT: RH o el contador lo capturan con el aviso de retención; el trabajador ve cuánto se le descuenta
const TIPOS_CREDITO = {
  PORCENTAJE: ['Porcentaje del salario', '% del SBC', 'Ej. 20'],
  CUOTA_FIJA: ['Cuota fija mensual', 'pesos al mes', 'Ej. 1500'],
  VSM: ['Veces salario mínimo (VSM)', 'factor mensual × UMI', 'Ej. 22.5'],
};
function CreditoInfonavit({ idEmpleado, editable, esPropio }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const cargar = () => api.creditoInfonavit(idEmpleado).then(setD).catch(setError);
  useEffect(() => { cargar(); }, [idEmpleado]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorCarga error={error} reintentar={() => { setError(null); cargar(); }} />;
  if (!d) return <section className="card"><Cargando filas={2} /></section>;
  const c = d.activo;
  const valorTexto = (x) => (x.tipo_descuento === 'PORCENTAJE' ? `${Number(x.valor)} % del salario base de cotización`
    : x.tipo_descuento === 'CUOTA_FIJA' ? `${dinero(x.valor)} al mes` : `${Number(x.valor)} VSM al mes`);

  function abrir() {
    setForm(c ? { numero_credito: c.numero_credito, tipo_descuento: c.tipo_descuento, valor: String(Number(c.valor)), fecha_inicio: hoyISO() }
      : { numero_credito: '', tipo_descuento: 'PORCENTAJE', valor: '', fecha_inicio: hoyISO() });
  }
  async function guardar(ev) {
    ev.preventDefault();
    setGuardando(true);
    try { await api.guardarCreditoInfonavit(idEmpleado, form); aviso('Crédito guardado: se descontará desde la siguiente nómina que se calcule'); setForm(null); cargar(); } catch (err) { aviso(err.message, 'error'); } finally { setGuardando(false); }
  }
  async function suspender() {
    const ok = await confirmar({ titulo: 'Suspender descuento INFONAVIT', accion: 'Suspender', peligro: true,
      texto: 'Hazlo solo con el aviso de suspensión del INFONAVIT o cuando el crédito esté liquidado. Desde hoy ya no se descontará en las nóminas que se calculen.' });
    if (!ok) return;
    try { await api.suspenderCreditoInfonavit(idEmpleado, hoyISO()); aviso('Descuento suspendido'); cargar(); } catch (err) { aviso(err.message, 'error'); }
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2><House aria-hidden="true" className="icono-titulo" /> Crédito INFONAVIT</h2>
        {editable && (
          <div className="head-actions">
            {c && <button className="btn small ghost" onClick={suspender}>Suspender</button>}
            <button className="btn small" onClick={abrir}><Pencil /> {c ? 'Cambiar descuento' : 'Registrar crédito'}</button>
          </div>
        )}
      </div>
      {c ? (
        <div className="datos">
          <Dato label="Número de crédito" mono>{c.numero_credito}</Dato>
          <Dato label="Descuento">{valorTexto(c)}</Dato>
          <Dato label="Se descuenta desde">{fecha(c.fecha_inicio)}</Dato>
          <Dato label="Último descuento en nómina">{d.ultimo_descuento ? `${dinero(d.ultimo_descuento.monto)} · ${d.ultimo_descuento.periodo_nombre}` : 'Aún no se descuenta'}</Dato>
        </div>
      ) : (
        <p className="muted">{esPropio ? 'No tienes un crédito INFONAVIT registrado. ' : 'Sin crédito INFONAVIT. '}
          La empresa aporta el 5 % de {esPropio ? 'tu' : 'su'} salario a {esPropio ? 'tu' : 'su'} cuenta de vivienda cada bimestre{esPropio ? '; puedes consultar tu saldo en Mi Cuenta Infonavit.' : '.'}</p>
      )}
      {d.historial.length > 0 && (
        <p className="muted nota">Avisos anteriores: {d.historial.map((h) => `${valorTexto(h)} (hasta ${fecha(h.fecha_fin)})`).join(' · ')}</p>
      )}
      {form && (
        <Modal titulo={c ? 'Cambiar descuento INFONAVIT' : 'Registrar crédito INFONAVIT'} onCerrar={() => setForm(null)}
          pie={<><button className="btn" onClick={() => setForm(null)}>Cancelar</button><button className="btn primary" form="form-infonavit" disabled={guardando}>{guardando && <Girando />} Guardar</button></>}>
          <form id="form-infonavit" className="form-grid" onSubmit={guardar}>
            <label className="field"><span>Número de crédito</span>
              <input value={form.numero_credito} maxLength={10} inputMode="numeric" required placeholder="10 dígitos"
                onChange={(ev) => setForm({ ...form, numero_credito: ev.target.value.replace(/\D/g, '') })} />
            </label>
            <label className="field"><span>Tipo de descuento (viene en el aviso de retención)</span>
              <select value={form.tipo_descuento} onChange={(ev) => setForm({ ...form, tipo_descuento: ev.target.value })}>
                {Object.entries(TIPOS_CREDITO).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </label>
            <label className="field"><span>Valor ({TIPOS_CREDITO[form.tipo_descuento][1]})</span>
              <input type="number" step="0.0001" min="0.0001" required value={form.valor} placeholder={TIPOS_CREDITO[form.tipo_descuento][2]}
                onChange={(ev) => setForm({ ...form, valor: ev.target.value })} />
            </label>
            <label className="field"><span>Descontar desde</span>
              <input type="date" required value={form.fecha_inicio} onChange={(ev) => setForm({ ...form, fecha_inicio: ev.target.value })} />
            </label>
          </form>
          {c && <p className="muted nota">El aviso anterior deja de aplicarse un día antes de esta fecha.</p>}
        </Modal>
      )}
    </section>
  );
}

// Horario semanal (RH lo edita) y resumen de incidencias del periodo de pago
function Horario({ horario, editable, idEmpleado, onGuardado }) {
  const aviso = useAviso();
  const [editando, setEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    try { await api.guardarHorario(idEmpleado, editando); aviso('Horario guardado'); setEditando(null); onGuardado(); } catch (err) { aviso(err.message, 'error'); } finally { setGuardando(false); }
  }
  return (
    <section className="card">
      <div className="card-head">
        <h2>Horario</h2>
        {editable && <button className="btn small" onClick={() => setEditando(horario.semana.map((d) => ({ ...d, entrada: d.entrada ?? '09:00', salida: d.salida ?? '18:00' })))}><Pencil /> Editar</button>}
      </div>
      {!horario.definido ? <p className="muted">Sin horario asignado.</p> : (
        <ol className="semana">
          {horario.semana.map((d) => (
            <li key={d.dia} className={`${d.dia === horario.hoy.dia ? 'hoy' : ''} ${d.descanso ? 'descanso' : ''}`}>
              <span>{d.nombre.slice(0, 3)}</span><strong>{d.descanso ? 'Descanso' : `${d.entrada}–${d.salida}`}</strong>
            </li>
          ))}
        </ol>
      )}
      {editando && (
        <Modal titulo="Editar horario semanal" onCerrar={() => setEditando(null)}
          pie={<><button className="btn" onClick={() => setEditando(null)}>Cancelar</button><button className="btn primary" disabled={guardando} onClick={guardar}>{guardando && <Girando />} Guardar</button></>}>
          <table className="compact editor-horario">
            <tbody>
              {editando.map((d, i) => (
                <tr key={d.dia}>
                  <td>{d.nombre}</td>
                  <td><label className="mini-check"><input type="checkbox" checked={d.descanso} onChange={(ev) => setEditando(editando.map((x, j) => (j === i ? { ...x, descanso: ev.target.checked } : x)))} /> Descanso</label></td>
                  <td><input type="time" value={d.entrada} disabled={d.descanso} onChange={(ev) => setEditando(editando.map((x, j) => (j === i ? { ...x, entrada: ev.target.value } : x)))} aria-label={`Entrada ${d.nombre}`} /></td>
                  <td><input type="time" value={d.salida} disabled={d.descanso} onChange={(ev) => setEditando(editando.map((x, j) => (j === i ? { ...x, salida: ev.target.value } : x)))} aria-label={`Salida ${d.nombre}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}
    </section>
  );
}

// Reingreso: vuelve a ACTIVO y reactiva su cuenta del portal
function Reactivar({ e, onHecho }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = useState(false);
  async function reactivar() {
    const ok = await confirmar({ titulo: 'Reactivar empleado', accion: 'Reactivar',
      texto: `${nombreCompleto(e)} volverá a estar activo, entrará en las siguientes nóminas y podrá iniciar sesión otra vez. Revisa que su contrato siga vigente.` });
    if (!ok) return;
    setOcupado(true);
    try { await api.reactivarEmpleado(e.id_empleado); aviso('Empleado reactivado'); onHecho(); } catch (err) { aviso(err.message, 'error'); } finally { setOcupado(false); }
  }
  return <button className="btn primary" disabled={ocupado} onClick={reactivar}>{ocupado ? <Girando /> : <UserCheck />} Reactivar</button>;
}

function Constancia({ idEmpleado, esPropio }) {
  const aviso = useAviso();
  const [abierto, setAbierto] = useState(false);
  const [conSueldo, setConSueldo] = useState(false);
  const [bajando, setBajando] = useState(false);
  async function bajar() {
    setBajando(true);
    try { await api.constanciaLaboral(esPropio ? undefined : idEmpleado, conSueldo); setAbierto(false); } catch (e) { aviso(e.message, 'error'); } finally { setBajando(false); }
  }
  return (
    <>
      <button className="btn" onClick={() => setAbierto(true)}><FileBadge /> Constancia laboral</button>
      {abierto && (
        <Modal titulo="Descargar constancia laboral" onCerrar={() => setAbierto(false)}
          pie={<><button className="btn" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn primary" disabled={bajando} onClick={bajar}>{bajando ? <Girando /> : <FileDown />} Descargar PDF</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>Sale con el membrete de la empresa, folio y sello digital de verificación. Sirve para guarderías, créditos, visas o trámites bancarios.</p>
          <div className="opciones-goce">
            <button type="button" className={!conSueldo ? 'activa' : ''} onClick={() => setConSueldo(false)}><FileBadge /><strong>Sin sueldo</strong><small>Solo antigüedad y puesto.</small></button>
            <button type="button" className={conSueldo ? 'activa' : ''} onClick={() => setConSueldo(true)}><Banknote /><strong>Con sueldo</strong><small>Incluye salario diario y mensual aproximado.</small></button>
          </div>
        </Modal>
      )}
    </>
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