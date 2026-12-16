import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import CambioObligatorio from './pages/CambioObligatorio.jsx';
import Panel from './pages/Panel.jsx';
import EmpleadosPage from './pages/EmpleadosPage.jsx';
import EmpleadoNuevo from './pages/EmpleadoNuevo.jsx';
import EmpleadoFicha from './pages/EmpleadoFicha.jsx';
import Catalogos from './pages/Catalogos.jsx';
import Asistencias from './pages/Asistencias.jsx';
import Permisos from './pages/Permisos.jsx';
import Nominas from './pages/Nominas.jsx';
import NominaDetalle from './pages/NominaDetalle.jsx';
import Alertas from './pages/Alertas.jsx';
import Usuarios from './pages/Usuarios.jsx';
import Respaldos from './pages/Respaldos.jsx';
import Perfil from './pages/Perfil.jsx';
import Inventario from './pages/Inventario.jsx';
import Conteos from './pages/Conteos.jsx';
import ConteoDetalle from './pages/ConteoDetalle.jsx';
import Faltantes from './pages/Faltantes.jsx';
import MiPortal from './pages/MiPortal.jsx';
import RecursosHumanos from './pages/RecursosHumanos.jsx';
import Costos from './pages/Costos.jsx';
import Importar from './pages/Importar.jsx';
import Bienvenida from './pages/Bienvenida.jsx';

const STAFF = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'];
const INVENTARIO = ['SUPER_ADMIN', 'ADMIN_EMPRESA', 'ALMACEN'];
const DIRECCION = ['SUPER_ADMIN', 'ADMIN_EMPRESA'];

function Solo({ roles, children }) {
  const { puede } = useAuth();
  return puede(...roles) ? children : <Navigate to="/" replace />;
}

export default function App() {
  const { usuario } = useAuth();
  const { pathname } = useLocation();

  // Enlace de bienvenida para nuevos ingresos: público, con o sin sesión iniciada
  if (pathname.startsWith('/bienvenida/')) {
    return <Routes><Route path="/bienvenida/:token" element={<Bienvenida />} /></Routes>;
  }

  if (!usuario) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  // Cuenta nueva o contraseña restablecida: primero debe elegir una contraseña propia
  if (usuario.debe_cambiar_password) return <CambioObligatorio />;

  const inicio = usuario.rol === 'EMPLEADO' ? '/mi-portal'
    : usuario.rol === 'ALMACEN' ? '/inventario' : '/panel';

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to={inicio} replace />} />
        <Route path="/panel" element={<Solo roles={STAFF}><Panel /></Solo>} />
        <Route path="/empleados" element={<Solo roles={STAFF}><EmpleadosPage /></Solo>} />
        <Route path="/empleados/nuevo" element={<Solo roles={STAFF}><EmpleadoNuevo /></Solo>} />
        <Route path="/empleados/:id" element={<EmpleadoFicha />} />
        <Route path="/catalogos" element={<Solo roles={STAFF}><Catalogos /></Solo>} />
        <Route path="/asistencias" element={<Solo roles={STAFF}><Asistencias /></Solo>} />
        <Route path="/permisos" element={<Solo roles={['SUPER_ADMIN', 'EMPLEADO', 'ALMACEN']}><Permisos /></Solo>} />
        <Route path="/importar" element={<Solo roles={['SUPER_ADMIN', 'ADMIN_EMPRESA']}><Importar /></Solo>} />
        <Route path="/costos" element={<Solo roles={STAFF}><Costos /></Solo>} />
        <Route path="/rh" element={<Solo roles={STAFF}><RecursosHumanos /></Solo>} />
        <Route path="/nominas" element={<Solo roles={STAFF}><Nominas /></Solo>} />
        <Route path="/nominas/:id" element={<Solo roles={STAFF}><NominaDetalle /></Solo>} />
        <Route path="/alertas" element={<Solo roles={STAFF}><Alertas /></Solo>} />
        <Route path="/usuarios" element={<Solo roles={['SUPER_ADMIN']}><Usuarios /></Solo>} />
        <Route path="/respaldos" element={<Solo roles={['SUPER_ADMIN']}><Respaldos /></Solo>} />
        <Route path="/inventario" element={<Solo roles={INVENTARIO}><Inventario /></Solo>} />
        <Route path="/inventario/conteos" element={<Solo roles={INVENTARIO}><Conteos /></Solo>} />
        <Route path="/inventario/conteos/:id" element={<Solo roles={INVENTARIO}><ConteoDetalle /></Solo>} />
        <Route path="/inventario/faltantes" element={<Solo roles={DIRECCION}><Faltantes /></Solo>} />
        <Route path="/mi-portal" element={usuario.id_empleado ? <MiPortal /> : <Navigate to={inicio} replace />} />
        <Route path="/perfil" element={<Perfil />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
