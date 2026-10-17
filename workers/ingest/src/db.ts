import postgres from 'postgres';

/** Local Supabase default; override with DATABASE_URL (service-role connection) elsewhere. */
export const DEFAULT_DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

export function connect(url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL) {
  return postgres(url, { max: 4, onnotice: () => {} });
}

export type Sql = ReturnType<typeof connect>;
/** A connection or an open transaction: anything you can run queries on. */
export type Tx = Sql | postgres.TransactionSql;
