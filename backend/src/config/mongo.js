import { MongoClient } from 'mongodb';

const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
const dbName = process.env.MONGO_DB_NAME || 'AdminRHN';

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
let mongoDb;

export async function conectarMongo() {
  if (!mongoDb) {
    await client.connect();
    mongoDb = client.db(dbName);
    // Índices para que las consultas de alertas sean rápidas
    await mongoDb.collection('bitacora_auditoria').createIndexes([
      { key: { id_nomina: 1, revisada: 1 } },
      { key: { id_empresa: 1, revisada: 1 } },
    ]);
  }
  return mongoDb;
}

export function getMongoDb() {
  if (!mongoDb) {
    throw new Error('MongoDB no está inicializado');
  }
  return mongoDb;
}

export const nombreBaseMongo = () => dbName;
