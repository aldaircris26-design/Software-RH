import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, CalendarCheck, CalendarClock, Banknote, Sparkles, FolderTree,
  ShieldCheck, DatabaseBackup, LogOut, IdCard, X, Info, ShieldAlert,
} from 'lucide-react';
import { useAuth, ROLES } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import SesionMonitor from './SesionMonitor.jsx';

const STAFF = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'];

// Grupos del riel; entre grupo y grupo va una línea divisoria
const GRUPOS = [
  [
    { to: '/panel', label: 'Panel', icono: LayoutDashboard, roles: STAFF },
    { to: '/empleados', label: 'Empleados', icono: Users, roles: STAFF },
    { to: '/asistencias', label: 'Asistencias', icono: CalendarCheck, roles: STAFF },
    { to: '/permisos', label: 'Permisos', icono: CalendarClock, roles: STAFF },
  ],
  [
    { to: '/nominas', label: 'Nóminas', icono: Banknote, roles: STAFF },
    { to: '/alertas', label: 'Alertas', titulo: 'Alertas de auditoría', icono: Sparkles, roles: STAFF, contador: true },
  ],
  [
    { to: '/catalogos', label: 'Catálogos', icono: FolderTree, roles: STAFF },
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

  // Alertas sin revisar: contador en el riel y en la barra superior
  useEffect(() => {
    if (esEmpleado) return;
    api.alertas({ revisada: 'false' }).then((l) => setPendientes(l.length)).catch(() => {});
  }, [pathname, esEmpleado]);

  const grupos = esEmpleado
    ? [[
        { to: `/empleados/${usuario.id_empleado}`, label: 'Mi ficha', icono: IdCard },
        { to: '/permisos', label: 'Permisos', titulo: 'Mis permisos', icono: CalendarClock },
      ]]
    : GRUPOS.map((g) => g.filter((i) => puede(...i.roles))).filter((g) => g.length);

  // Título de la sección actual para la barra superior
  const actual = grupos.flat().find((i) => pathname === i.to || (i.to !== '/' && pathname.startsWith(`${i.to}/`)))
    ?? (pathname === '/perfil' ? { label: 'Mi perfil' } : null);
  const numEmpresas = empresas?.length || null;

  return (
    <div className="shell">
      <nav className="rail" aria-label="Menú principal">
        <Link to="/" className="rail-marca" aria-label="AdminRHN, inicio"><span className="brand-mark">RH</span></Link>
        {grupos.map((g, n) => (
          <div key={n} style={{ display: 'contents' }}>
            {n > 0 && <span className="rail-sep" aria-hidden="true" />}
            {g.map(({ to, label, titulo, icono: Icono, contador }) => (
              <NavLink key={to} to={to} end={to === '/empleados'} className="rail-link" title={titulo ?? label}>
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
          <span className="muted ruta-raiz">AdminRHN</span>
          {actual && <><span className="ruta-raiz" aria-hidden="true">/</span><strong>{actual.titulo ?? actual.label}</strong></>}
        </div>
        <div className="topbar-der">
          {!esEmpleado && pendientes !== null && (
            <Link to="/alertas" className={`chip-alertas ${pendientes ? '' : 'limpio'}`}>
              {pendientes ? <ShieldAlert aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
              {pendientes ? <><b>{pendientes}</b><span className="chip-texto"> por revisar</span></> : <span className="chip-texto">Nómina sin alertas</span>}
            </Link>
          )}
          <NavLink to="/perfil" className="user-card" title="Mi perfil">
            <span className="avatar">{iniciales(usuario.nombre)}</span>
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
