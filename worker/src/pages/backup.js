// ============================================================
// Respaldo SQL de D1 (equivalente a app/backup_db.php)
// Genera un volcado portable con esquema + datos.
// ============================================================
import { all, first } from '../db.js';
import { requireAdmin } from '../http.js';
import { localNow } from '../util.js';

const TABLES = [
    'asistencias',
    'asistencia_log',
    'usuarios',
    'login_attempts',
    'security_events',
    'security_alerts',
    'mantenimiento_sistema',
    'mantenimiento_log',
    'import_sessions',
    'import_rows',
    'import_reports',
];

function sqlValue(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
    if (typeof v === 'bigint') return String(v);
    return "'" + String(v).replace(/'/g, "''") + "'";
}

function sqlIdentifier(name) {
    return '"' + String(name).replace(/"/g, '""') + '"';
}

export async function handleBackup(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { db, env } = state;
    const ahora = localNow(env);
    const stamp = ahora.replace(/[-:]/g, '').replace(' ', '_');
    const partes = [
        '-- ============================================================',
        '-- ALARCÓN SEGURIDAD — Respaldo de base de datos D1',
        `-- Generado: ${ahora}`,
        '-- Restaurar con: wrangler d1 execute <db> --remote --file=respaldo.sql',
        '-- ============================================================',
        'PRAGMA foreign_keys = OFF;',
        'BEGIN TRANSACTION;',
        '',
    ];

    for (const tabla of TABLES) {
        let esquema;
        try {
            const row = await first(
                db,
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
                tabla
            );
            esquema = row?.sql;
        } catch {
            esquema = null;
        }
        if (!esquema) continue;

        partes.push(`-- ------------------------------------------------------------`);
        partes.push(`-- Tabla: ${tabla}`);
        partes.push(`-- ------------------------------------------------------------`);
        partes.push(`DROP TABLE IF EXISTS ${sqlIdentifier(tabla)};`);
        partes.push(esquema + ';');
        partes.push('');

        let filas = [];
        try {
            filas = await all(db, `SELECT * FROM ${sqlIdentifier(tabla)}`);
        } catch {
            filas = [];
        }

        for (const fila of filas) {
            const columnas = Object.keys(fila);
            const valores = columnas.map((c) => sqlValue(fila[c]));
            partes.push(
                `INSERT INTO ${sqlIdentifier(tabla)} (${columnas.map(sqlIdentifier).join(', ')}) VALUES (${valores.join(', ')});`
            );
        }
        if (filas.length) partes.push('');
    }

    // Índices, vistas y triggers (se pierden al recrear las tablas).
    let extras = [];
    try {
        extras = await all(
            db,
            `SELECT type, name, sql FROM sqlite_master
              WHERE sql IS NOT NULL
                AND type IN ('index', 'view', 'trigger')
                AND name NOT LIKE 'sqlite_%'
              ORDER BY CASE type WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END`
        );
    } catch {
        extras = [];
    }

    if (extras.length) {
        partes.push('-- ------------------------------------------------------------');
        partes.push('-- Índices, vistas y triggers');
        partes.push('-- ------------------------------------------------------------');
        for (const obj of extras) {
            const tipo = String(obj.type || '').toUpperCase();
            partes.push(`DROP ${tipo} IF EXISTS ${sqlIdentifier(obj.name)};`);
            partes.push(obj.sql + ';');
        }
        partes.push('');
    }

    partes.push('COMMIT;');
    partes.push('PRAGMA foreign_keys = ON;');
    partes.push('');

    return new Response(partes.join('\n'), {
        status: 200,
        headers: {
            'Content-Type': 'application/sql; charset=utf-8',
            'Content-Disposition': `attachment; filename="alarcon_db_${stamp}.sql"`,
            'Cache-Control': 'no-store, no-cache',
        },
    });
}
