import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool, types } = pg;

// DATE como texto 'YYYY-MM-DD' (evita desfases por zona horaria)
types.setTypeParser(1082, (v) => v);
// NUMERIC como número (si no, los montos llegan como texto y "14000" + "1000" = "140001000")
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// COUNT(*) y BIGINT como número
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

const isCloud = Boolean(process.env.DATABASE_URL);

export const pool = new Pool(
  isCloud
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
      }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME || 'adminrhn',
        user: process.env.DB_USER || 'postgres',
        password: String(process.env.DB_PASSWORD || ''),
      }
);
