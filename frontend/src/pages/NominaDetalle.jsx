import { ArrowLeft } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAviso, useConfirmar, Cargando, ErrorCarga, Girando } from '../components/UI.jsx';
import { Sparkles, Calculator, ChevronDown, ChevronUp, Trash2, Save, FileDown, FileSpreadsheet, FileCode2, Stamp, FolderArchive, Building2, Pencil } from 'lucide-react';
import Badge from '../components/Badge.jsx';
import AlertaItem from '../components/AlertaItem.jsx';
import { dinero, fecha } from '../utils.js';

const SIGUIENTE = {
  BORRADOR: [['CALCULADA', 'Marcar como calculada', 'primary'], ['CANCELADA', 'Cancelar nómina', '']],
  CALCULADA: [['PAGADA', 'Marcar como pagada', 'primary'], ['BORRADOR', 'Regresar a borrador', ''], ['CANCELADA', 'Cancelar nómina', '']],
  PAGADA: [],
  CANCELADA: [],
};

export default function NominaDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const avisar = useAviso();
  const confirmar = useConfirmar();
  const operar = puede('SUPER_ADMIN', 'CONTADOR');
  const { datos: n, error, recargar } = useCarga(() => api.nomina(id), [id]);
  const [abierto, setAbierto] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [catalogo, setCatalogo] = useState({ conceptos: [], empleados: [] });
  const [linea, setLinea] = useState({ id_empleado: '', id_concepto: '', monto: '' });

  const editable = n && ['BORRADOR', 'CALCULADA'].includes(n.estatus) && operar;
  const pagada = n?.estatus === 'PAGADA';
  const cfdi = useCarga(() => (pagada ? api.cfdiEstado(id) : Promise.resolve(null)), [id, pagada]);
  const timbreDe = (idEmp) => cfdi.datos?.recibos.find((r) => r.id_empleado === idEmp)?.cfdi;

  useEffect(() => {
    if (!n || !editable) return;
    Promise.all([api.conceptos(), api.empleados({ id_empresa: n.id_empresa, estatus: 'ACTIVO' })])
      .then(([conceptos, empleados]) => setCatalogo({ conceptos, empleados }));
  }, [n?.id_empresa, editable]); // eslint-disable-line react-hooks/exhaustive-deps

  async function accion(nombre, fn, exito) {
    setOcupado(nombre);
    setAviso(null);
    try {
      const r = await fn();
      if (exito) avisar(exito(r));
      await recargar();
    } catch (e) {
      setAviso({ tipo: 'error', texto: e.message });
    } finally {
      setOcupado('');
    }
  }

  async function cambiarEstatus(estatus) {
    const textos = {
      PAGADA: ['Marcar como pagada', `Se registrará la nómina ${n.periodo_nombre} de ${n.empresa} como pagada. Ya no se podrán modificar sus recibos.`, false],
      CANCELADA: ['Cancelar nómina', `La nómina ${n.periodo_nombre} quedará cancelada y no se podrá reactivar.`, true],
    };
    if (textos[estatus]) {
      const [titulo, texto, peligro] = textos[estatus];
      if (!(await confirmar({ titulo, texto, accion: titulo, peligro }))) return;
    }
    const nombres = { PAGADA: 'pagada', CANCELADA: 'cancelada', CALCULADA: 'calculada', BORRADOR: 'en borrador' };
    await accion(estatus, () => api.estatusNomina(id, estatus), () => `La nómina quedó ${nombres[estatus]}.`);
  }

  const auditar = () => accion('auditar', () => api.auditarNomina(id), (r) =>
    `Se revisaron ${r.recibos_revisados} recibos (${r.metodo}): ${r.alertas} alerta(s) nueva(s).` +
    (r.omitidas_por_revisadas ? ` ${r.omitidas_por_revisadas} ya estaban revisadas.` : '') +
    (r.aviso ? ` ${r.aviso}` : ''));

  async function agregarLinea(e) {
    e.preventDefault();
    await accion('linea', () => api.guardarLinea(id, {
      id_empleado: Number(linea.id_empleado), id_concepto: Number(linea.id_concepto), monto: Number(linea.monto),
    }), () => 'Renglón guardado. Si ya existía ese concepto para el empleado, se actualizó el monto.');
    setLinea({ ...linea, monto: '' });
  }

  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!n) return <section className="card"><Cargando filas={6} /></section>;

  const pendientes = n.alertas.filter((a) => !a.revisada);
  const altas = pendientes.filter((a) => a.severidad === 'ALTA').length;
  const alertasDe = (idEmp) => pendientes.filter((a) => a.id_empleado === idEmp);

  async function descargarPDF(clave, fn) {
    setOcupado(clave);
    try { await fn(); } catch (e) { avisar(e.message, 'error'); } finally { setOcupado(''); }
  }

  return (
    <>
      <Link to="/nominas" className="back"><ArrowLeft aria-hidden="true" /> Nómina</Link>
      <header className="page-head">
        <div>
          <h1>{n.periodo_nombre}</h1>
          <p className="sub">{n.empresa} · {n.tipo_periodo.toLowerCase()} · {fecha(n.fecha_inicio)} – {fecha(n.fecha_fin)} · pago {fecha(n.fecha_pago)}</p>
        </div>
        <Badge>{n.estatus}</Badge>
      </header>

      {aviso && <div className={aviso.tipo === 'ok' ? 'ok-box' : 'alert-box'}>{aviso.texto}</div>}

      <section className="stats four">
        <div className="stat"><span>Recibos</span><strong>{n.recibos.length}</strong></div>
        <div className="stat"><span>Percepciones</span><strong className="small">{dinero(n.totales.percepciones)}</strong></div>
        <div className="stat"><span>Deducciones</span><strong className="small">{dinero(n.totales.deducciones)}</strong></div>
        <div className="stat destacado"><span>Neto a pagar</span><strong className="small">{dinero(n.totales.neto)}</strong></div>
      </section>

      {operar && (
        <section className="card toolbar">
          <div>
            <h2>Auditoría antes de pagar</h2>
            <p className="sub">Las reglas revisan todos los recibos; la IA explica solo los casos sospechosos, sin recibir nombres ni CURP.</p>
          </div>
          <div className="toolbar-actions">
            {editable && (
              <button className="btn" disabled={!!ocupado}
                onClick={() => accion('sueldos', () => api.generarSueldos(id), (r) => `Sueldos calculados para ${r.renglones} empleado(s): faltas, horas extra, prima vacacional, préstamos, ISR e IMSS.`)}>
                <Calculator />{ocupado === 'sueldos' ? 'Calculando…' : 'Generar sueldos, ISR e IMSS'}
              </button>
            )}
            <button className="btn ia" disabled={!!ocupado || !n.recibos.length} onClick={auditar}>
              <Sparkles className={ocupado === 'auditar' ? 'spin' : ''} />{ocupado === 'auditar' ? 'Auditando…' : 'Auditar nómina'}
            </button>
            {SIGUIENTE[n.estatus].map(([estatus, label, estilo]) => (
              <button key={estatus} className={`btn ${estilo}`} disabled={!!ocupado || (estatus === 'PAGADA' && altas > 0)}
                title={estatus === 'PAGADA' && altas ? 'Revisa las alertas ALTA primero' : ''}
                onClick={() => cambiarEstatus(estatus)}>
                {label}
              </button>
            ))}
          </div>
          {altas > 0 && n.estatus === 'CALCULADA' && (
            <p className="hint-danger">No se puede marcar como pagada: hay {altas} alerta(s) ALTA sin revisar.</p>
          )}
        </section>
      )}

      {n.alertas.length > 0 && (
        <section className="card">
          <h2>Alertas ({pendientes.length} sin revisar)</h2>
          <div className="alert-list">
            {n.alertas.map((a) => <AlertaItem key={a.id_alerta} alerta={a} puedeRevisar={operar} onCambio={recargar} />)}
          </div>
        </section>
      )}

      {pagada && n.recibos.length > 0 && (
        <PanelCfdi idNomina={id} estado={cfdi} operar={operar} idEmpresa={n.id_empresa} />
      )}

      {n.recibos.length > 0 && (
        <PanelCostoPatronal idNomina={id} idEmpresa={n.id_empresa} editable={editable} extraordinaria={n.tipo_periodo === 'EXTRAORDINARIA'}
          version={`${n.totales.deducciones}-${n.recibos.length}`} />
      )}

      <section className="card">
        <div className="card-head">
          <h2>Recibos por empleado</h2>
          {n.recibos.length > 0 && (
            <div className="head-actions">
              <button className="btn small" disabled={ocupado === 'excel'} onClick={() => descargarPDF('excel', () => api.calculoExcel(id))}
                title="ISR, IMSS obrero y patronal, fondo de retiro e INFONAVIT de cada empleado, para que lo revise el contador">
                {ocupado === 'excel' ? <Girando /> : <FileSpreadsheet />} Cálculo para el contador (Excel)
              </button>
              <button className="btn small" disabled={ocupado === 'pdf'} onClick={() => descargarPDF('pdf', () => api.recibosPDF(id))}>
                <FileDown /> {ocupado === 'pdf' ? 'Generando…' : 'Todos los recibos (PDF para firmar)'}
              </button>
            </div>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Empleado</th><th className="num">Percepciones</th><th className="num">Deducciones</th><th className="num">Neto</th><th></th></tr>
            </thead>
            <tbody>
              {n.recibos.map((r) => (
                <Fragment key={r.id_empleado}>
                  <tr className="clic" onClick={() => setAbierto(abierto === r.id_empleado ? null : r.id_empleado)} aria-expanded={abierto === r.id_empleado}>
                    <td>
                      <strong>{r.nombre}</strong>
                      <small className="block">{r.numero_empleado} · {r.puesto}</small>
                    </td>
                    <td className="num">{dinero(r.percepciones)}</td>
                    <td className="num">{dinero(r.deducciones)}</td>
                    <td className="num"><strong>{dinero(r.neto)}</strong></td>
                    <td className="nowrap">
                      {alertasDe(r.id_empleado).length > 0 && <Badge tono="danger">{alertasDe(r.id_empleado).length} alerta(s)</Badge>}
                      {timbreDe(r.id_empleado) && (
                        <button className="btn small ghost" title={`CFDI ${timbreDe(r.id_empleado).uuid}`} disabled={ocupado === `xml-${r.id_empleado}`}
                          onClick={(e) => { e.stopPropagation(); descargarPDF(`xml-${r.id_empleado}`, () => api.cfdiXml(id, r.id_empleado)); }}>
                          <FileCode2 /> XML
                        </button>
                      )}
                      <button className="btn small ghost" title="Descargar recibo en PDF" disabled={ocupado === `pdf-${r.id_empleado}`}
                        onClick={(e) => { e.stopPropagation(); descargarPDF(`pdf-${r.id_empleado}`, () => api.reciboPDF(id, r.id_empleado)); }}>
                        <FileDown /> PDF
                      </button>
                      <span className="chev" aria-hidden="true">{abierto === r.id_empleado ? <ChevronUp /> : <ChevronDown />}</span>
                    </td>
                  </tr>
                  {abierto === r.id_empleado && (
                    <tr className="sub-row">
                      <td colSpan="5">
                        <table className="compact conceptos">
                          <tbody>
                            {r.conceptos.map((c) => (
                              <tr key={c.id_detalle}>
                                <td className="mono">{c.codigo}</td>
                                <td>{c.concepto}</td>
                                <td><Badge tono={c.tipo === 'PERCEPCION' ? 'ok' : 'muted'}>{c.tipo}</Badge></td>
                                <td className="num">{c.tipo === 'DEDUCCION' ? '−' : ''}{dinero(c.monto)}</td>
                                <td className="num">
                                  {editable && (
                                    <button className="btn small ghost-dark" onClick={() =>
                                      accion('borrar', () => api.borrarLinea(id, c.id_detalle))}><Trash2 /> Quitar</button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!n.recibos.length && <tr><td colSpan="5" className="empty">Sin recibos todavía. Usa “Generar sueldos base” o agrega renglones abajo.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {editable && (
        <form className="card" onSubmit={agregarLinea}>
          <h2>Agregar o corregir un concepto</h2>
          <div className="form-grid">
            <label className="field"><span>Empleado</span>
              <select value={linea.id_empleado} onChange={(e) => setLinea({ ...linea, id_empleado: e.target.value })} required>
                <option value="">Selecciona…</option>
                {catalogo.empleados.map((e) => <option key={e.id_empleado} value={e.id_empleado}>{e.numero_empleado} · {e.nombres} {e.primer_apellido}</option>)}
              </select>
            </label>
            <label className="field"><span>Concepto</span>
              <select value={linea.id_concepto} onChange={(e) => setLinea({ ...linea, id_concepto: e.target.value })} required>
                <option value="">Selecciona…</option>
                {catalogo.conceptos.map((c) => <option key={c.id_concepto} value={c.id_concepto}>{c.codigo} · {c.nombre} ({c.tipo.toLowerCase()})</option>)}
              </select>
            </label>
            <label className="field"><span>Monto</span>
              <input type="number" step="0.01" min="0" value={linea.monto} onChange={(e) => setLinea({ ...linea, monto: e.target.value })} required />
            </label>
          </div>
          <div className="actions inline">
            <button className="btn primary" disabled={!!ocupado}><Save /> Guardar renglón</button>
          </div>
        </form>
      )}
    </>
  );
}

// Comprobantes fiscales de nómina (CFDI 4.0 + Nómina 1.2). En la demo el timbre es simulado.
function PanelCfdi({ idNomina, estado, operar, idEmpresa }) {
  const avisar = useAviso();
  const confirmar = useConfirmar();
  const { puede } = useAuth();
  const [ocupado, setOcupado] = useState('');
  const [cps, setCps] = useState({});
  const [fiscal, setFiscal] = useState({ registro_patronal: '', codigo_postal: '' });
  const e = estado.datos;
  if (estado.error) return <ErrorCarga error={estado.error} reintentar={estado.recargar} />;
  if (!e) return <section className="card"><Cargando filas={2} /></section>;

  const timbrados = e.recibos.filter((r) => r.cfdi).length;
  const pendientes = e.recibos.filter((r) => !r.cfdi);
  const conFaltas = pendientes.filter((r) => r.faltan.length);
  const listos = pendientes.length - conFaltas.length;

  async function hacer(clave, fn, exito) {
    setOcupado(clave);
    try { const r = await fn(); if (exito) avisar(exito(r)); await estado.recargar(); } catch (err) { avisar(err.message, 'error'); } finally { setOcupado(''); }
  }
  async function timbrar() {
    const ok = await confirmar({ titulo: 'Timbrar recibos (simulación)', accion: 'Timbrar',
      texto: `Se generará el CFDI de nómina de ${listos} recibo(s). En esta demostración el timbre es simulado: tiene el formato del SAT, pero no tiene validez fiscal.` });
    if (ok) hacer('timbrar', () => api.timbrar(idNomina), (r) => `${r.timbrados} recibo(s) timbrado(s)${r.con_errores.length ? `; ${r.con_errores.length} con datos faltantes` : ''}.`);
  }

  return (
    <section className="card cfdi">
      <div className="card-head">
        <div>
          <h2>Comprobantes fiscales (CFDI de nómina)</h2>
          <p className="sub">{timbrados} de {e.recibos.length} recibos timbrados · CFDI 4.0 con complemento de nómina 1.2</p>
        </div>
        <div className="head-actions">
          {timbrados > 0 && (
            <button className="btn small" disabled={ocupado === 'zip'} onClick={() => hacer('zip', () => api.cfdiZip(idNomina))}>
              {ocupado === 'zip' ? <Girando /> : <FolderArchive />} Descargar XML (ZIP)
            </button>
          )}
          {operar && pendientes.length > 0 && (
            <button className="btn small primary" disabled={!!ocupado || !listos || e.emisor_faltan.length > 0} onClick={timbrar}>
              {ocupado === 'timbrar' ? <Girando /> : <Stamp />} Timbrar {listos || ''} recibo(s)
            </button>
          )}
        </div>
      </div>
      <div className="aviso-simulado">Timbrado simulado para demostración: los XML no fueron certificados por un PAC y no tienen validez fiscal.</div>

      {e.emisor_faltan.length > 0 && (
        <div className="faltantes">
          <strong>Faltan datos fiscales de la empresa:</strong> {e.emisor_faltan.join(', ')}.
          {puede('SUPER_ADMIN', 'ADMIN_EMPRESA') && (
            <div className="fila-arreglo">
              <input placeholder="Registro patronal (11)" maxLength={11} value={fiscal.registro_patronal} onChange={(ev) => setFiscal({ ...fiscal, registro_patronal: ev.target.value.toUpperCase() })} />
              <input placeholder="C.P. (5)" maxLength={5} inputMode="numeric" value={fiscal.codigo_postal} onChange={(ev) => setFiscal({ ...fiscal, codigo_postal: ev.target.value.replace(/\D/g, '') })} />
              <button className="btn small" disabled={ocupado === 'fiscal'} onClick={() => hacer('fiscal', () => api.datosFiscalesEmpresa(idEmpresa, fiscal), () => 'Datos fiscales guardados')}>Guardar</button>
            </div>
          )}
        </div>
      )}

      {conFaltas.length > 0 && (
        <div className="faltantes">
          <strong>{conFaltas.length} recibo(s) no se pueden timbrar todavía:</strong>
          <ul>
            {conFaltas.map((r) => (
              <li key={r.id_empleado}>
                <Link to={`/empleados/${r.id_empleado}`}>{r.nombre}</Link>: falta {r.faltan.join(', ')}
                {r.faltan.includes('código postal del trabajador') && (
                  <span className="fila-arreglo">
                    <input placeholder="C.P." maxLength={5} inputMode="numeric" value={cps[r.id_empleado] ?? ''}
                      onChange={(ev) => setCps({ ...cps, [r.id_empleado]: ev.target.value.replace(/\D/g, '') })} />
                    <button className="btn small" disabled={ocupado === `cp-${r.id_empleado}`}
                      onClick={() => hacer(`cp-${r.id_empleado}`, () => api.codigoPostalEmpleado(r.id_empleado, cps[r.id_empleado]), () => 'Código postal guardado')}>Guardar</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// Lo que la nómina le cuesta a la empresa además de lo que recibe el trabajador:
// cuotas patronales del IMSS, fondo de retiro (Afore) e INFONAVIT
const DESTINO = { imss: 'IMSS', retiro: 'Afore', infonavit: 'INFONAVIT' };
function PanelCostoPatronal({ idNomina, idEmpresa, editable, extraordinaria, version }) {
  const { puede } = useAuth();
  const avisar = useAviso();
  const { datos: c, error, recargar } = useCarga(() => api.costoPatronal(idNomina), [idNomina, version]);
  const [abierto, setAbierto] = useState(null);
  const [prima, setPrima] = useState(null);
  const [guardando, setGuardando] = useState(false);
  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!c) return <section className="card"><Cargando filas={3} /></section>;
  const t = c.totales;
  const puedePrima = puede('SUPER_ADMIN', 'ADMIN_EMPRESA');

  async function guardarPrima(e) {
    e.preventDefault();
    setGuardando(true);
    try {
      await api.datosFiscalesEmpresa(idEmpresa, { prima_riesgo_trabajo: prima });
      avisar(editable ? 'Prima guardada. Vuelve a generar los sueldos para recalcular esta nómina.' : 'Prima guardada. Se aplicará en las siguientes nóminas.');
      setPrima(null);
      recargar();
    } catch (err) { avisar(err.message, 'error'); } finally { setGuardando(false); }
  }

  return (
    <section className="card costo-patronal">
      <div className="card-head">
        <div>
          <h2><Building2 aria-hidden="true" /> Costo para la empresa</h2>
          <p className="sub">Cuotas que paga el patrón y no se descuentan al trabajador: IMSS, fondo de retiro (Afore) e INFONAVIT</p>
        </div>
        <div className="prima-rt">
          {prima === null ? (
            <>
              <span>Prima de riesgo de trabajo <strong className="mono">{c.prima_riesgo?.toFixed(5)} %</strong></span>
              {puedePrima && <button className="btn small ghost" onClick={() => setPrima(String(c.prima_riesgo ?? ''))}><Pencil /> Cambiar</button>}
            </>
          ) : (
            <form onSubmit={guardarPrima} className="fila-arreglo">
              <label htmlFor="prima-rt">Prima %</label>
              <input id="prima-rt" type="number" step="0.00001" min="0.5" max="15" value={prima} onChange={(e) => setPrima(e.target.value)} autoFocus />
              <button className="btn small primary" disabled={guardando}>{guardando ? <Girando /> : <Save />} Guardar</button>
              <button type="button" className="btn small ghost" onClick={() => setPrima(null)}>Cancelar</button>
            </form>
          )}
        </div>
      </div>

      {c.pendientes > 0 && (
        <div className="faltantes">{c.pendientes} recibo(s) no tienen el cálculo patronal. {editable ? 'Pulsa “Generar sueldos, ISR e IMSS” para calcularlo.' : 'Se calculó con una versión anterior del sistema.'}</div>
      )}
      {extraordinaria ? (
        <p className="sub">El aguinaldo ya forma parte del salario diario integrado, así que esta nómina no genera cuotas patronales aparte.</p>
      ) : (
        <>
          <div className="costo-resumen">
            <div><span>Pagado a empleados</span><strong>{dinero(t.percepciones)}</strong></div>
            <div><span>IMSS patronal</span><strong>{dinero(t.imss)}</strong></div>
            <div><span>Fondo de retiro (Afore)</span><strong>{dinero(t.retiro)}</strong><small>Retiro 2 % + cesantía y vejez</small></div>
            <div><span>INFONAVIT 5 %</span><strong>{dinero(t.infonavit)}</strong><small>Va a la cuenta de vivienda de cada trabajador</small></div>
            <div className="total"><span>Costo total</span><strong>{dinero(t.costo_total)}</strong>
              <small>{t.percepciones > 0 ? `${((t.patronal / t.percepciones) * 100).toFixed(1)} % más que lo pagado` : ''}</small></div>
          </div>
          {t.credito_infonavit > 0 && (
            <p className="sub">Además se retuvieron <strong>{dinero(t.credito_infonavit)}</strong> de créditos INFONAVIT a los trabajadores; el patrón los entera junto con la aportación del 5 %.</p>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Empleado</th><th className="num">Percepciones</th><th className="num">IMSS</th><th className="num">Afore</th><th className="num">INFONAVIT</th><th className="num">Costo total</th><th></th></tr>
              </thead>
              <tbody>
                {c.empleados.map((e) => (
                  <Fragment key={e.id_empleado}>
                    <tr className="clic" onClick={() => setAbierto(abierto === e.id_empleado ? null : e.id_empleado)} aria-expanded={abierto === e.id_empleado}>
                      <td>
                        <strong>{e.nombre}</strong>
                        <small className="block">{e.numero_empleado}{e.sbc ? ` · SBC ${dinero(e.sbc)}` : ''}{e.credito_infonavit ? ' · con crédito INFONAVIT' : ''}</small>
                      </td>
                      <td className="num">{dinero(e.percepciones)}</td>
                      <td className="num">{dinero(e.imss)}</td>
                      <td className="num">{dinero(e.retiro)}</td>
                      <td className="num">{dinero(e.infonavit)}</td>
                      <td className="num"><strong>{dinero(e.costo_total)}</strong></td>
                      <td><span className="chev" aria-hidden="true">{abierto === e.id_empleado ? <ChevronUp /> : <ChevronDown />}</span></td>
                    </tr>
                    {abierto === e.id_empleado && (
                      <tr className="sub-row">
                        <td colSpan="7">
                          {e.cuotas.length ? (
                            <table className="compact conceptos">
                              <tbody>
                                {e.cuotas.map((q) => (
                                  <tr key={q.clave}>
                                    <td>{q.ramo}{q.clave === 'ceav' && e.ceav_rango ? <small className="block">Rango {e.ceav_rango}</small> : null}</td>
                                    <td><Badge tono={q.grupo === 'imss' ? 'muted' : 'ok'}>{DESTINO[q.grupo]}</Badge></td>
                                    <td className="num mono">{q.tasa == null ? '' : `${q.tasa} %`}</td>
                                    <td className="num"><small>{dinero(q.base_diaria)} × {q.dias} días</small></td>
                                    <td className="num">{dinero(q.importe)}</td>
                                  </tr>
                                ))}
                                {e.credito_infonavit && (
                                  <tr>
                                    <td colSpan="3">Crédito INFONAVIT {e.credito_infonavit.numero} (se descuenta al trabajador)<small className="block">{e.credito_infonavit.formula}{e.credito_infonavit.nota ? ` · ${e.credito_infonavit.nota}` : ''}</small></td>
                                    <td className="num"><small>{e.credito_infonavit.aplicado ? 'Descontado' : 'No aplicado en esta nómina'}</small></td>
                                    <td className="num">−{dinero(e.credito_infonavit.aplicado ? e.credito_infonavit.importe : 0)}</td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          ) : <p className="sub">{e.nota ?? 'Sin cálculo patronal.'}</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
