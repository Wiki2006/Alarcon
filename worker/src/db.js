// ============================================================
// Acceso a datos (Cloudflare D1)
// ============================================================

/**
 * Devuelve la base D1. El modo PostgreSQL se conserva como app PHP original;
 * este Worker solo soporta D1. DB_MODE=postgres se rechaza de forma explícita
 * para evitar escrituras silenciosas en el destino equivocado.
 */
export function getDb(env) {
    const mode = String(env.DB_MODE || 'd1').toLowerCase();
    if (mode !== 'd1' && mode !== 'sqlite') {
        throw new Error(
            `DB_MODE=${mode}: este Worker está configurado para Cloudflare D1. ` +
            'Para volver a PostgreSQL usa la aplicación PHP original (respaldo).'
        );
    }
    if (!env.DB) throw new Error('Falta el binding D1 "DB" en wrangler.toml.');
    return env.DB;
}

export async function all(db, sql, ...params) {
    const res = await db.prepare(sql).bind(...params).all();
    return res.results || [];
}

export async function first(db, sql, ...params) {
    return db.prepare(sql).bind(...params).first();
}

export async function run(db, sql, ...params) {
    return db.prepare(sql).bind(...params).run();
}

export async function batch(db, statements) {
    if (!statements || statements.length === 0) return [];
    return db.batch(statements);
}

export async function nextAsistenciaId(db) {
    const row = await first(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM asistencias');
    return Number(row?.id || 1);
}

export async function count(db, sql, ...params) {
    const row = await first(db, sql, ...params);
    if (!row) return 0;
    const value = Object.values(row)[0];
    return Number(value || 0);
}
