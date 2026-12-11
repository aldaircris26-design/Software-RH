import * as service from '../services/catalogos.service.js';

const idEmpresa = (req) => (req.query.id_empresa ? Number(req.query.id_empresa) : null);

export const empresas = async (req, res, next) => {
  try { res.json(await service.listarEmpresas()); } catch (e) { next(e); }
};

export const crearEmpresa = async (req, res, next) => {
  try {
    const { rfc, razon_social, nombre_comercial } = req.body;
    if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(rfc ?? '') || !razon_social || !nombre_comercial) {
      return res.status(400).json({ error: 'RFC (12 o 13 caracteres), razón social y nombre comercial son obligatorios' });
    }
    res.status(201).json(await service.crearEmpresa(req.body));
  } catch (e) { next(e); }
};

export const sucursales = async (req, res, next) => {
  try { res.json(await service.listarSucursales(idEmpresa(req))); } catch (e) { next(e); }
};

export const departamentos = async (req, res, next) => {
  try { res.json(await service.listarDepartamentos(idEmpresa(req))); } catch (e) { next(e); }
};

export const puestos = async (req, res, next) => {
  try { res.json(await service.listarPuestos(idEmpresa(req))); } catch (e) { next(e); }
};
