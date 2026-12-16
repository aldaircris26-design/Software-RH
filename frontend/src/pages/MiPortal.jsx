import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, FileCode2, FileDown, Gift, IdCard, Palmtree } from 'lucide-react';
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
        {saldo.tomar_antes_de >= hoyISO()
          ? <div><span>Tómalas antes del</span><strong>{fecha(saldo.tomar_antes_de)}</strong></div>
          : <div><span>Plazo legal de 6 meses</span><strong style={{ color: libres ? 'var(--ambar)' : undefined }}>{libres ? 'Vencido: pídelas pronto' : 'Cumplido'}</strong></div>}
        <div><span>Prima vacacional (25 %)</span><strong className="num">{saldo.prima_vacacional ? dinero(saldo.prima_vacacional) : '—'}</strong></div>
        <div><span>En tu próximo aniversario</span><strong>{saldo.dias_proximo_anio} días · {fecha(saldo.proximo_aniversario)}</strong></div>
      </div>
    </section>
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
  const [bajando, setBajando] = useState(null);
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
        {saldo.error ? <ErrorCarga error={saldo.error} reintentar={saldo.recargar} /> : !saldo.datos
          ? <section className="card"><Cargando /></section> : <TarjetaVacaciones saldo={saldo.datos} />}
        <FormSolicitud idEmpleado={usuario.id_empleado} saldo={saldo.datos} titulo="Pedir días"
          onEnviada={() => { saldo.recargar(); solicitudes.recargar(); }} />
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>Mis recibos de nómina</h2>
          {recibos.error ? <ErrorCarga error={recibos.error} reintentar={recibos.recargar} /> : !recibos.datos ? <Cargando /> : !recibos.datos.length ? (
            <Vacio icono={FileDown} titulo="Aún no hay recibos">Aparecen aquí cuando se paga cada nómina.</Vacio>
          ) : (
            <ul className="lista-recibos">
              {recibos.datos.map((r) => (
                <li key={r.id_nomina}>
                  <span>
                    <strong>{r.periodo_nombre}</strong>
                    <span className="block">{r.empresa} · pagado el {fecha(r.fecha_pago)}</span>
                  </span>
                  <span className="num">{dinero(r.neto)}</span>
                  <span className="botones">
                    <button className="btn small" onClick={() => bajar(r)} disabled={bajando === r.id_nomina}>
                      {bajando === r.id_nomina ? <Girando /> : <FileDown />} PDF
                    </button>
                    {r.uuid && (
                      <button className="btn small" title={`Folio fiscal ${r.uuid}`} disabled={bajando === `x${r.id_nomina}`} onClick={async () => {
                        setBajando(`x${r.id_nomina}`);
                        try { await api.cfdiXml(r.id_nomina, usuario.id_empleado); } catch (e) { aviso(e.message, 'error'); } finally { setBajando(null); }
                      }}>
                        {bajando === `x${r.id_nomina}` ? <Girando /> : <FileCode2 />} XML
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Mis solicitudes</h2>
          {!solicitudes.datos ? <Cargando /> : !misSolicitudes.length ? (
            <p className="muted">Todavía no has pedido días.</p>
          ) : (
            <div className="solicitudes compactas">
              {misSolicitudes.map((s) => <TarjetaSolicitud key={s.id_solicitud} p={s} />)}
            </div>
          )}
          <Link className="muted-link" to="/permisos" style={{ display: 'inline-block', marginTop: 12 }}>Ver todas</Link>
        </section>
      </div>
    </>
  );
}
