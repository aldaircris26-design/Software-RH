import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, CalendarCheck, CalendarClock, Banknote, Sparkles, FolderTree,
  ShieldCheck, DatabaseBackup, LogOut, IdCard, X, Info, ShieldAlert, Boxes, ClipboardCheck, SearchCheck, Palmtree, HeartHandshake, Calculator, FileSpreadsheet,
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

// Grupos del riel; entre grupo y grupo va una línea divisoria
const GRUPOS = [
  [
    { to: '/panel', label: 'Panel', icono: LayoutDashboard, roles: STAFF },
    { to: '/empleados', label: 'Empleados', icono: Users, roles: STAFF },
    { to: '/asistencias', label: 'Asistencias', icono: CalendarCheck, roles: STAFF },
    { to: '/permisos', label: 'Permisos', icono: CalendarClock, roles: STAFF },
    { to: '/rh', label: 'RH', titulo: 'Recursos humanos', icono: HeartHandshake, roles: STAFF },
  ],
  [
    { to: '/nominas', label: 'Nóminas', icono: Banknote, roles: STAFF },
    { to: '/costos', label: 'Costos', titulo: 'Costos por sucursal', icono: Calculator, roles: STAFF },
    { to: '/alertas', label: 'Alertas', titulo: 'Alertas de auditoría', icono: Sparkles, roles: STAFF, contador: true },
  ],
  [
    { to: '/inventario', label: 'Inventario', titulo: 'Existencias y movimientos', icono: Boxes, roles: INVENTARIO },
    { to: '/inventario/conteos', label: 'Conteos', titulo: 'Conteos por turno', icono: ClipboardCheck, roles: INVENTARIO },
    { to: '/inventario/faltantes', label: 'Faltantes', titulo: 'Faltantes y responsables', icono: SearchCheck, roles: DIRECCION },
  ],
  [
    { to: '/catalogos', label: 'Catálogos', icono: FolderTree, roles: STAFF },
    { to: '/importar', label: 'Importar', titulo: 'Carga desde Excel', icono: FileSpreadsheet, roles: ['SUPER_ADMIN', 'ADMIN_EMPRESA'] },
    { to: '/usuarios', label: 'Usuarios', titulo: 'Usuarios y sesiones', icono: ShieldCheck, roles: ['SUPER_ADMIN'] },
    { to: '/respaldos', label: 'Respaldos', icono: DatabaseBackup, roles: ['SUPER_ADMIN'] },
  ],
];

const iniciales = (nombre = '') => nombre.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const hoy = () => new Date().toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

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

  // Portal personal para quien tiene un empleado ligado (empleado, almacén, RH…)
  const portal = usuario.id_empleado ? [{ to: '/mi-portal', label: 'Mi portal', titulo: 'Mi portal', icono: Palmtree }] : [];
  const grupos = esEmpleado
    ? [[
        ...portal,
        { to: `/empleados/${usuario.id_empleado}`, label: 'Mi ficha', icono: IdCard },
        { to: '/permisos', label: 'Permisos', titulo: 'Mis permisos', icono: CalendarClock },
      ]]
    : [...(portal.length ? [portal] : []),
      ...GRUPOS.map((g) => g.filter((i) => puede(...i.roles))).filter((g) => g.length)];

  // Título de la sección actual para la barra superior
  // (la ruta más larga que coincide: /inventario/conteos/5 es "Conteos", no "Inventario")
  const actual = grupos.flat()
    .filter((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]
    ?? (pathname === '/perfil' ? { label: 'Mi perfil' } : null);
  const numEmpresas = empresas?.length || null;

  return (
    <div className="shell">
      <nav className="rail" aria-label="Menú principal">
        <Link to="/" className="rail-marca" aria-label="Nexora Systems RH, inicio"><IsotipoNexora size={38} /></Link>
        {grupos.map((g, n) => (
          <div key={n} style={{ display: 'contents' }}>
            {n > 0 && <span className="rail-sep" aria-hidden="true" />}
            {g.map(({ to, label, titulo, icono: Icono, contador }) => (
              <NavLink key={to} to={to} end={to === '/empleados' || to === '/inventario'} className="rail-link" title={titulo ?? label}>
                <Icono aria-hidden="true" />
                {label}
                {contador && pendientes > 0 && <span className="contador" aria-label={`${pendientes} sin revisar`}>{pendientes}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <header className="topbar">
        <div className="ruta">
          <span className="prompt" aria-hidden="true">~/</span>
          <span className="muted ruta-raiz">Nexora Systems RH</span>
          {actual && <><span className="ruta-raiz" aria-hidden="true">/</span><strong>{actual.titulo ?? actual.label}</strong></>}
        </div>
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

      <footer className="statusbar" aria-label="Estado de la sesión">
        <SesionMonitor />
        <span>rol <span className="on">{usuario.rol}</span></span>
        {numEmpresas !== null && <span>{numEmpresas} empresa{numEmpresas === 1 ? '' : 's'}</span>}
        <span>{hoy()}</span>
      </footer>
    </div>
  );
}
