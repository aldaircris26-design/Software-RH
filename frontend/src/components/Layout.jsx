import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, CalendarCheck, CalendarClock, Banknote, Sparkles, FolderTree, ShieldCheck, DatabaseBackup, LogOut,
  IdCard, X, Info, ShieldAlert, Boxes, ClipboardCheck, SearchCheck, Palmtree, HeartHandshake, Calculator, FileSpreadsheet,
  BellRing, Wallet, Package, Settings2, UserRound, ChevronDown, Menu, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { useAuth, ROLES } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import SesionMonitor from './SesionMonitor.jsx';
import BotonTema from './BotonTema.jsx';
import { AvatarEmpleado } from './Foto.jsx';
import { IsotipoNexora } from './MarcaNexora.jsx';

const STAFF = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'];
const INVENTARIO = ['SUPER_ADMIN', 'ADMIN_EMPRESA', 'ALMACEN'];
const DIRECCION = ['SUPER_ADMIN', 'ADMIN_EMPRESA'];
const PERMISOS = ['SUPER_ADMIN', 'EMPLEADO', 'ALMACEN']; // la bandeja la decide el dueño; cada empleado ve las suyas

// Secciones del menú: se despliegan al tocarlas y muestran sus apartados
const SECCIONES = [
  { id: 'rh', label: 'Recursos humanos', icono: HeartHandshake, items: [
    { to: '/empleados', label: 'Empleados', icono: Users, roles: STAFF },
    { to: '/asistencias', label: 'Asistencias', icono: CalendarCheck, roles: STAFF },
    { to: '/permisos', label: 'Permisos', titulo: 'Permisos e incapacidades', icono: CalendarClock, roles: ['SUPER_ADMIN'] },
    { to: '/rh', label: 'Pendientes y avisos', titulo: 'Recursos humanos', icono: BellRing, roles: STAFF },
  ] },
  { id: 'nomina', label: 'Nómina', icono: Banknote, items: [
    { to: '/nominas', label: 'Nóminas', icono: Wallet, roles: STAFF },
    { to: '/costos', label: 'Costos por sucursal', icono: Calculator, roles: STAFF },
    { to: '/alertas', label: 'Alertas de auditoría', icono: Sparkles, roles: STAFF, contador: true },
  ] },
  { id: 'inventario', label: 'Inventario', icono: Boxes, items: [
    { to: '/inventario', label: 'Existencias', titulo: 'Existencias y movimientos', icono: Package, roles: INVENTARIO },
    { to: '/inventario/conteos', label: 'Conteos por turno', icono: ClipboardCheck, roles: INVENTARIO },
    { to: '/inventario/faltantes', label: 'Faltantes', titulo: 'Faltantes y responsables', icono: SearchCheck, roles: DIRECCION },
  ] },
  { id: 'admin', label: 'Administración', icono: Settings2, items: [
    { to: '/catalogos', label: 'Catálogos', icono: FolderTree, roles: STAFF },
    { to: '/importar', label: 'Importar de Excel', titulo: 'Carga desde Excel', icono: FileSpreadsheet, roles: DIRECCION },
    { to: '/usuarios', label: 'Usuarios', titulo: 'Usuarios y sesiones', icono: ShieldCheck, roles: ['SUPER_ADMIN'] },
    { to: '/respaldos', label: 'Respaldos', icono: DatabaseBackup, roles: ['SUPER_ADMIN'] },
  ] },
];
const coincide = (pathname, to) => pathname === to || pathname.startsWith(`${to}/`);

const iniciales = (nombre = '') => nombre.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export default function Layout() {
  const { usuario, empresas, salir, puede, aviso, setAviso } = useAuth();
  const { pathname } = useLocation();
  const [pendientes, setPendientes] = useState(null);
  const esEmpleado = usuario.rol === 'EMPLEADO';
  const veAlertas = STAFF.includes(usuario.rol);

  // Alertas sin revisar: contador en el riel y en la barra superior
  useEffect(() => {
    if (!veAlertas) return;
    api.alertas({ revisada: 'false' }).then((l) => setPendientes(l.length)).catch(() => {});
  }, [pathname, veAlertas]);

  // En celular las tablas se vuelven tarjetas: cada celda toma el nombre de su columna
  useEffect(() => {
    const contenido = document.querySelector('.content');
    if (!contenido) return undefined;
    const etiquetar = () => contenido.querySelectorAll('table').forEach((t) => {
      const titulos = [...t.querySelectorAll(':scope > thead th')].map((th) => th.textContent.trim());
      t.querySelectorAll(':scope > tbody > tr').forEach((tr) => {
        [...tr.children].forEach((td, i) => { if (titulos[i] !== undefined && td.dataset.label !== titulos[i]) td.dataset.label = titulos[i]; });
      });
    });
    etiquetar();
    const obs = new MutationObserver(etiquetar);
    obs.observe(contenido, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  // Accesos sueltos arriba; el resto en secciones desplegables
  // Mismo menú para todos los roles: cada quien ve solo las secciones y apartados que le tocan
  const sueltos = puede(...STAFF) ? [{ to: '/panel', label: 'Panel', icono: LayoutDashboard }] : [];
  const miEspacio = {
    id: 'mi', label: 'Mi espacio', icono: UserRound, items: [
      ...(usuario.id_empleado ? [{ to: '/mi-portal', label: 'Mi portal', icono: Palmtree }] : []),
      ...(esEmpleado ? [{ to: `/empleados/${usuario.id_empleado}`, label: 'Mi ficha', icono: IdCard }] : []),
      ...(!puede('SUPER_ADMIN') && PERMISOS.includes(usuario.rol) ? [{ to: '/permisos', label: 'Mis permisos', icono: CalendarClock }] : []),
    ],
  };
  const secciones = [miEspacio, ...SECCIONES
    .map((sec) => ({ ...sec, items: sec.items.filter((i) => puede(...i.roles)) }))]
    .filter((sec) => sec.items.length);
  const todos = [...sueltos, ...secciones.flatMap((sec) => sec.items)];

  // Secciones abiertas: la del apartado actual siempre se abre; el resto se recuerda en este navegador
  const [abiertas, setAbiertas] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('nexora_menu') ?? '[]')); } catch { return new Set(); }
  });
  const [menuMovil, setMenuMovil] = useState(false);
  // Menú superior (diseño con barra arriba): qué sección tiene abierta su lista
  const [desplegado, setDesplegado] = useState(null);
  useEffect(() => {
    if (!desplegado) return undefined;
    const fuera = (ev) => { if (!ev.target.closest?.('.nav-secciones')) setDesplegado(null); };
    const tecla = (ev) => ev.key === 'Escape' && setDesplegado(null);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [desplegado]);
  // En computadora el menú se puede esconder y dejar solo los íconos
  const [corto, setCorto] = useState(() => { try { return localStorage.getItem('nexora_menu_corto') === '1'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem('nexora_menu_corto', corto ? '1' : '0'); } catch { /* sin almacenamiento */ } }, [corto]);
  const esMovil = () => window.matchMedia('(max-width: 860px)').matches;
  const botonMenu = () => (esMovil() ? setMenuMovil(true) : setCorto((c) => !c));
  // Con el menú corto, tocar una sección lo vuelve a abrir mostrando sus apartados
  const tocarSeccion = (id) => {
    if (corto && !esMovil()) { setCorto(false); setAbiertas((a) => new Set([...a, id])); return; }
    alternar(id);
  };
  const seccionActual = secciones.find((sec) => sec.items.some((i) => coincide(pathname, i.to)))?.id;
  useEffect(() => {
    setMenuMovil(false);
    setDesplegado(null);
    if (seccionActual && !abiertas.has(seccionActual)) setAbiertas((a) => new Set([...a, seccionActual]));
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem('nexora_menu', JSON.stringify([...abiertas])); } catch { /* sin almacenamiento */ } }, [abiertas]);
  const alternar = (id) => setAbiertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // Título de la sección actual para la barra superior (la ruta más larga que coincide)
  const actual = todos.filter((i) => coincide(pathname, i.to)).sort((x, y) => y.to.length - x.to.length)[0]
    ?? (pathname === '/perfil' ? { label: 'Mi perfil' } : null);
  const padre = secciones.find((sec) => sec.id === seccionActual)?.label ?? null;
  const enlace = ({ to, label, titulo, icono: Icono, contador }) => (
    <NavLink key={to} to={to} end={to === '/empleados' || to === '/inventario'} className="menu-item" title={titulo ?? label}>
      <Icono aria-hidden="true" />
      <span>{label}</span>
      {contador && pendientes > 0 && <span className="contador" aria-label={`${pendientes} sin revisar`}>{pendientes}</span>}
    </NavLink>
  );

  return (
    <div className={`shell ${corto ? 'menu-corto' : ''}`}>
      <nav className={`menu-lateral ${menuMovil ? 'abierto' : ''}`} aria-label="Menú principal">
        <div className="menu-arriba">
          <Link to="/" className="menu-marca" aria-label="Nexora Systems RH, inicio">
            <IsotipoNexora size={36} />
            <span><strong>Nexora</strong><small>Systems RH</small></span>
          </Link>
          <button type="button" className="icon-btn menu-cerrar" onClick={() => setMenuMovil(false)} aria-label="Cerrar menú"><X /></button>
        </div>
        <div className="menu-sueltos">{sueltos.map(enlace)}</div>
        {secciones.map((sec) => {
          const abierta = abiertas.has(sec.id);
          const Icono = sec.icono;
          const avisoSec = sec.items.some((i) => i.contador) && pendientes > 0;
          return (
            <div key={sec.id} className={`menu-seccion ${abierta ? 'abierta' : ''} ${seccionActual === sec.id ? 'actual' : ''}`}>
              <button type="button" className="menu-cabeza" onClick={() => tocarSeccion(sec.id)} aria-expanded={abierta} aria-controls={`menu-${sec.id}`} title={sec.label}>
                <Icono aria-hidden="true" />
                <span>{sec.label}</span>
                {!abierta && avisoSec && <span className="punto" aria-label="Hay alertas sin revisar" />}
                <ChevronDown className="flecha" aria-hidden="true" />
              </button>
              <div className="menu-hijos" id={`menu-${sec.id}`} inert={abierta ? undefined : ''}>
                <div className="menu-hijos-dentro">{sec.items.map(enlace)}</div>
              </div>
            </div>
          );
        })}
      </nav>
      {menuMovil && <button className="menu-velo" aria-label="Cerrar menú" onClick={() => setMenuMovil(false)} />}

      <header className="topbar">
        <button className="icon-btn boton-menu" onClick={botonMenu} aria-label={corto ? 'Mostrar menú' : 'Esconder menú'} title={corto ? 'Mostrar menú' : 'Esconder menú'}>
          <Menu className="solo-movil" />
          {corto ? <PanelLeftOpen className="solo-escritorio" /> : <PanelLeftClose className="solo-escritorio" />}
        </button>
        <Link to="/" className="marca-superior" aria-label="Nexora Systems RH, inicio">
          <IsotipoNexora size={30} />
          <span>Nexora <small>RH</small></span>
        </Link>
        <nav className="nav-secciones" aria-label="Secciones">
          {sueltos.map(({ to, label }) => <NavLink key={to} to={to} className="nav-sec">{label}</NavLink>)}
          {secciones.map((sec) => (
            <div key={sec.id} className="nav-sec-grupo">
              <button type="button" className={`nav-sec ${seccionActual === sec.id ? 'active' : ''}`} aria-expanded={desplegado === sec.id}
                onClick={() => setDesplegado(desplegado === sec.id ? null : sec.id)}>
                {sec.label}
                {sec.items.some((i) => i.contador) && pendientes > 0 && <span className="punto" aria-label="Hay alertas sin revisar" />}
                <ChevronDown aria-hidden="true" />
              </button>
              {desplegado === sec.id && <div className="nav-desplegable">{sec.items.map(enlace)}</div>}
            </div>
          ))}
        </nav>
        <nav className="ruta" aria-label="Ubicación">
          {padre && <><span className="padre ruta-raiz">{padre}</span><span className="sep ruta-raiz" aria-hidden="true">/</span></>}
          <strong>{actual ? (actual.titulo ?? actual.label) : 'Nexora Systems RH'}</strong>
        </nav>
        <div className="topbar-der">
          {veAlertas && pendientes !== null && (
            <Link to="/alertas" className={`chip-alertas ${pendientes ? '' : 'limpio'}`}>
              {pendientes ? <ShieldAlert aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
              {pendientes ? <><b>{pendientes}</b><span className="chip-texto"> por revisar</span></> : <span className="chip-texto">Nómina sin alertas</span>}
            </Link>
          )}
          <BotonTema />
          <NavLink to="/perfil" className="user-card" title="Mi perfil">
            {usuario.id_empleado
              ? <AvatarEmpleado id={usuario.id_empleado} persona={iniciales(usuario.nombre)} />
              : <span className="avatar">{iniciales(usuario.nombre)}</span>}
            <span>
              <strong>{usuario.nombre}</strong>
              <small>{ROLES[usuario.rol]}</small>
            </span>
          </NavLink>
          <button className="icon-btn" onClick={() => salir()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut /></button>
        </div>
      </header>

      {seccionActual && (
        <nav className="subnav" aria-label={`Apartados de ${padre}`}>
          {secciones.find((sec) => sec.id === seccionActual).items.map(({ to, label, contador }) => (
            <NavLink key={to} to={to} end={to === '/empleados' || to === '/inventario'} className="subnav-item">
              {label}{contador && pendientes > 0 && <span className="contador">{pendientes}</span>}
            </NavLink>
          ))}
        </nav>
      )}

      <main className="content">
        {aviso && (
          <div className="info-box closable">
            <Info />
            <span>{aviso.texto}</span>
            <button className="icon-btn" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X /></button>
          </div>
        )}
        <Outlet />
      </main>

      {/* Solo se ve cuando la sesión está por cerrarse */}
      <SesionMonitor />
    </div>
  );
}
