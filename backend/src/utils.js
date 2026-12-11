// Envuelve un handler async para mandar los errores al manejador central
export const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const errorHttp = (status, mensaje) => Object.assign(new Error(mensaje), { status });

export const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
