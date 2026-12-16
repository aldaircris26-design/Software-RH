import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { fecha, nombreCompleto } from '../utils.js';
import { useFotoEmpleado } from './Foto.jsx';
import { iniciales } from '../utils.js';

// Credencial digital del empleado: se puede mostrar en el celular o imprimir en tamaño tarjeta
export default function Credencial({ e }) {
  const foto = useFotoEmpleado(e.id_empleado, e.foto_version);
  const [qr, setQr] = useState(null);
  const vigente = e.estatus === 'ACTIVO';
  const vigencia = !vigente ? 'Sin vigencia'
    : e.contrato?.fecha_fin ? fecha(e.contrato.fecha_fin) : `31/12/${new Date().getFullYear()}`;

  useEffect(() => {
    // El QR identifica al empleado para el control de acceso o el checador
    const texto = ['NEXORA-RH', e.empresa, e.numero_empleado, nombreCompleto(e), vigente ? 'VIGENTE' : 'BAJA'].join('|');
    QRCode.toDataURL(texto, { margin: 0, width: 220, errorCorrectionLevel: 'M', color: { dark: '#111113', light: '#ffffff' } })
      .then(setQr).catch(() => setQr(null));
  }, [e, vigente]);

  function imprimir() {
    document.body.classList.add('imprimiendo-credencial');
    const quitar = () => { document.body.classList.remove('imprimiendo-credencial'); window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
  }

  return (
    <section className="card credencial-card">
      <div className="card-head">
        <h2>Credencial digital</h2>
        <button className="btn small" onClick={imprimir}><Printer /> Imprimir</button>
      </div>
      <div className={`credencial ${vigente ? '' : 'inactiva'}`} aria-label={`Credencial de ${nombreCompleto(e)}`}>
        <div className="credencial-banda">
          <span className="credencial-marca">{e.empresa}</span>
          <span className="credencial-tipo">Credencial de empleado</span>
        </div>
        <div className="credencial-cuerpo">
          <div className="credencial-foto">{foto ? <img src={foto} alt="" /> : <span>{iniciales(e)}</span>}</div>
          <div className="credencial-datos">
            <strong className="credencial-nombre">{nombreCompleto(e)}</strong>
            <span className="credencial-puesto">{e.puesto}</span>
            <dl>
              <div><dt>No. empleado</dt><dd className="mono">{e.numero_empleado}</dd></div>
              <div><dt>Área</dt><dd>{e.departamento}</dd></div>
              <div><dt>Sucursal</dt><dd>{e.sucursal ?? 'Corporativo'}</dd></div>
              <div><dt>NSS</dt><dd className="mono">{e.nss}</dd></div>
            </dl>
          </div>
          <div className="credencial-qr">
            {qr && <img src={qr} alt="Código QR del empleado" />}
          </div>
        </div>
        <div className="credencial-pie">
          <span>Ingreso {fecha(e.fecha_ingreso)}</span>
          <span className={vigente ? 'vigente' : 'baja'}>{vigente ? `Vigente hasta ${vigencia}` : 'Dado de baja'}</span>
        </div>
      </div>
    </section>
  );
}
