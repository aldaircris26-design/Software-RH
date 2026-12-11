import { Router } from 'express';
import multer from 'multer';
import { extraerDocumento } from '../ia/documentos.js';
import { permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
// El archivo se procesa en memoria y no se guarda en disco (datos personales)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.post('/extraer-documento', permitir(...STAFF), upload.single('documento'), h(async (req, res) => {
  if (!req.file) throw errorHttp(400, 'Adjunta un documento (PDF o imagen)');
  res.json(await extraerDocumento(req.file.buffer, req.file.mimetype));
}));

export default router;
