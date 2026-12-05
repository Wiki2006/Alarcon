// ============================================================
// Exportar asistencias a XLSX (app/export_xlsx.php)
// ============================================================
import * as XLSX from 'xlsx';
import { all } from '../db.js';
import { requireAdmin } from '../http.js';
import { localNow } from '../util.js';

const COLUMNS = [
    ['ID', 'id'],
    ['Nombre', 'nombre'],
    ['Cédula', 'cedula'],
    ['Tipo / Parte', 'tipo'],
    ['Mesa', 'mesa'],
    ['Empresa', 'empresa'],
    ['Condición', 'condicion'],
    ['Estado', 'estado'],
    ['Analista', 'analista'],
    ['Observación', 'observacion'],
    ['Dato extra', 'extra'],
    ['Actualizado', 'fecha_actualizacion'],
];

export async function handleExportXlsx(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { db, env } = state;
    const rows = await all(
        db,
        `SELECT id, nombre, cedula, tipo, mesa, empresa, condicion, estado, analista,
                observacion, extra, fecha_actualizacion
           FROM asistencias ORDER BY tipo, nombre`
    );

    const aoa = [COLUMNS.map(([h]) => h)];
    for (const r of rows) {
        aoa.push(
            COLUMNS.map(([, field]) => {
                const v = r[field];
                if (field === 'id') return Number(v) || 0;
                return v === null || v === undefined ? '' : String(v);
            })
        );
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
        { wch: 8 }, { wch: 32 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 24 },
        { wch: 18 }, { wch: 10 }, { wch: 18 }, { wch: 28 }, { wch: 28 }, { wch: 20 },
    ];
    if (aoa.length > 1) {
        ws['!autofilter'] = { ref: `A1:L${aoa.length}` };
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Asistencias');

    const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true });
    const fecha = localNow(env).slice(0, 10);

    return new Response(data, {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="Alarcon_asistencias_${fecha}.xlsx"`,
            'Cache-Control': 'no-store, no-cache',
        },
    });
}
