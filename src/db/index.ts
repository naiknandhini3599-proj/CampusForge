import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const databaseUrl = process.env['DATABASE_URL'];
export const hasDbConfig = Boolean((process.env['SQL_HOST'] && process.env['SQL_DB_NAME']) || databaseUrl);

export const createPool = () => {
  if (!global._postgresPool) {
    const useSsl =
      process.env['SQL_SSL'] === 'true' ||
      Boolean(databaseUrl && databaseUrl.includes('sslmode=require'));

    global._postgresPool = process.env['SQL_HOST'] && process.env['SQL_DB_NAME']
      ? new Pool({
          host: process.env['SQL_HOST'],
          user: process.env['SQL_USER'] || process.env['SQL_ADMIN_USER'],
          password: process.env['SQL_PASSWORD'] || process.env['SQL_ADMIN_PASSWORD'],
          database: process.env['SQL_DB_NAME'],
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          connectionString: databaseUrl,
          ssl: useSsl ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

function createMockDb(): DrizzleDb {
  console.warn('[AI Studio] Database not connected — using mock');
  let mockIdCounter = 1;

  const makeChain = (resolveValue: () => unknown): unknown => {
    const target = () => makeChain(resolveValue);
    return new Proxy(target, {
      get(_t, prop) {
        if (prop === 'then') {
          return (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
            Promise.resolve(resolveValue()).then(onFulfilled, onRejected);
        }
        if (prop === 'catch') {
          return (onRejected?: (e: unknown) => unknown) =>
            Promise.resolve(resolveValue()).catch(onRejected);
        }
        if (prop === 'finally') {
          return (onFinally?: () => void) =>
            Promise.resolve(resolveValue()).finally(onFinally);
        }
        return (..._args: unknown[]) => makeChain(resolveValue);
      },
    });
  };

  const noOpQuery = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    delete: async () => ({}),
  };

  return new Proxy({} as DrizzleDb, {
    get(_target, prop) {
      if (prop === 'query') {
        return new Proxy({}, { get: () => noOpQuery });
      }
      if (prop === 'select' || prop === 'selectDistinct') {
        return (fields?: Record<string, unknown>) => {
          const isCount = Boolean(fields && Object.prototype.hasOwnProperty.call(fields, 'value'));
          return makeChain(() => (isCount ? [{ value: 0 }] : []));
        };
      }
      if (prop === 'insert') {
        return (_table: unknown) => ({
          values: (vals: unknown) => {
            const items = (Array.isArray(vals) ? vals : [vals]).map((item) => ({
              id: mockIdCounter++,
              skills: [],
              interests: [],
              collegeName: '',
              department: '',
              bio: '',
              avatarUrl: '',
              portfolioUrl: '',
              githubUrl: '',
              linkedinUrl: '',
              emailNotifications: true,
              eventReminders: true,
              teamInviteAlerts: true,
              profileVisibility: 'campus',
              showCollegePublicly: true,
              createdAt: new Date(),
              updatedAt: new Date(),
              ...(typeof item === 'object' && item !== null ? item : {}),
            }));
            return makeChain(() => items);
          },
        });
      }
      if (prop === 'update') {
        return (_table: unknown) => ({
          set: (vals: Record<string, unknown>) =>
            makeChain(() => [{ id: 1, ...vals, updatedAt: new Date() }]),
        });
      }
      if (prop === 'delete') {
        return (_table: unknown) => makeChain(() => []);
      }
      if (prop === 'execute') {
        return async () => ({ rows: [] });
      }
      return (..._args: unknown[]) => makeChain(() => []);
    },
  });
}

let db: DrizzleDb;
if (hasDbConfig) {
  try {
    const pool = createPool();
    db = drizzle(pool, { schema });
  } catch {
    db = createMockDb();
  }
} else {
  db = createMockDb();
}

export { db };
