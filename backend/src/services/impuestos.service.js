// Cálculo de ISR (art. 96 LISR, Anexo 8 RMF 2026) y cuotas obreras del IMSS (LSS) por recibo.
// El resultado queda en nominas_calculo para que el contador pueda revisarlo renglón por renglón.

// Tarifa mensual 2026 del art. 96: [límite inferior, cuota fija, % sobre el excedente]
export const TARIFA_MENSUAL_2026 = [
  [0.01, 0, 1.92], [844.6, 16.22, 6.4], [7168.52, 420.95, 10.88], [12598.03, 1011.68, 16],
  [14644.65, 1339.14, 17.92], [17533.65, 1856.84, 21.36], [35362.84, 5665.16, 23.52],
  [55736.69, 10457.09, 30], [106410.51, 25659.23, 32], [141880.67, 37009.69, 34], [425642, 133488.54, 35],
];

// Cuotas obreras del IMSS (porcentaje del salario base de cotización)
export const CUOTAS_OBRERAS = [
  { ramo: 'Enfermedad y maternidad (excedente de 3 UMA)', clave: 'excedente', tasa: 0.4 },
  { ramo: 'Enfermedad y maternidad (prestaciones en dinero)', clave: 'dinero', tasa: 0.25 },
  { ramo: 'Enfermedad y maternidad (gastos médicos pensionados)', clave: 'pensionados', tasa: 0.375 },
  { ramo: 'Invalidez y vida', clave: 'invalidez', tasa: 0.625 },
  { ramo: 'Cesantía en edad avanzada y vejez', clave: 'cesantia', tasa: 1.125 },
];

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const DIAS_MES = 30.4;

// ISR con la tarifa mensual proporcional a los días del periodo (mensual ÷ 30.4 × días)
export function isrTarifa(base, dias) {
  const f = dias / DIAS_MES;
  let renglon = TARIFA_MENSUAL_2026[0];
  let n = 1;
  TARIFA_MENSUAL_2026.forEach((t, i) => { if (base >= t[0] * f) { renglon = t; n = i + 1; } });
  const [li, cuota, tasa] = renglon;
  // Se redondean límite y cuota a centavos para que el contador reproduzca el cálculo exacto en Excel
  const limite = r2(li * f); const fija = r2(cuota * f);
  const excedente = r2(Math.max(base - limite, 0));
  return {
    renglon: n, limite_inferior: limite, cuota_fija: fija, tasa,
    excedente, impuesto_marginal: r2(excedente * tasa / 100),
    isr: r2(fija + excedente * tasa / 100),
  };
}

export async function parametros(client, anio) {
  const { rows: [p] } = await client.query(
    'SELECT * FROM parametros_anuales WHERE anio <= $1 ORDER BY anio DESC LIMIT 1', [anio]);
  if (!p?.uma_diaria) throw Object.assign(new Error(`Faltan la UMA y el subsidio de ${anio} en parámetros anuales`), { status: 400 });
  return {
    uma: Number(p.uma_diaria), minimo: Number(p.salario_minimo),
    subsidio: Number(p.subsidio_mensual), topeSubsidio: Number(p.subsidio_tope_mensual),
  };
}

// Parte exenta de cada percepción (art. 93 LISR), simplificada por periodo
function exentos(conceptos, dias, salarioDiario, P) {
  const semanas = Math.max(dias / 7, 1);
  const lineas = [];
  for (const [codigo, monto] of Object.entries(conceptos)) {
    let exento = 0; let regla = 'Gravado al 100 %';
    if (codigo === 'P003') {
      if (salarioDiario <= P.minimo) { exento = monto; regla = 'Salario mínimo: horas extra exentas al 100 %'; } else {
        exento = Math.min(monto * 0.5, 5 * P.uma * semanas);
        regla = 'Exento 50 %, hasta 5 UMA por semana';
      }
    } else if (codigo === 'P005') { exento = Math.min(monto, 15 * P.uma); regla = 'Exenta hasta 15 UMA'; } else if (codigo === 'P006') { exento = Math.min(monto, 30 * P.uma); regla = 'Exento hasta 30 UMA'; }
    lineas.push({ codigo, monto: r2(monto), exento: r2(exento), gravado: r2(monto - exento), regla });
  }
  return lineas;
}

// Calcula ISR (D001) e IMSS obrero (D002) de todos los recibos de la nómina y reemplaza esas líneas
export async function calcularImpuestos(client, n) {
  const inicio = String(n.fecha_inicio).slice(0, 10); const fin = String(n.fecha_fin).slice(0, 10);
  const P = await parametros(client, Number(fin.slice(0, 4)));
  const extraordinaria = n.tipo_periodo === 'EXTRAORDINARIA';
  const dias = extraordinaria ? 30 : Math.round((new Date(`${fin}T12:00:00`) - new Date(`${inicio}T12:00:00`)) / 864e5) + 1;

  const { rows: cods } = await client.query("SELECT id_concepto, codigo FROM conceptos_nomina WHERE codigo IN ('D001', 'D002')");
  const id = Object.fromEntries(cods.map((c) => [c.codigo, c.id_concepto]));
  if (!id.D001 || !id.D002) return 0;
  await client.query('DELETE FROM nominas_detalles WHERE id_nomina = $1 AND id_concepto = ANY($2)', [n.id_nomina, [id.D001, id.D002]]);
  await client.query('DELETE FROM nominas_calculo WHERE id_nomina = $1', [n.id_nomina]);

  const { rows } = await client.query(`
    SELECT d.id_empleado, c.codigo, SUM(d.monto)::float AS monto,
           MAX(ct.salario_diario)::float AS sd, MAX(ct.salario_diario_integrado)::float AS sdi,
           MAX(f.faltas)::int AS faltas
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    LEFT JOIN v_contrato_actual ct ON ct.id_empleado = d.id_empleado
    LEFT JOIN LATERAL (SELECT COUNT(*) AS faltas FROM asistencias a WHERE a.id_empleado = d.id_empleado
                       AND a.estatus IN ('FALTA', 'PERMISO_SIN_GOCE') AND a.fecha BETWEEN $2 AND $3) f ON TRUE
    WHERE d.id_nomina = $1 AND c.tipo = 'PERCEPCION'
    GROUP BY d.id_empleado, c.codigo`, [n.id_nomina, inicio, fin]);

  const porEmpleado = new Map();
  for (const r of rows) {
    const e = porEmpleado.get(r.id_empleado) ?? { sd: r.sd || 0, sdi: r.sdi || r.sd || 0, faltas: r.faltas || 0, conceptos: {} };
    e.conceptos[r.codigo] = (e.conceptos[r.codigo] || 0) + r.monto;
    porEmpleado.set(r.id_empleado, e);
  }

  for (const [idEmp, e] of porEmpleado) {
    const lineas = exentos(e.conceptos, dias, e.sd, P);
    const gravado = r2(lineas.reduce((t, l) => t + l.gravado, 0));
    const exento = r2(lineas.reduce((t, l) => t + l.exento, 0));

    // ---- ISR ----
    let isr;
    if (extraordinaria) {
      // Pago extraordinario: diferencia de ISR mensual con y sin lo gravado (procedimiento del art. 96)
      const mensual = r2(e.sd * DIAS_MES);
      const sin = isrTarifa(mensual, DIAS_MES); const con = isrTarifa(mensual + gravado, DIAS_MES);
      isr = { metodo: 'Pago extraordinario: ISR mensual con el pago menos ISR mensual sin él', base: gravado,
        sueldo_mensual: mensual, isr_sin: sin.isr, isr_con: con.isr, renglon: con.renglon,
        isr_tarifa: r2(con.isr - sin.isr), subsidio: 0, isr_retenido: r2(Math.max(con.isr - sin.isr, 0)) };
    } else {
      const t = isrTarifa(gravado, dias);
      const mensualizado = gravado / dias * DIAS_MES;
      const subsidio = mensualizado <= P.topeSubsidio ? r2(Math.min(P.subsidio / DIAS_MES * dias, t.isr)) : 0;
      isr = { metodo: `Tarifa mensual art. 96 proporcional a ${dias} días (÷ 30.4 × días)`, base: gravado,
        ...t, isr_tarifa: t.isr, ingreso_mensualizado: r2(mensualizado),
        subsidio, subsidio_regla: `15.02 % de la UMA mensual si el ingreso mensual no pasa de $${P.topeSubsidio}`,
        isr_retenido: r2(Math.max(t.isr - subsidio, 0)) };
    }

    // ---- IMSS (cuotas obreras) ----
    let imss;
    if (extraordinaria) {
      imss = { nota: 'El aguinaldo ya está incluido en el salario diario integrado: no genera cuotas aparte', dias_cotizados: 0, cuotas: [], total: 0 };
    } else {
      const diasCot = Math.max(dias - Math.min(e.faltas, 7), 0);
      const sbc = Math.min(e.sdi, 25 * P.uma);
      const enMinimo = e.sd <= P.minimo;
      const cuotas = CUOTAS_OBRERAS.map((c) => {
        const base = c.clave === 'excedente' ? Math.max(sbc - 3 * P.uma, 0) : sbc;
        return { ramo: c.ramo, tasa: c.tasa, base_diaria: r2(base), importe: enMinimo ? 0 : r2(base * diasCot * c.tasa / 100) };
      });
      imss = { sbc: r2(sbc), uma: P.uma, dias_cotizados: diasCot, faltas_descontadas: Math.min(e.faltas, 7),
        nota: enMinimo ? 'Gana el salario mínimo: el patrón paga sus cuotas obreras (art. 36 LSS)' : null,
        cuotas, total: r2(cuotas.reduce((s, c) => s + c.importe, 0)) };
    }

    const detalle = { dias, salario_diario: e.sd, sdi: e.sdi, percepciones: lineas, total_gravado: gravado, total_exento: exento, isr, imss };
    await client.query('INSERT INTO nominas_calculo (id_nomina, id_empleado, detalle) VALUES ($1, $2, $3)', [n.id_nomina, idEmp, detalle]);
    if (isr.isr_retenido > 0) await client.query('INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto) VALUES ($1, $2, $3, $4)', [n.id_nomina, idEmp, id.D001, isr.isr_retenido]);
    if (imss.total > 0) await client.query('INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto) VALUES ($1, $2, $3, $4)', [n.id_nomina, idEmp, id.D002, imss.total]);
  }
  return porEmpleado.size;
}
