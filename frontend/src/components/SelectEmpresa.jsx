import { useAuth } from '../context/AuthContext.jsx';

// Lista de empresas visibles para el usuario
export default function SelectEmpresa({ value, onChange, name = 'id_empresa', todas = 'Todas las empresas', ...props }) {
  const { empresas } = useAuth();
  return (
    <select name={name} value={value} onChange={onChange} {...props}>
      {todas && <option value="">{todas}</option>}
      {empresas.map((e) => <option key={e.id_empresa} value={e.id_empresa}>{e.nombre_comercial}</option>)}
    </select>
  );
}
