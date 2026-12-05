// ============================================================
// Mantenimiento automático de la base de datos (cada 5 días)
// ============================================================
import { all, first, run } from './db.js';
import { localNow } from './util.js';

export const MANTENIMIENTO_DIAS = 5;
export const MANTENIMIENTO_NOMBRE = 'auto_5dias';

export async function mantenimientoEnsure(db) {
    await run(
        db,
        `CREATE TABLE IF NOT EXISTS mantenimiento_sistema (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL UNIQUE,
            ultima_ejecucion TEXT,
            proxima_ejecucion TEXT,
            ultimo_resultado TEXT DEFAULT '',
            duracion_ms INTEGER DEFAULT 0
        )`
    );
    await run(
        db,
        `CREATE TABLE IF NOT EXISTS mantenimiento_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ejecutado_en TEXT DEFAULT (datetime('now')),
            tarea TEXT NOT NULL,
            resultado TEXT DEFAULT '',
            duracion_ms INTEGER DEFAULT 0
        )`
    );
    await run(
        db,
        "INSERT INTO mantenimiento_sistema (nombre) VALUES (?) ON CONFLICT (nombre) DO NOTHING",
        MANTENIMIENTO_NOMBRE
    );
}

export async function mantenimientoEstado(db) {
    try {
        return await first(
            db,
            `SELECT nombre, ultima_ejecucion, proxima_ejecucion, ultimo_resultado, duracion_ms
               FROM mantenimiento_sistema WHERE nombre = ? LIMIT 1`,
            MANTENIMIENTO_NOMBRE
        );
    } catch {
        return null;
    }
}

export async function mantenimientoEjecutar(state) {
    const db = state.db;
    const inicio = Date.now();
    const tareas = [];

    try {
        // 1) Depurar intentos de acceso caducados (más de 5 días).
        const corte = Math.floor(Date.now() / 1000) - MANTENIMIENTO_DIAS * 86400;
        try {
            const res = await run(db, 'DELETE FROM login_attempts WHERE ultimo > 0 AND ultimo < ?', corte);
            tareas.push({
                tarea: 'Depuración de intentos de acceso',
                detalle: `${res.meta?.changes ?? 0} registro(s) eliminado(s)`,
                ok: true,
            });
        } catch (err) {
            tareas.push({ tarea: 'Depuración de intentos de acceso', detalle: String(err), ok: false });
        }

        // 2) Actualizar estadísticas.
        for (const tabla of ['asistencias', 'asistencia_log', 'usuarios', 'login_attempts']) {
            try {
                await run(db, `ANALYZE ${tabla}`);
                tareas.push({
                    tarea: 'Actualización de estadísticas',
                    detalle: `Tabla ${tabla} analizada`,
                    ok: true,
                });
            } catch (err) {
                tareas.push({
                    tarea: 'Actualización de estadísticas',
                    detalle: `No se pudo analizar ${tabla}: ${err}`,
                    ok: false,
                });
            }
        }

        // 3) Compactar. D1/SQLite puede no permitir VACUUM; se intenta sin romper.
        try {
            await run(db, 'PRAGMA optimize');
            tareas.push({
                tarea: 'Compactación de la base de datos',
                detalle: 'Optimización de estadísticas aplicada',
                ok: true,
            });
        } catch (err) {
            tareas.push({
                tarea: 'Compactación de la base de datos',
                detalle: `No se pudo optimizar: ${err}`,
                ok: false,
            });
        }

        const duracion = Date.now() - inicio;
        const proxima = localNow(state.env, new Date(Date.now() + MANTENIMIENTO_DIAS * 86400000));
        const ahora = localNow(state.env);
        const resumen = tareas.length
            ? tareas.map((t) => `${t.tarea}: ${t.detalle}`).join(' | ')
            : 'Mantenimiento ejecutado sin tareas pendientes.';

        await run(
            db,
            `UPDATE mantenimiento_sistema
                SET ultima_ejecucion = ?, proxima_ejecucion = ?, ultimo_resultado = ?, duracion_ms = ?
              WHERE nombre = ?`,
            ahora,
            proxima,
            resumen.slice(0, 2000),
            duracion,
            MANTENIMIENTO_NOMBRE
        );

        await run(
            db,
            `INSERT INTO mantenimiento_log (ejecutado_en, tarea, resultado, duracion_ms)
             VALUES (?, ?, ?, ?)`,
            ahora,
            `Mantenimiento automático de ${MANTENIMIENTO_DIAS} días`,
            resumen.slice(0, 2000),
            duracion
        );

        try {
            await run(
                db,
                `DELETE FROM mantenimiento_log WHERE id NOT IN (
                    SELECT id FROM mantenimiento_log ORDER BY id DESC LIMIT 50
                )`
            );
        } catch {
            /* poda no crítica */
        }

        return { ok: true, omitido: false, duracion_ms: duracion, proxima, tareas };
    } catch (err) {
        return { ok: false, omitido: false, error: String(err) };
    }
}

export async function mantenimientoAutomatico(state, forzar = false) {
    try {
        let estado = await mantenimientoEstado(state.db);
        if (!estado) {
            await mantenimientoEnsure(state.db);
            estado = await mantenimientoEstado(state.db);
        }

        if (!forzar && estado?.proxima_ejecucion) {
            if (String(estado.proxima_ejecucion) > localNow(state.env)) {
                return {
                    ok: true,
                    omitido: true,
                    motivo: 'Todavía no corresponde.',
                    proxima: estado.proxima_ejecucion,
                };
            }
        }

        return await mantenimientoEjecutar(state);
    } catch (err) {
        return { ok: false, error: String(err) };
    }
}

export async function mantenimientoHistorial(db, limit = 20) {
    try {
        return await all(
            db,
            'SELECT id, ejecutado_en, tarea, resultado, duracion_ms FROM mantenimiento_log ORDER BY id DESC LIMIT ?',
            limit
        );
    } catch {
        return [];
    }
}
