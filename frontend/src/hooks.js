import { useCallback, useEffect, useState } from 'react';

// Carga datos de la API y expone recargar(); se vuelve a llamar cuando cambian las dependencias
export function useCarga(fn, deps = []) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(() => {
    setCargando(true);
    return fn()
      .then((d) => { setDatos(d); setError(''); })
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { recargar(); }, [recargar]);
  return { datos, error, cargando, recargar, setDatos };
}
