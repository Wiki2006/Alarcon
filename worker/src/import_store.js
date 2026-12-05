// ============================================================
// Almacenamiento temporal de importaciones (el Worker no tiene sesión
// con espacio ilimitado como PHP, así que usamos D1).
// ============================================================
import { all, first, run } from './db.js';
import { localNow, randomHex } from './util.js';

const BATCH = 40;
const MAX_AGE_HOURS = 24;

export async function importCleanup(db, env) {
    try {
        const cutoff = localNow(env, new Date(Date.now() - MAX_AGE_HOURS * 3600 * 1000));
        await run(db, 'DELETE FROM import_sessions WHERE creado < ?', cutoff);
        await run(db, 'DELETE FROM import_reports WHERE creado < ?', cutoff);
        await run(
            db,
            `DELETE FROM import_rows
              WHERE token NOT IN (SELECT token FROM import_sessions)`
        );
    } catch {
        /* limpieza no crítica */
    }
}

/**
 * Guarda las hojas leídas de un Excel/CSV para el paso de mapeo.
 * @param {{usuario:string, formato:string, nombreArchivo:string, hojas:Array<{nombre:string, filas:Array<Array<string>>}>}} data
 */
export async function importSessionCreate(db, env, data) {
    const token = randomHex(16);
    const hojas = data.hojas.map((h) => ({ nombre: h.nombre, filas: h.filas.length }));

    await run(
        db,
        `INSERT INTO import_sessions (token, usuario, formato, nombre_archivo, hojas, creado)
         VALUES (?, ?, ?, ?, ?, ?)`,
        token,
        String(data.usuario || ''),
        String(data.formato || 'xlsx'),
        String(data.nombreArchivo || 'archivo'),
        JSON.stringify(hojas),
        localNow(env)
    );

    let pendientes = [];
    const flush = async () => {
        if (!pendientes.length) return;
        const lote = pendientes;
        pendientes = [];
        await db.batch(lote);
    };

    for (let h = 0; h < data.hojas.length; h++) {
        const filas = data.hojas[h].filas || [];
        for (let i = 0; i < filas.length; i++) {
            pendientes.push(
                db
                    .prepare('INSERT INTO import_rows (token, hoja, fila, datos) VALUES (?, ?, ?, ?)')
                    .bind(token, h, i, JSON.stringify(filas[i]))
            );
            if (pendientes.length >= BATCH) await flush();
        }
    }
    await flush();

    return token;
}

export async function importSessionGet(db, token) {
    return first(
        db,
        'SELECT token, usuario, formato, nombre_archivo, hojas, creado FROM import_sessions WHERE token = ?',
        token
    );
}

export async function importSessionRows(db, token, hoja) {
    const rows = await all(
        db,
        'SELECT datos FROM import_rows WHERE token = ? AND hoja = ? ORDER BY fila ASC',
        token,
        hoja
    );
    return rows.map((r) => {
        try {
            return JSON.parse(r.datos);
        } catch {
            return [];
        }
    });
}

export async function importSessionDelete(db, token) {
    try {
        await run(db, 'DELETE FROM import_rows WHERE token = ?', token);
        await run(db, 'DELETE FROM import_sessions WHERE token = ?', token);
    } catch {
        /* no crítico */
    }
}

export async function importReportSave(db, env, usuario, reporte) {
    const token = randomHex(12);
    await run(
        db,
        'INSERT INTO import_reports (token, usuario, reporte, creado) VALUES (?, ?, ?, ?)',
        token,
        String(usuario || ''),
        JSON.stringify(reporte),
        localNow(env)
    );
    return token;
}

export async function importReportTake(db, token) {
    if (!token) return null;
    const row = await first(db, 'SELECT reporte FROM import_reports WHERE token = ?', token);
    if (!row) return null;
    try {
        await run(db, 'DELETE FROM import_reports WHERE token = ?', token);
    } catch {
        /* no crítico */
    }
    try {
        return JSON.parse(row.reporte);
    } catch {
        return null;
    }
}
