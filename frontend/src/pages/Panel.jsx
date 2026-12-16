import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ChevronRight, PlugZap } from 'lucide-react';
import { api } from '../services/api.js';
import { useCarga } from '../hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import Badge from '../components/Badge.jsx';
import { Cargando, ErrorCarga, Girando } from '../components/UI.jsx';
import { dinero, fecha } from '../utils.js';
import { GraficaCosto, GraficaAsistencias, GraficaAlertas, colorEmpresa } from '../components/Graficas.jsx';

const Metrica = ({ label, valor, tono, to }) => {
  const contenido = <><strong>{valor}</strong><span>{label}</span></>;
  const clase = `metric ${valor > 0 && tono ? tono : ''}`;
  return to ? <Link to={to} className={clase}>{contenido}</Link> : <div className={clase}>{contenido}</div>;
};

// Estado de la IA; el dueño del despacho puede probar la conexión
function TarjetaIA({ configurada }) {
  const { puede } = useAuth();
  const [prueba, setPrueba] = useState(null);
  const [probando, setProbando] = useState(false);
  const esAdmin = puede('SUPER_ADMIN');
  const estado = useCarga(() => (esAdmin ? api.estadoIA() : Promise.resolve(null)), [esAdmin]);
  const info = estado.datos;

  async function probar() {
    setProbando(true);
    try { setPrueba(await api.probarIA()); } catch (e) { setPrueba({ ok: false, mensaje: e.message }); } finally { setProbando(false); }
  }

  return (
    <section className="card">
      <div className="ia-estado">
        <div>
          <span className="ia-icono"><Sparkles /></span>
          <div>
            <h2 style={{ margin: 0 }}>Auditoría con IA</h2>
            <p className="sub" style={{ marginTop: 2, fontSize: '0.88rem' }}>
              {configurada
                ? <>Activa{info ? <> con {info.proveedor} ({info.modelo}){info.gratuito ? ', plan gratuito' : ''}</> : ''}. Las reglas revisan cada recibo y la IA explica los casos sospechosos sin recibir nombres ni CURP.</>
                : <>Sin configurar: la auditoría funciona solo con reglas. Agrega <code>GEMINI_API_KEY</code> en el servidor para activar la IA gratuita.</>}
            </p>
          </div>
        </div>
        {esAdmin && configurada && (
          <button className="btn" onClick={probar} disabled={probando}>{probando ? <Girando /> : <PlugZap />} Probar conexión</button>
        )}
      </div>
      {prueba && (
        <div className={`${prueba.ok ? 'ok-box' : 'alert-box'} top`}>
          {prueba.ok ? `Respondió en ${(prueba.ms / 1000).toFixed(1)} s: “${prueba.mensaje}”` : `No respondió: ${prueba.mensaje}`}
        </div>
      )}
    </section>
  );
}

export default function Panel() {
  const { usuario, empresas } = useAuth();
  const puedeVerPermisos = usuario.rol === 'SUPER_ADMIN';
  const [idEmpresa, setIdEmpresa] = useState('');
  const { datos, error, recargar } = useCarga(() => api.panel());
  const graficas = useCarga(() => api.graficas({ id_empresa: idEmpresa }), [idEmpresa]);
  const veInventario = ['SUPER_ADMIN', 'ADMIN_EMPRESA'].includes(usuario.rol);
  const inventario = useCarga(() => (veInventario ? api.resumenInventario() : Promise.resolve(null)), [veInventario]);

  if (error) return <ErrorCarga error={error} reintentar={recargar} />;
  const total = (k) => datos?.empresas.reduce((t, e) => t + e[k], 0) ?? 0;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{usuario.id_empleado ? `Hola, ${usuario.nombre.split(' ')[0]}` : 'Panel general'}</h1>
          <p className="sub">{datos ? `Personal, nómina${veInventario ? ' e inventario' : ''} de ${datos.empresas.length} empresa${datos.empresas.length === 1 ? '' : 's'}` : 'Cargando resumen…'}</p>
        </div>
        {empresas?.length > 1 && (
          <label className="panel-filtro">
            <span className="sr-only">Empresa para las gráficas</span>
            <select value={idEmpresa} onChange={(e) => setIdEmpresa(e.target.value)}>
              <option value="">Todas las empresas</option>
              {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
            </select>
          </label>
        )}
      </header>

      {!datos ? <section className="card"><Cargando filas={6} /></section> : (
        <>
          <section className="stats four">
            <div className="stat"><span>Empleados activos</span><strong>{total('empleados_activos')}</strong></div>
            <div className={`stat ${total('alertas_pendientes') ? 'alert' : ''}`}><span>Alertas de nómina sin revisar</span><strong>{total('alertas_pendientes')}</strong></div>
            <div className={`stat ${total('permisos_pendientes') ? 'warn' : ''}`}><span>Permisos por aprobar</span><strong>{total('permisos_pendientes')}</strong></div>
            <div className={`stat ${total('contratos_vencidos') ? 'alert' : ''}`}><span>Contratos vencidos</span><strong>{total('contratos_vencidos')}</strong></div>
          </section>

          {inventario.datos?.almacenes > 0 && (
            <section className="stats panel-inventario">
              <Link to="/inventario/faltantes" className={`stat ${Number(inventario.datos.faltante_30d) > 0 ? 'alert' : ''}`}>
                <span>Mercancía faltante (30 días)</span><strong className="small">{dinero(inventario.datos.faltante_30d)}</strong>
                <small>Ver quién estaba en turno</small>
              </Link>
              <Link to="/inventario/faltantes" className={`stat ${Number(inventario.datos.merma_30d) > 0 ? 'warn' : ''}`}>
                <span>Mermas declaradas (30 días)</span><strong className="small">{dinero(inventario.datos.merma_30d)}</strong>
              </Link>
              <Link to="/inventario?bajo=1" className={`stat ${inventario.datos.bajo_minimo ? 'warn' : ''}`}>
                <span>Productos bajo el mínimo</span><strong className="small">{inventario.datos.bajo_minimo}</strong>
              </Link>
              <Link to="/inventario" className="stat">
                <span>Inventario al costo</span><strong className="small">{dinero(inventario.datos.valor_inventario)}</strong>
              </Link>
            </section>
          )}

          {graficas.error ? <ErrorCarga error={graficas.error} reintentar={graficas.recargar} /> : !graficas.datos ? (
            <section className="card"><Cargando filas={5} /></section>
          ) : (
            <div className="graficas" style={{ opacity: graficas.cargando ? 0.6 : 1 }}>
              <GraficaCosto filas={graficas.datos.costo} empresas={empresas} />
              <GraficaAlertas filas={graficas.datos.alertas} tipos={graficas.datos.alertas_tipo} />
              <div className="ancha"><GraficaAsistencias filas={graficas.datos.asistencias} /></div>
            </div>
          )}

          <TarjetaIA configurada={datos.ia_configurada} />

          <div className="empresa-grid">
            {datos.empresas.map((e) => (
              <section key={e.id_empresa} className="card">
                <div className="empresa-head">
                  <div>
                    <h2>{empresas?.length > 1 && <i style={{ background: colorEmpresa(e.id_empresa, empresas) }} aria-hidden="true" />}{e.nombre_comercial}</h2>
                    <small className="mono muted">{e.rfc}</small>
                  </div>
                  {e.ultima_nomina && <Badge>{e.ultima_nomina.estatus}</Badge>}
                </div>
                {e.ultima_nomina ? (
                  <Link to={`/nominas/${e.ultima_nomina.id_nomina}`} className="nomina-link">
                    {e.ultima_nomina.periodo_nombre}, pago el {fecha(e.ultima_nomina.fecha_pago)} <ChevronRight />
                  </Link>
                ) : <p className="sub" style={{ margin: '10px 0 14px', fontSize: '0.86rem' }}>Sin nóminas registradas</p>}
                <div className="metrics">
                  <Metrica label="Empleados" valor={e.empleados_activos} to="/empleados" />
                  <Metrica label="Alertas" valor={e.alertas_pendientes} tono="danger" to="/alertas" />
                  <Metrica label="Permisos" valor={e.permisos_pendientes} tono="warn" to={puedeVerPermisos ? '/permisos' : undefined} />
                  <Metrica label="Faltas y retardos, 30 días" valor={e.incidencias_30d} tono="warn" to="/asistencias" />
                  <Metrica label="Contratos vencidos" valor={e.contratos_vencidos} tono="danger" to="/empleados" />
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
