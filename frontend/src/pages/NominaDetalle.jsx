import { ArrowLeft } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAviso, useConfirmar, Cargando, ErrorCarga, Girando } from '../components/UI.jsx';
import { Sparkles, Calculator, ChevronDown, ChevronUp, Trash2, Save, FileDown, FileSpreadsheet, FileCode2, Stamp, FolderArchive } from 'lucide-react';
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

      <section className="card">
        <div className="card-head">
          <h2>Recibos por empleado</h2>
          {n.recibos.length > 0 && (
            <div className="head-actions">
              <button className="btn small" disabled={ocupado === 'excel'} onClick={() => descargarPDF('excel', () => api.calculoExcel(id))}
                title="Hoja con el cálculo de ISR e IMSS de cada empleado, para que la revise el contador">
                {ocupado === 'excel' ? <Girando /> : <FileSpreadsheet />} Cálculo ISR/IMSS (Excel)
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
