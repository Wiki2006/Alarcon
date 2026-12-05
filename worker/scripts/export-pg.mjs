#!/usr/bin/env node
// ============================================================
// EXPORTAR POSTGRESQL → SQL PARA CLOUDFLARE D1
// ============================================================
// Uso (desde worker/):
//   npm run export:pg
//   node scripts/export-pg.mjs --out=pg-to-d1.sql
//
// Credenciales: usa las mismas variables que la app PHP
// (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS), leídas del
// entorno o del archivo .env en la raíz del proyecto.
//
// Requisitos: cliente `psql` instalado. Conserva los IDs de
// asistencias para que los tokens QR (HMAC del ID) sigan siendo
// válidos.
// ============================================================
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const workerDir = resolve(__dirname, '..');
const projectRoot = resolve(workerDir, '..');

// ---- Configuración -----------------------------------------
function loadEnvFile(path) {
    if (!existsSync(path)) return;
    for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#') || !line.includes('=')) continue;
        const idx = line.indexOf('=');
        const key = line.slice(0, idx).trim();
        let value = line.slice(idx + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        if (!(key in process.env)) process.env[key] = value;
    }
}

loadEnvFile(resolve(projectRoot, '.env'));
loadEnvFile(resolve(workerDir, '.env'));

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
};

const host = process.env.DB_HOST || '127.0.0.1';
const port = process.env.DB_PORT || '5432';
const dbName = process.env.DB_NAME || 'alarcon_db';
const user = process.env.DB_USER || 'postgres';
const pass = process.env.DB_PASS;
const outFile = resolve(workerDir, argValue('out', 'pg-to-d1.sql'));

if (!pass) {
    console.error(
        '✖ Falta DB_PASS. Define las credenciales en el .env del proyecto o en el entorno:\n' +
            '  DB_HOST=... DB_PORT=5432 DB_NAME=alarcon_db DB_USER=postgres DB_PASS=...'
    );
    process.exit(1);
}

// ---- psql ---------------------------------------------------
function queryCsv(sql) {
    const env = { ...process.env, PGPASSWORD: pass, PGCLIENTENCODING: 'UTF8' };
    try {
        return execFileSync(
            'psql',
            [
                '-h', host,
                '-p', String(port),
                '-U', user,
                '-d', dbName,
                '-v', 'ON_ERROR_STOP=1',
                '--no-align',
                '--csv',
                '-c', sql,
            ],
            { env, encoding: 'utf8', maxBuffer: 1024 * 1024 * 512 }
        );
    } catch (err) {
        const detail = String(err.stderr || '').trim() || String(err.message || err);
        console.error('✖ No se pudo consultar PostgreSQL:');
        console.error(detail);
        console.error(
            '\nRevisa que el servidor PostgreSQL esté activo y que DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASS sean correctos.'
        );
        process.exit(1);
    }
}

// Parser CSV (compatible con la salida de psql --csv).
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    quoted = false;
                }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            quoted = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (ch !== '\r') {
            field += ch;
        }
    }
    if (field !== '' || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function queryRows(sql) {
    const rows = parseCsv(queryCsv(sql));
    if (!rows.length) return [];
    const header = rows[0];
    return rows.slice(1).filter((r) => r.length === header.length).map((r) => {
        const obj = {};
        header.forEach((h, i) => (obj[h] = r[i]));
        return obj;
    });
}

function tableExists(name) {
    const rows = queryRows(
        `SELECT to_regclass('public.${name}') IS NOT NULL AS existe`
    );
    return rows[0]?.existe === 't' || rows[0]?.existe === 'true';
}

// ---- SQL helpers --------------------------------------------
function sqlValue(v) {
    if (v === undefined || v === null) return 'NULL';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
    return "'" + String(v).replace(/'/g, "''") + "'";
}

const NOW_LOCAL = new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.APP_TIMEZONE || 'America/Caracas',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
}).format(new Date());

function ts(value) {
    const s = String(value ?? '').trim();
    return s === '' ? NOW_LOCAL : s;
}

function textOr(value, fallback = '') {
    const s = String(value ?? '');
    return s === '' ? fallback : s;
}

function boolInt(value) {
    const s = String(value ?? '').toLowerCase();
    return s === 't' || s === 'true' || s === '1' ? 1 : 0;
}

function intOr(value, fallback = 0) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
}

// bcryptjs acepta $2a$/$2b$; PostgreSQL guarda $2y$ (PHP).
function bcryptForJs(hash) {
    return String(hash ?? '').replace(/^\$2y\$/, '$2a$');
}

const lines = [
    '-- ============================================================',
    '-- ALARCÓN SEGURIDAD — Datos exportados de PostgreSQL a D1',
    `-- Generado: ${NOW_LOCAL}`,
    `-- Origen: ${user}@${host}:${port}/${dbName}`,
    '--',
    '-- Aplicar DESPUÉS de las migraciones del Worker:',
    '--   npx wrangler d1 execute alarcon-db --remote --file=pg-to-d1.sql',
    '-- Los IDs de asistencias se conservan: los tokens QR siguen válidos.',
    '-- Nota: D1 ejecuta el archivo de forma atómica; no incluir BEGIN/COMMIT.',
    '-- ============================================================',
    'PRAGMA foreign_keys = OFF;',
    '',
];

let totalFilas = 0;
const resumen = [];

// ---- ASISTENCIAS -------------------------------------------
if (tableExists('asistencias')) {
    const rows = queryRows(`
        SELECT id, nombre, cedula, estado, analista, tipo, mesa, empresa,
               observacion, condicion, extra,
               to_char(fecha_registro, 'YYYY-MM-DD HH24:MI:SS') AS fecha_registro,
               to_char(fecha_actualizacion, 'YYYY-MM-DD HH24:MI:SS') AS fecha_actualizacion,
               COALESCE(EXTRACT(EPOCH FROM fecha_actualizacion)::bigint, 0) AS sync_epoch
          FROM asistencias
         ORDER BY id`);
    lines.push('DELETE FROM asistencia_log;', 'DELETE FROM asistencias;', '');
    for (const r of rows) {
        lines.push(
            'INSERT INTO asistencias (id, nombre, cedula, estado, analista, tipo, mesa, empresa, observacion, condicion, extra, fecha_registro, fecha_actualizacion, sync_epoch) VALUES (' +
                [
                    intOr(r.id, 1),
                    sqlValue(textOr(r.nombre, 'SIN NOMBRE')),
                    sqlValue(textOr(r.cedula)),
                    sqlValue(r.estado === 'SI' ? 'SI' : ''),
                    sqlValue(textOr(r.analista)),
                    sqlValue(textOr(r.tipo)),
                    sqlValue(textOr(r.mesa)),
                    sqlValue(textOr(r.empresa)),
                    sqlValue(textOr(r.observacion)),
                    sqlValue(textOr(r.condicion)),
                    sqlValue(textOr(r.extra)),
                    sqlValue(ts(r.fecha_registro)),
                    sqlValue(ts(r.fecha_actualizacion)),
                    intOr(r.sync_epoch),
                ].join(', ') +
                ');'
        );
    }
    totalFilas += rows.length;
    resumen.push(['asistencias', rows.length]);
    lines.push('');
}

// ---- ASISTENCIA_LOG ----------------------------------------
if (tableExists('asistencia_log')) {
    const rows = queryRows(`
        SELECT id_log, id_persona, estado_anterior, estado_nuevo, analista,
               ip_address, user_agent,
               to_char(fecha_cambio, 'YYYY-MM-DD HH24:MI:SS') AS fecha_cambio
          FROM asistencia_log
         ORDER BY id_log`);
    for (const r of rows) {
        lines.push(
            'INSERT INTO asistencia_log (id_log, id_persona, estado_anterior, estado_nuevo, analista, ip_address, user_agent, fecha_cambio) VALUES (' +
                [
                    intOr(r.id_log),
                    intOr(r.id_persona),
                    sqlValue(textOr(r.estado_anterior)),
                    sqlValue(textOr(r.estado_nuevo)),
                    sqlValue(textOr(r.analista)),
                    sqlValue(textOr(r.ip_address)),
                    sqlValue(textOr(r.user_agent)),
                    sqlValue(ts(r.fecha_cambio)),
                ].join(', ') +
                ');'
        );
    }
    totalFilas += rows.length;
    resumen.push(['asistencia_log', rows.length]);
    lines.push('');
}

// ---- USUARIOS ----------------------------------------------
if (tableExists('usuarios')) {
    const rows = queryRows(`
        SELECT id, username, password, nombre_completo, rol, totp_secret, totp_enabled
          FROM usuarios ORDER BY id`);
    for (const r of rows) {
        lines.push(
            'INSERT OR REPLACE INTO usuarios (id, username, password, nombre_completo, rol, totp_secret, totp_enabled) VALUES (' +
                [
                    intOr(r.id),
                    sqlValue(textOr(r.username)),
                    sqlValue(bcryptForJs(r.password)),
                    sqlValue(textOr(r.nombre_completo)),
                    sqlValue(textOr(r.rol, 'analista')),
                    r.totp_secret ? sqlValue(r.totp_secret) : 'NULL',
                    boolInt(r.totp_enabled),
                ].join(', ') +
                ');'
        );
    }
    totalFilas += rows.length;
    resumen.push(['usuarios', rows.length]);
    lines.push('');
}

// ---- SECURITY_EVENTS ---------------------------------------
if (tableExists('security_events')) {
    const rows = queryRows(`
        SELECT id, to_char(fecha, 'YYYY-MM-DD HH24:MI:SS') AS fecha,
               username, ip, evento, detalle
          FROM security_events ORDER BY id`);
    lines.push('DELETE FROM security_events;');
    for (const r of rows) {
        lines.push(
            'INSERT INTO security_events (id, fecha, username, ip, evento, detalle) VALUES (' +
                [
                    intOr(r.id),
                    sqlValue(ts(r.fecha)),
                    sqlValue(textOr(r.username)),
                    sqlValue(textOr(r.ip)),
                    sqlValue(textOr(r.evento, 'evento')),
                    sqlValue(textOr(r.detalle)),
                ].join(', ') +
                ');'
        );
    }
    totalFilas += rows.length;
    resumen.push(['security_events', rows.length]);
    lines.push('');
}

// ---- SECURITY_ALERTS ---------------------------------------
if (tableExists('security_alerts')) {
    const rows = queryRows(`
        SELECT id, to_char(fecha, 'YYYY-MM-DD HH24:MI:SS') AS fecha,
               nivel, titulo, mensaje, leido
          FROM security_alerts ORDER BY id`);
    lines.push('DELETE FROM security_alerts;');
    for (const r of rows) {
        lines.push(
            'INSERT INTO security_alerts (id, fecha, nivel, titulo, mensaje, leido) VALUES (' +
                [
                    intOr(r.id),
                    sqlValue(ts(r.fecha)),
                    sqlValue(textOr(r.nivel, 'info')),
                    sqlValue(textOr(r.titulo, 'alerta')),
                    sqlValue(textOr(r.mensaje)),
                    boolInt(r.leido),
                ].join(', ') +
                ');'
        );
    }
    totalFilas += rows.length;
    resumen.push(['security_alerts', rows.length]);
    lines.push('');
}

// ---- Mantenimiento (si existe en PG) ------------------------
if (tableExists('mantenimiento_sistema')) {
    const rows = queryRows(`
        SELECT nombre,
               to_char(ultima_ejecucion, 'YYYY-MM-DD HH24:MI:SS') AS ultima_ejecucion,
               to_char(proxima_ejecucion, 'YYYY-MM-DD HH24:MI:SS') AS proxima_ejecucion,
               ultimo_resultado, COALESCE(duracion_ms, 0) AS duracion_ms
          FROM mantenimiento_sistema`);
    for (const r of rows) {
        lines.push(
            'INSERT OR REPLACE INTO mantenimiento_sistema (nombre, ultima_ejecucion, proxima_ejecucion, ultimo_resultado, duracion_ms) VALUES (' +
                [
                    sqlValue(textOr(r.nombre, 'auto_5dias')),
                    sqlValue(ts(r.ultima_ejecucion)),
                    sqlValue(ts(r.proxima_ejecucion)),
                    sqlValue(textOr(r.ultimo_resultado)),
                    intOr(r.duracion_ms),
                ].join(', ') +
                ');'
        );
    }
    resumen.push(['mantenimiento_sistema', rows.length]);
    lines.push('');
}

lines.push('PRAGMA foreign_keys = ON;', '');

writeFileSync(outFile, lines.join('\n'), 'utf8');

console.log(`✔ Exportación completada: ${outFile}`);
console.log(`  Filas exportadas: ${totalFilas}`);
for (const [t, n] of resumen) console.log(`   · ${t}: ${n}`);
console.log('\nSiguiente paso:');
console.log('  npx wrangler d1 execute alarcon-db --remote --file=pg-to-d1.sql');
