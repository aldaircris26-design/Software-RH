import { useRef, useState } from 'react';
import { Ban, CalendarCheck, Check, Paperclip, Send, X, Wallet, WalletMinimal } from 'lucide-react';
import { api } from '../services/api.js';
import { fecha, hoyISO } from '../utils.js';
import Badge from './Badge.jsx';
import { Girando, Modal, useAviso, useConfirmar } from './UI.jsx';

// Lo que el empleado puede pedir; con o sin goce lo decide RH al aprobar un permiso
export const TIPOS_PEDIR = { VACACIONES: 'Vacaciones', INCAPACIDAD: 'Incapacidad', PERMISO: 'Permiso personal / ausencia' };
export const TIPOS = { ...TIPOS_PEDIR, PERMISO: 'Permiso', PERMISO_GOCE: 'Permiso con goce de sueldo', PERMISO_SIN_GOCE: 'Permiso sin goce de sueldo' };
const NIVEL = { ok: 'ok', revisar: 'warn', no: 'danger' };
const AYUDA_MOTIVO = {
  VACACIONES: 'Opcional. Ej. "Viaje familiar"',
  INCAPACIDAD: 'Ej. "Incapacidad por enfermedad general, folio IMSS…"',
  PERMISO: 'Ej. "Cita médica en el IMSS", "Trámite escolar"',
};

// Lunes a viernes, mismo criterio que el servidor
export function diasHabiles(inicio, fin) {
  if (!inicio || !fin || fin < inicio) return 0;
  let n = 0;
  const d = new Date(`${inicio}T12:00:00`); const f = new Date(`${fin}T12:00:00`);
  while (d <= f) { if (d.getDay() !== 0 && d.getDay() !== 6) n += 1; d.setDate(d.getDate() + 1); }
  return n;
}

export const libresDe = (saldo) => (saldo ? Math.max(saldo.correspondientes - saldo.usados - saldo.pendientes, 0) : 0);

// Saldo de vacaciones siempre visible arriba del formulario
export function SaldoBadge({ saldo }) {
  if (!saldo) return null;
  const libres = libresDe(saldo);
  return (
    <div className="saldo-badge">
      <CalendarCheck aria-hidden="true" />
      <span>
        Saldo disponible: <strong>{libres} {libres === 1 ? 'día' : 'días'} de vacaciones</strong>
        <small className="block">
          Antigüedad: {saldo.anios} {saldo.anios === 1 ? 'año' : 'años'} · le corresponden {saldo.correspondientes}
          {saldo.usados ? ` · usados ${saldo.usados}` : ''}{saldo.pendientes ? ` · por aprobar ${saldo.pendientes}` : ''}
        </small>
      </span>
    </div>
  );
}

// Formulario de solicitud; `encabezado` permite a RH elegir empresa y empleado
export function FormSolicitud({ idEmpleado, saldo, onEnviada, encabezado, titulo = 'Nueva solicitud' }) {
  const aviso = useAviso();
  const archivoRef = useRef(null);
  const [f, setF] = useState({ tipo: 'VACACIONES', fecha_inicio: '', fecha_fin: '', motivo: '' });
  const [evidencia, setEvidencia] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value,
    ...(k === 'fecha_inicio' && x.fecha_fin && x.fecha_fin < e.target.value ? { fecha_fin: e.target.value } : {}) }));

  const hoy = hoyISO();
  const dias = diasHabiles(f.fecha_inicio, f.fecha_fin);
  const libres = libresDe(saldo);
  const pasada = f.tipo !== 'INCAPACIDAD' && f.fecha_inicio && f.fecha_inicio < hoy;
  const excede = f.tipo === 'VACACIONES' && dias > libres;
  const sinMotivo = f.tipo === 'PERMISO' && f.motivo.trim().length < 3;
  const sinCertificado = f.tipo === 'INCAPACIDAD' && !evidencia;
  const fechasListas = f.fecha_inicio && f.fecha_fin;
  const problema = !idEmpleado ? 'Elige al empleado.'
    : pasada ? 'No se pueden pedir días que ya pasaron (solo una incapacidad).'
      : fechasListas && !dias ? 'Las fechas no incluyen días hábiles.'
        : excede ? `Excedes tu saldo disponible por ${dias - libres} ${dias - libres === 1 ? 'día' : 'días'}: pides ${dias} y tienes ${libres}.`
          : sinMotivo ? 'Escribe el motivo del permiso.'
            : sinCertificado ? 'Adjunta el certificado de incapacidad del IMSS.' : null;

  async function enviar(e) {
    e.preventDefault();
    if (problema || !dias) return;
    setEnviando(true);
    try {
      await api.crearPermiso({ ...f, id_empleado: Number(idEmpleado), motivo: f.motivo.trim() }, evidencia);
      aviso(`Solicitud enviada: ${TIPOS_PEDIR[f.tipo].toLowerCase()}, ${dias} día(s). Te avisaremos cuando se revise.`);
      setF({ tipo: f.tipo, fecha_inicio: '', fecha_fin: '', motivo: '' });
      setEvidencia(null);
      if (archivoRef.current) archivoRef.current.value = '';
      onEnviada?.();
    } catch (err) { aviso(err.message, 'error'); } finally { setEnviando(false); }
  }

  return (
    <form className="card form-solicitud" onSubmit={enviar}>
      <h2>{titulo}</h2>
      <SaldoBadge saldo={saldo} />
      <div className="form-grid">
        {encabezado}
        <label className="field"><span>Tipo</span>
          <select value={f.tipo} onChange={set('tipo')}>{Object.entries(TIPOS_PEDIR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field"><span>Del</span>
          <input type="date" value={f.fecha_inicio} min={f.tipo === 'INCAPACIDAD' ? undefined : hoy} onChange={set('fecha_inicio')} required />
        </label>
        <label className="field"><span>Al</span>
          <input type="date" value={f.fecha_fin} min={f.fecha_inicio || (f.tipo === 'INCAPACIDAD' ? undefined : hoy)} onChange={set('fecha_fin')} required />
        </label>
      </div>

      <div className={`total-dias ${problema && fechasListas ? 'mal' : ''}`} aria-live="polite">
        Total a solicitar: <strong>{dias} {dias === 1 ? 'día hábil' : 'días hábiles'}</strong>
        {f.tipo === 'VACACIONES' && saldo && dias > 0 && !excede && <span> · te quedarían {libres - dias}</span>}
        {problema && !excede && (fechasListas || problema.startsWith('Elige') || sinMotivo) && <span className="motivo-bloqueo"> · {problema}</span>}
      </div>
      {excede && fechasListas && <div className="alerta-saldo" role="alert">{problema}</div>}

      <div className="form-grid dos">
        <label className="field"><span>Motivo{f.tipo === 'PERMISO' ? ' *' : ''}</span>
          <input value={f.motivo} maxLength={200} onChange={set('motivo')} placeholder={AYUDA_MOTIVO[f.tipo]} required={f.tipo === 'PERMISO'} />
        </label>
        <div className="field"><span>{f.tipo === 'INCAPACIDAD' ? 'Justificante médico: certificado de incapacidad IMSS (obligatorio)' : 'Justificante (opcional)'}</span>
          <label className={`btn archivo ${sinCertificado ? 'requerido' : ''}`}>
            <Paperclip /> {evidencia ? evidencia.name : 'Adjuntar PDF o foto'}
            <input ref={archivoRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden
              onChange={(e) => {
                const a = e.target.files?.[0] ?? null;
                if (a && a.size > 5 * 1024 * 1024) { aviso('El justificante no puede pesar más de 5 MB', 'error'); e.target.value = ''; return; }
                setEvidencia(a);
              }} />
          </label>
          {sinCertificado && <small className="aviso-campo">Sin el certificado, nómina no puede justificar la falta ante el IMSS.</small>}
          {evidencia && <button type="button" className="link-quitar" onClick={() => { setEvidencia(null); if (archivoRef.current) archivoRef.current.value = ''; }}>Quitar archivo</button>}
        </div>
      </div>

      <div className="actions inline">
        <button className="btn primary" disabled={enviando || !!problema || !dias}>{enviando ? <Girando /> : <Send />} Enviar solicitud</button>
      </div>
    </form>
  );
}

// Nota visible para el empleado sobre cómo se resolvió
function notaResolucion(p) {
  if (p.estado_aprobacion === 'RECHAZADO') return { tono: 'danger', texto: p.comentario_admin ? `Motivo del rechazo: ${p.comentario_admin}` : 'Solicitud rechazada' };
  if (p.estado_aprobacion !== 'APROBADO') return null;
  const goce = p.tipo === 'PERMISO_GOCE' ? 'Aprobado con goce de sueldo' : p.tipo === 'PERMISO_SIN_GOCE' ? 'Aprobado sin goce de sueldo: ese día se descuenta en tu nómina' : null;
  const partes = [goce, p.comentario_admin && `Comentario: ${p.comentario_admin}`].filter(Boolean);
  return partes.length ? { tono: p.tipo === 'PERMISO_SIN_GOCE' ? 'warn' : 'ok', texto: partes.join(' · ') } : null;
}

export function TarjetaSolicitud({ p, verEmpleado, verEvaluacion, puedeResolver, onResolver, puedeCancelar, onCancelada }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [abriendo, setAbriendo] = useState(false);
  async function cancelar() {
    const ok = await confirmar({ titulo: 'Cancelar solicitud', accion: 'Cancelar solicitud', peligro: true,
      texto: `Se cancelará tu solicitud de ${(TIPOS[p.tipo] ?? p.tipo).toLowerCase()} del ${fecha(p.fecha_inicio)} al ${fecha(p.fecha_fin)}. Ya no aparecerá como pendiente de revisar.` });
    if (!ok) return;
    try { await api.cancelarPermiso(p.id_solicitud); aviso('Solicitud cancelada'); onCancelada?.(); } catch (e) { aviso(e.message, 'error'); }
  }
  const nota = notaResolucion(p);
  async function verJustificante() {
    setAbriendo(true);
    try {
      const url = await api.evidenciaPermiso(p.id_solicitud);
      if (url) window.open(url, '_blank', 'noopener');
    } catch (e) { aviso(e.message, 'error'); } finally { setAbriendo(false); }
  }
  return (
    <article className="solicitud">
      <div className="solicitud-main">
        <div className="solicitud-titulo">
          <strong>{TIPOS[p.tipo] ?? p.tipo}</strong>
          <Badge>{p.estado_aprobacion}</Badge>
        </div>
        {verEmpleado && <span className="solicitud-quien">{p.nombres} {p.primer_apellido} · {p.empresa} · {p.departamento}</span>}
        <span className="fechas">
          {fecha(p.fecha_inicio)}{p.fecha_fin !== p.fecha_inicio && ` – ${fecha(p.fecha_fin)}`}
          <span className="muted"> · {p.dias_habiles} {Number(p.dias_habiles) === 1 ? 'día hábil' : 'días hábiles'}</span>
        </span>
      </div>
      {(p.motivo || p.evidencia_nombre) && (
        <div className="solicitud-detalle">
          {p.motivo && <span><span className="muted">Motivo:</span> {p.motivo}</span>}
          {p.evidencia_nombre && (
            <button type="button" className="btn small ghost" onClick={verJustificante} disabled={abriendo}>
              {abriendo ? <Girando /> : <Paperclip />} Ver justificante
            </button>
          )}
        </div>
      )}
      {nota && <div className={`nota-rh ${nota.tono}`}>{nota.texto}</div>}
      {verEvaluacion && p.evaluacion && (
        <div className={`evaluacion ${NIVEL[p.evaluacion.nivel]}`}>
          <strong>{p.evaluacion.titulo}</strong>
          <ul>{p.evaluacion.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {puedeCancelar && p.estado_aprobacion === 'PENDIENTE' && (
        <div className="solicitud-cancelar">
          <span className="muted">Aún no se revisa.</span>
          <button type="button" className="btn small ghost" onClick={cancelar}><Ban /> Cancelar solicitud</button>
        </div>
      )}
      {puedeResolver && p.estado_aprobacion === 'PENDIENTE' && (
        <div className="actions inline">
          <button className="btn small" onClick={() => onResolver(p, 'RECHAZADO')}><X /> Rechazar</button>
          <button className="btn small primary" onClick={() => onResolver(p, 'APROBADO')}><Check /> Aprobar</button>
        </div>
      )}
    </article>
  );
}

// Ventana para aprobar o rechazar; un permiso se aprueba con o sin goce de sueldo
export function ResolverSolicitud({ solicitud: p, decision, onCerrar, onHecho }) {
  const aviso = useAviso();
  const esPermiso = p.tipo === 'PERMISO';
  const [goce, setGoce] = useState(null);
  const [comentario, setComentario] = useState('');
  const [guardando, setGuardando] = useState(false);
  const rechazo = decision === 'RECHAZADO';
  const listo = rechazo ? comentario.trim().length >= 3 : (!esPermiso || goce !== null);

  async function guardar() {
    setGuardando(true);
    try {
      await api.resolverPermiso(p.id_solicitud, decision, { comentario: comentario.trim(), ...(esPermiso && !rechazo ? { goce } : {}) });
      aviso(rechazo ? 'Solicitud rechazada' : esPermiso ? `Permiso aprobado ${goce ? 'con' : 'sin'} goce de sueldo` : 'Solicitud aprobada');
      onHecho();
    } catch (e) { aviso(e.message, 'error'); setGuardando(false); }
  }

  return (
    <Modal titulo={rechazo ? 'Rechazar solicitud' : 'Aprobar solicitud'} onCerrar={onCerrar}
      pie={<>
        <button className="btn" onClick={onCerrar}>Cancelar</button>
        <button className={`btn ${rechazo ? 'danger' : 'primary'}`} disabled={!listo || guardando} onClick={guardar}>
          {guardando && <Girando />} {rechazo ? 'Rechazar' : esPermiso && goce !== null ? `Aprobar ${goce ? 'con' : 'sin'} goce` : 'Aprobar'}
        </button>
      </>}>
      <p className="muted" style={{ marginTop: 0 }}>
        {p.nombres} {p.primer_apellido} · {TIPOS[p.tipo]} · {fecha(p.fecha_inicio)} – {fecha(p.fecha_fin)} ({p.dias_habiles} día(s) hábil(es))
        {p.motivo && <><br />Motivo: “{p.motivo}”</>}
      </p>
      {esPermiso && !rechazo && (
        <div className="opciones-goce" role="radiogroup" aria-label="Goce de sueldo">
          <button type="button" role="radio" aria-checked={goce === true} className={goce === true ? 'activa' : ''} onClick={() => setGoce(true)}>
            <Wallet aria-hidden="true" />
            <strong>Con goce de sueldo</strong>
            <small>La nómina no descuenta el día.</small>
          </button>
          <button type="button" role="radio" aria-checked={goce === false} className={goce === false ? 'activa sin' : ''} onClick={() => setGoce(false)}>
            <WalletMinimal aria-hidden="true" />
            <strong>Sin goce de sueldo</strong>
            <small>La pre-nómina descuenta {p.dias_habiles} día(s) automáticamente.</small>
          </button>
        </div>
      )}
      <label className="field" style={{ marginTop: 14 }}>
        <span>{rechazo ? 'Motivo del rechazo *' : 'Comentario para el empleado (opcional)'}</span>
        <input value={comentario} maxLength={300} onChange={(e) => setComentario(e.target.value)} autoFocus={rechazo}
          placeholder={rechazo ? 'Ej. "Cierre de inventario anual"' : 'Ej. "Entrega la constancia al regresar"'} />
        <small>El empleado verá este texto en su historial.</small>
      </label>
    </Modal>
  );
}
