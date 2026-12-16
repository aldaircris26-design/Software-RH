import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, CheckCheck, ChevronDown, ChevronUp, Clock3, FileCode2, FileDown, Gift, HandCoins, House, IdCard, Info, Megaphone, Palmtree } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { dinero, fecha, hoyISO } from '../utils.js';
import { Cargando, ErrorCarga, Girando, Vacio, useAviso } from '../components/UI.jsx';
import { FormSolicitud, TarjetaSolicitud } from '../components/Solicitudes.jsx';


function TarjetaVacaciones({ saldo }) {
  if (saldo.anios < 1) {
    return (
      <section className="card vacaciones">
        <h2><Palmtree size={17} /> Mis vacaciones</h2>
        <p className="vac-grande"><strong>0</strong> días por ahora</p>
        <p className="sub">Las vacaciones se ganan al cumplir el primer año. El <strong>{fecha(saldo.proximo_aniversario)}</strong> tendrás <strong>{saldo.dias_proximo_anio} días</strong> por ley.</p>
      </section>
    );
  }
  const total = Math.max(saldo.correspondientes, 1);
  const pct = (n) => `${Math.min(100, (n / total) * 100)}%`;
  const libres = Math.max(saldo.correspondientes - saldo.usados - saldo.pendientes, 0);
  const [info, setInfo] = useState(false);
  return (
    <section className="card vacaciones">
      <h2><Palmtree size={17} /> Mis vacaciones</h2>
      <p className="vac-grande"><strong>{libres}</strong> {libres === 1 ? 'día disponible' : 'días disponibles'}</p>
      <p className="sub">Por {saldo.anios} {saldo.anios === 1 ? 'año' : 'años'} de antigüedad te corresponden <strong>{saldo.correspondientes} días</strong> (Ley Federal del Trabajo).</p>
      <div className="vac-barra" role="img" aria-label={`${saldo.usados} usados, ${saldo.pendientes} por aprobar, ${libres} disponibles`}>
        <span className="usados" style={{ width: pct(saldo.usados) }} />
        <span className="pendientes" style={{ width: pct(saldo.pendientes) }} />
      </div>
      <ul className="vac-leyenda">
        <li><i className="usados" /> {saldo.usados} usados</li>
        <li><i className="pendientes" /> {saldo.pendientes} por aprobar</li>
        <li><i /> {libres} libres</li>
      </ul>
      <div className="vac-datos">
        <PlazoVacaciones saldo={saldo} libres={libres} info={info} onInfo={() => setInfo(!info)} />
        <div><span>Prima vacacional (25 %)</span><strong className="num">{saldo.prima_vacacional ? dinero(saldo.prima_vacacional) : '—'}</strong></div>
        <div><span>En tu próximo aniversario</span><strong>{saldo.dias_proximo_anio} días · {fecha(saldo.proximo_aniversario)}</strong></div>
      </div>
      {info && (
        <p className="info-texto" id="info-plazo" role="note">
          <Info aria-hidden="true" />
          <span>
            <strong>6 meses de otorgamiento + 1 año de vigencia legal</strong> (arts. 81 y 516 de la Ley Federal del Trabajo).
            {saldo.tomar_antes_de && <> La empresa debía darte estos días a más tardar el {fecha(saldo.tomar_antes_de)}; a partir de ahí todavía los conservas un año más, hasta el {fecha(saldo.prescriben_el)}. Por eso la fecha cae después de tu próximo aniversario.</>}
          </span>
        </p>
      )}
    </section>
  );
}

// Art. 81 LFT: la empresa debe darlas dentro de 6 meses; art. 516: el derecho prescribe al año siguiente (18 meses)
function PlazoVacaciones({ saldo, libres, info, onInfo }) {
  const hoy = hoyISO();
  if (!libres) return <div><span>Vacaciones de este año</span><strong>Todas tomadas o solicitadas</strong></div>;
  if (saldo.tomar_antes_de && hoy <= saldo.tomar_antes_de) {
    return <div><span>Tómalas de preferencia antes del</span><strong>{fecha(saldo.tomar_antes_de)}</strong></div>;
  }
  if (saldo.prescriben_el && hoy <= saldo.prescriben_el) {
    const urgente = faltan(saldo.prescriben_el) <= 60;
    return (
      <div>
        <span>Las conservas hasta el
          <button type="button" className="info-boton" aria-expanded={info} aria-controls="info-plazo" aria-label="¿Por qué esta fecha?" title="¿Por qué esta fecha?" onClick={onInfo}><Info aria-hidden="true" /></button>
        </span>
        <strong style={{ color: urgente ? 'var(--ambar)' : undefined }}>{fecha(saldo.prescriben_el)}{urgente ? ' · pídelas pronto' : ''}</strong>
      </div>
    );
  }
  return <div><span>Plazo legal</span><strong style={{ color: 'var(--ambar)' }}>Habla con RH sobre tus días pendientes</strong></div>;
}

function TarjetaHorario({ horario, periodo }) {
  if (!horario?.definido) return null;
  const hoy = horario.hoy;
  return (
    <section className="card horario-card">
      <div className="horario-hoy">
        <span className="icono"><Clock3 aria-hidden="true" /></span>
        <div>
          <span className="muted">Tu horario hoy · {hoy.nombre.toLowerCase()}</span>
          <strong>{hoy.descanso ? 'Día de descanso' : `${hoy.entrada} – ${hoy.salida}`}</strong>
          <small className="block">
            Descanso: {horario.descansos.join(' y ') || 'sin día fijo'}
            {horario.proximo_descanso && !hoy.descanso && ` · el próximo es ${horario.proximo_descanso.en_dias === 1 ? 'mañana' : `en ${horario.proximo_descanso.en_dias} días`}`}
          </small>
        </div>
      </div>
      <ol className="semana" aria-label="Horario de la semana">
        {horario.semana.map((d) => (
          <li key={d.dia} className={`${d.dia === hoy.dia ? 'hoy' : ''} ${d.descanso ? 'descanso' : ''}`}>
            <span>{d.nombre.slice(0, 3)}</span>
            <strong>{d.descanso ? 'Descanso' : `${d.entrada}–${d.salida}`}</strong>
          </li>
        ))}
      </ol>
      {periodo && (
        <p className={`bono ${periodo.bono_puntualidad ? 'si' : 'no'}`}>
          {periodo.bono_puntualidad
            ? 'Vas bien: sin retardos ni faltas en este periodo (conservas el bono de puntualidad).'
            : `En este periodo llevas ${periodo.retardos} retardo(s) y ${periodo.faltas} falta(s).`}
        </p>
      )}
    </section>
  );
}

function Avisos({ avisos, onEnterado }) {
  const aviso = useAviso();
  const [abierto, setAbierto] = useState(null);
  const [marcando, setMarcando] = useState(null);
  if (!avisos?.length) return null;
  const pendientes = avisos.filter((a) => a.requiere_enterado && !a.enterado_en).length;
  const TIPO = { REGLAMENTO: 'Reglamento', POLITICA: 'Política', COMUNICADO: 'Aviso' };
  async function marcar(a) {
    setMarcando(a.id_comunicado);
    try { await api.enterado(a.id_comunicado); aviso('Gracias, quedó registrado que lo leíste'); onEnterado(); } catch (e) { aviso(e.message, 'error'); } finally { setMarcando(null); }
  }
  return (
    <section className="card avisos-empresa">
      <div className="card-head">
        <h2><Megaphone size={17} style={{ verticalAlign: -3, marginRight: 6 }} />Avisos de la empresa</h2>
        {pendientes > 0 && <span className="badge warn">{pendientes} por leer</span>}
      </div>
      <ul>
        {avisos.map((a) => (
          <li key={a.id_comunicado} className={a.requiere_enterado && !a.enterado_en ? 'nuevo' : ''}>
            <button className="aviso-titulo" onClick={() => setAbierto(abierto === a.id_comunicado ? null : a.id_comunicado)} aria-expanded={abierto === a.id_comunicado}>
              <span><small>{TIPO[a.tipo]} · {fecha(a.publicado_en)}</small><strong>{a.titulo}</strong></span>
              {a.enterado_en ? <span className="leido"><CheckCheck aria-hidden="true" /> Enterado</span> : a.requiere_enterado ? <span className="badge warn">Pendiente</span> : null}
            </button>
            {abierto === a.id_comunicado && (
              <div className="aviso-cuerpo">
                <p>{a.cuerpo}</p>
                {a.requiere_enterado && !a.enterado_en && (
                  <button className="btn small primary" disabled={marcando === a.id_comunicado} onClick={() => marcar(a)}>
                    {marcando === a.id_comunicado ? <Girando /> : <CheckCheck />} Enterado, lo leí
                  </button>
                )}
                {a.enterado_en && <small className="muted">Confirmaste que lo leíste el {fecha(a.enterado_en)}.</small>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Lo que se descuenta en cada nómina además de ISR e IMSS: préstamos y crédito INFONAVIT
function MisDescuentos({ prestamos, infonavit }) {
  const activos = (prestamos ?? []).filter((p) => p.estado === 'ACTIVO');
  const credito = infonavit?.activo;
  const textoCredito = credito && (credito.tipo_descuento === 'PORCENTAJE' ? `${Number(credito.valor)} % de tu salario`
    : credito.tipo_descuento === 'CUOTA_FIJA' ? `${dinero(credito.valor)} al mes` : `${Number(credito.valor)} VSM al mes`);
  return (
    <section className="card">
      <h2><HandCoins size={17} style={{ verticalAlign: -3, marginRight: 6 }} />Mis descuentos activos</h2>
      {!activos.length && !credito && <p className="muted">No tienes préstamos ni crédito INFONAVIT. En tu recibo solo se descuentan ISR e IMSS.</p>}
      {credito && (
        <div className="prestamo">
          <div className="descuento-fila">
            <span className="icono-suave"><House aria-hidden="true" /></span>
            <span><strong>Crédito INFONAVIT</strong><small className="block muted">No. {credito.numero_credito} · {textoCredito}</small></span>
            <span className="num">{infonavit.ultimo_descuento ? <><strong>{dinero(infonavit.ultimo_descuento.monto)}</strong><small className="block muted">último descuento</small></> : <small className="muted">Desde la próxima nómina</small>}</span>
          </div>
        </div>
      )}
      {activos.map((p) => {
        const pagado = Number(p.pagado); const total = Number(p.monto);
        return (
          <div key={p.id_prestamo} className="prestamo">
            <div className="prestamo-cifras">
              <span><small>Te falta pagar</small><strong className="num">{dinero(p.saldo)}</strong></span>
              <span><small>Llevas pagado</small><strong className="num">{dinero(pagado)}</strong></span>
              <span><small>Descuento por nómina</small><strong className="num">{dinero(p.descuento_periodo)}</strong></span>
            </div>
            <div className="vac-barra" role="img" aria-label={`Pagado ${Math.round((pagado / total) * 100)} %`}>
              <span className="usados" style={{ width: `${Math.min(100, (pagado / total) * 100)}%` }} />
            </div>
            <small className="muted">{p.motivo ?? 'Préstamo'} · {dinero(total)} otorgados el {fecha(p.fecha_otorgado)} · quedan unos {p.periodos_restantes} descuento(s)</small>
          </div>
        );
      })}
    </section>
  );
}

function Recibo({ r, bajando, bajar, bajarXml }) {
  const [abierto, setAbierto] = useState(false);
  const per = (r.conceptos ?? []).filter((c) => c.tipo === 'PERCEPCION');
  const ded = (r.conceptos ?? []).filter((c) => c.tipo === 'DEDUCCION');
  return (
    <li className={abierto ? 'abierto' : ''}>
      <button className="recibo-toggle" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} title="Ver desglose">
        <span>
          <strong>{r.periodo_nombre}</strong>
          <span className="block">{r.empresa} · pagado el {fecha(r.fecha_pago)}</span>
        </span>
        <span className="num">{dinero(r.neto)}</span>
        {abierto ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      </button>
      <span className="botones">
        <button className="btn small" onClick={() => bajar(r)} disabled={bajando === r.id_nomina}>
          {bajando === r.id_nomina ? <Girando /> : <FileDown />} PDF
        </button>
        {r.uuid && (
          <button className="btn small" title={`Folio fiscal ${r.uuid}`} disabled={bajando === `x${r.id_nomina}`} onClick={() => bajarXml(r)}>
            {bajando === `x${r.id_nomina}` ? <Girando /> : <FileCode2 />} XML
          </button>
        )}
      </span>
      {abierto && (
        <div className="desglose">
          <div>
            <h3>Lo que ganaste</h3>
            {per.map((c) => <p key={c.codigo}><span>{c.concepto}</span><span className="num">{dinero(c.monto)}</span></p>)}
            <p className="total"><span>Total percepciones</span><span className="num">{dinero(r.percepciones)}</span></p>
          </div>
          <div>
            <h3>Lo que se descontó</h3>
            {ded.length ? ded.map((c) => <p key={c.codigo}><span>{c.concepto}</span><span className="num">−{dinero(c.monto)}</span></p>) : <p className="muted">Sin descuentos</p>}
            <p className="total"><span>Total deducciones</span><span className="num">−{dinero(r.deducciones)}</span></p>
          </div>
          <p className="neto"><span>Recibiste</span><strong className="num">{dinero(r.neto)}</strong></p>
        </div>
      )}
    </li>
  );
}

const PERIODOS = { SEMANAL: 'semanal', CATORCENAL: 'catorcenal', QUINCENAL: 'quincenal' };
const faltan = (iso) => Math.round((new Date(`${iso}T12:00:00`) - new Date(`${hoyISO()}T12:00:00`)) / 864e5);
const cuando = (iso) => { const d = faltan(iso); return d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`; };

function ProximoPago({ pago }) {
  const p = pago.proximo;
  const ag = pago.aguinaldo;
  const mostrarAguinaldo = ag.estimado > 0 && faltan(ag.fecha_limite) >= -10;
  return (
    <section className="card proximo-pago">
      <div className="pago-principal">
        <span className="icono"><Banknote aria-hidden="true" /></span>
        <div>
          <span className="muted">Tu próximo pago ({PERIODOS[pago.periodicidad]})</span>
          <strong>{cuando(p.fecha_pago)} · {fecha(p.fecha_pago)}</strong>
          <small className="block">
            Periodo del {fecha(p.inicio)} al {fecha(p.fin)}{p.movido && ' · se adelantó por día inhábil'}
            {p.nomina?.estatus === 'PAGADA' ? ' · ya está pagado' : p.nomina ? ' · tu nómina ya está calculada' : ''}
          </small>
        </div>
      </div>
      {mostrarAguinaldo && (
        <div className="pago-extra">
          <Gift aria-hidden="true" />
          <span>
            Aguinaldo {ag.anio}: <strong className="num">{dinero(ag.estimado)}</strong> ({ag.dias} días)
            <small className="block">{ag.nomina?.estatus === 'PAGADA' ? 'Ya se pagó' : `Se paga a más tardar el ${fecha(ag.fecha_limite)}`}</small>
          </span>
        </div>
      )}
    </section>
  );
}

export default function MiPortal() {
  const { usuario } = useAuth();
  const aviso = useAviso();
  const saldo = useCarga(() => api.saldoVacaciones(usuario.id_empleado), [usuario.id_empleado]);
  const solicitudes = useCarga(() => api.permisos(), []);
  const recibos = useCarga(() => api.misRecibos(), []);
  const pago = useCarga(() => api.miPago(), []);
  const resumen = useCarga(() => api.portalResumen(), []);
  const avisos = useCarga(() => api.misAvisos(), []);
  const [bajando, setBajando] = useState(null);
  const infonavit = useCarga(() => api.creditoInfonavit(usuario.id_empleado), [usuario.id_empleado]);
  const [todosRecibos, setTodosRecibos] = useState(false);
  const misSolicitudes = useMemo(() => (solicitudes.datos ?? []).filter((s) => s.id_empleado === usuario.id_empleado).slice(0, 6),
    [solicitudes.datos, usuario.id_empleado]);

  async function bajar(r) {
    setBajando(r.id_nomina);
    try { await api.reciboPDF(r.id_nomina, usuario.id_empleado); } catch (e) { aviso(e.message, 'error'); } finally { setBajando(null); }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Hola, {usuario.nombre.split(' ')[0]}</h1>
          <p className="sub">Tus vacaciones, tus permisos y tus recibos de nómina</p>
        </div>
        <div className="acciones">
          <Link className="btn" to={`/empleados/${usuario.id_empleado}`}><IdCard /> Mi ficha</Link>
        </div>
      </header>

      {pago.datos && <ProximoPago pago={pago.datos} />}

      <div className="grid-2">
        <TarjetaHorario horario={resumen.datos?.horario} periodo={resumen.datos?.periodo} />
        <Avisos avisos={avisos.datos} onEnterado={avisos.recargar} />
      </div>

      <div className="grid-2">
        {saldo.error ? <ErrorCarga error={saldo.error} reintentar={saldo.recargar} /> : !saldo.datos
          ? <section className="card"><Cargando /></section> : <TarjetaVacaciones saldo={saldo.datos} />}
        <FormSolicitud idEmpleado={usuario.id_empleado} saldo={saldo.datos} titulo="Pedir días"
          onEnviada={() => { saldo.recargar(); solicitudes.recargar(); }} />
      </div>

      <div className="grid-2 columnas-portal">
        <div className="columna">
        <section className="card">
          <h2>Mis recibos de nómina</h2>
          {recibos.error ? <ErrorCarga error={recibos.error} reintentar={recibos.recargar} /> : !recibos.datos ? <Cargando /> : !recibos.datos.length ? (
            <Vacio icono={FileDown} titulo="Aún no hay recibos">Aparecen aquí cuando se paga cada nómina.</Vacio>
          ) : (
            <ul className="lista-recibos con-desglose">
              {(todosRecibos ? recibos.datos : recibos.datos.slice(0, 6)).map((r) => (
                <Recibo key={r.id_nomina} r={r} bajando={bajando} bajar={bajar} bajarXml={async (x) => {
                  setBajando(`x${x.id_nomina}`);
                  try { await api.cfdiXml(x.id_nomina, usuario.id_empleado); } catch (e) { aviso(e.message, 'error'); } finally { setBajando(null); }
                }} />
              ))}
            </ul>
          )}
          {recibos.datos?.length > 6 && (
            <button className="muted-link boton-link" onClick={() => setTodosRecibos(!todosRecibos)}>
              {todosRecibos ? 'Ver solo los últimos 6' : `Ver los ${recibos.datos.length} recibos`}
            </button>
          )}
        </section>
        <MisDescuentos prestamos={resumen.datos?.prestamos} infonavit={infonavit.datos} />
        </div>

        <section className="card">
          <h2>Mis solicitudes</h2>
          {!solicitudes.datos ? <Cargando /> : !misSolicitudes.length ? (
            <p className="muted">Todavía no has pedido días.</p>
          ) : (
            <div className="solicitudes compactas">
              {misSolicitudes.map((s) => <TarjetaSolicitud key={s.id_solicitud} p={s} puedeCancelar onCancelada={() => { solicitudes.recargar(); saldo.recargar(); }} />)}
            </div>
          )}
          {['EMPLEADO', 'ALMACEN', 'SUPER_ADMIN'].includes(usuario.rol) && <Link className="muted-link" to="/permisos" style={{ display: 'inline-block', marginTop: 12 }}>Ver todas</Link>}
        </section>
      </div>
    </>
  );
}
