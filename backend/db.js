import pg from 'pg';

// Matches docker-compose.yml, so `docker compose up` works with no .env.
const defaultUrl = 'postgres://pokedex:pokedex@localhost:5432/pokemon_db';

// The pool is created on first use, so the tests can set DATABASE_URL
// after this module is imported.
let pool;
export const getPool = () => {
    pool ??= new pg.Pool({
        connectionString: process.env.DATABASE_URL || defaultUrl,
        // Idle connections don't keep the process alive (lets test runs exit)
        allowExitOnIdle: true,
    });
    return pool;
};

export const query = (text, params) => getPool().query(text, params);

// Runs `work(client)` in a transaction, rolling back if it throws.
export const transaction = async (work) => {
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

export const closePool = async () => {
    await pool?.end();
    pool = undefined;
};
