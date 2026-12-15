import { createContext, useContext, useEffect, useState } from 'react';
import { api, sesion, onSesionExpirada } from '../services/api.js';

const AuthContext = createContext(null);

export const ROLES = {
  SUPER_ADMIN: 'Dirección general',
  CONTADOR: 'Contador',
  ADMIN_EMPRESA: 'RH / Administración',
  ALMACEN: 'Almacén',
  EMPLEADO: 'Empleado',
};

export function AuthProvider({ children }) {
  const guardada = sesion.leer();
  const [usuario, setUsuario] = useState(guardada?.usuario ?? null);
  const [infoSesion, setInfoSesion] = useState(guardada?.sesion ?? null);
  const [empresas, setEmpresas] = useState([]);
  const [aviso, setAviso] = useState(null); // mensaje para la pantalla de inicio o el aviso al entrar

  // Limpia la sesión local; el mensaje explica por qué se cerró
  const limpiar = (mensaje) => {
    sesion.borrar();
    setUsuario(null);
    setInfoSesion(null);
    setEmpresas([]);
    setAviso(mensaje ? { tipo: 'info', texto: mensaje } : null);
  };

  // Cerrar sesión desde el botón: también la cierra en el servidor
  async function salir(mensaje) {
    try { await api.logout(); } catch { /* ya estaba cerrada */ }
    limpiar(mensaje);
  }

  useEffect(() => { onSesionExpirada((mensaje) => limpiar(mensaje || 'Tu sesión expiró. Vuelve a iniciar sesión.')); }, []);

  // Al abrir la app con sesión guardada, confirma que siga vigente
  useEffect(() => {
    if (!usuario) return;
    api.me().then((me) => { setEmpresas(me.empresas_detalle); setInfoSesion(me.sesion); }).catch(() => {});
  }, [usuario]);

  async function entrar(correo, password) {
    const r = await api.login(correo, password);
    sesion.guardar({ token: r.token, usuario: r.usuario, sesion: r.sesion });
    setInfoSesion(r.sesion);
    setAviso(r.aviso ? { tipo: 'info', texto: r.aviso } : null);
    setUsuario(r.usuario);
  }

  const puede = (...roles) => Boolean(usuario && roles.includes(usuario.rol));

  // Tras cambiar la contraseña obligatoria se quita la marca de la sesión guardada
  function passwordActualizada() {
    const actual = sesion.leer();
    if (!actual) return;
    const u = { ...actual.usuario, debe_cambiar_password: false };
    sesion.guardar({ ...actual, usuario: u });
    setUsuario(u);
  }

  return (
    <AuthContext.Provider value={{ usuario, empresas, infoSesion, aviso, setAviso, entrar, salir, limpiar, puede, passwordActualizada }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
