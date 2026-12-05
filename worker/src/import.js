// ============================================================
// Importación de Excel (.xlsx multi-hoja) y CSV
// ============================================================
import * as XLSX from 'xlsx';
import { all, first } from './db.js';
import { localNow } from './util.js';

// ---------------------------------------------------------------
// Normalización y detección de columnas
// ---------------------------------------------------------------
export function impNormalizar(valor) {
    let s = String(valor ?? '').trim().toLowerCase();
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/[^a-z0-9#. ]+/g, ' ');
    s = s.replace(/\s+/g, ' ');
    return s.trim();
}

const ID_NAMES = ['n', 'id', 'num', 'no', 'numero', '#', 'numero de persona', 'no de persona', 'identificador'];
const NOMBRE_NAMES = ['nom', 'nombe', 'nombres', 'apellidos', 'nombre completo', 'nombre y apellido', 'persona', 'invitado', 'invitada'];
const CEDULA_NAMES = ['ci', 'c', 'ced', 'dni', 'pasaporte', 'carnet', 'carne', 'ruc'];
const EMPRESA_NAMES = ['empresa', 'compania', 'organizacion', 'institucion', 'ente', 'corporacion', 'negocio', 'firma', 'razon social', 'cliente', 'entidad', 'proveedor', 'contratista'];
const OBS_NAMES = ['obs', 'observaciones', 'notas', 'comentario', 'detalle', 'observacion'];
const ESTADO_NAMES = ['estado', 'asistencia', 'presente', 'asistio', 'ingreso', 'acceso'];
const ANALISTA_NAMES = ['analista', 'usuario', 'responsable', 'encargado', 'operador'];
const CONDICION_NAMES = ['condicion', 'condiciones', 'rol', 'tipo de persona', 'clasificacion', 'estatus', 'caracter', 'categoria', 'grupo', 'sector', 'tipo persona'];

/**
 * Analiza una fila de cabecera y devuelve el mapa campo→índice.
 * @param {Array} cabeza
 * @param {'xlsx'|'csv'} modo
 */
export function impDetectarCampos(cabeza, modo = 'xlsx') {
    const mapa = {};
    for (let idx = 0; idx < cabeza.length; idx++) {
        const n = impNormalizar(cabeza[idx]);
        if (n === '') continue;

        if (ID_NAMES.includes(n)) {
            if (mapa.id === undefined) mapa.id = idx;
            continue;
        }

        const esNombre =
            n.includes('nombre') || n.includes('apellido') || n.includes('persona') ||
            n.includes('invitado') || NOMBRE_NAMES.includes(n);
        if (esNombre && mapa.nombre === undefined) mapa.nombre = idx;

        const esCedula =
            n.includes('cedula') || n.includes('identificacion') || n.includes('identidad') ||
            CEDULA_NAMES.includes(n);
        if (esCedula) {
            if (mapa.cedula === undefined) mapa.cedula = idx;
            continue;
        }

        if (n.includes('mesa') || ['mes', 'numero de mesa', 'no de mesa', 'mesa numero', 'mesa#'].includes(n)) {
            if (mapa.mesa === undefined) mapa.mesa = idx;
            continue;
        }

        const esEmpresa =
            n.includes('empresa') || n.includes('compania') || n.includes('organizacion') ||
            n.includes('institucion') || n.includes('corporacion') || n.includes('ente') ||
            n.includes('razon social') || n.includes('proveedor') || n.includes('contratista') ||
            EMPRESA_NAMES.includes(n);
        if (esEmpresa) {
            if (mapa.empresa === undefined) mapa.empresa = idx;
            continue;
        }

        if (
            n.includes('observ') || n === 'obs' || n.includes('nota') || n.includes('comentario') ||
            n.includes('detalle') || OBS_NAMES.includes(n)
        ) {
            if (mapa.observacion === undefined) mapa.observacion = idx;
            continue;
        }

        if (
            n === 'estado' || n.includes('asistencia') || n === 'acceso' || n === 'ingreso' ||
            n.includes('presente') || n.includes('asistio') || ESTADO_NAMES.includes(n)
        ) {
            if (mapa.estado === undefined) mapa.estado = idx;
            continue;
        }

        if (
            n.includes('analista') || n.includes('usuario') || n.includes('responsable') ||
            n.includes('encargado') || ANALISTA_NAMES.includes(n)
        ) {
            if (mapa.analista === undefined) mapa.analista = idx;
            continue;
        }

        let esCondicion =
            n.includes('condicion') || n === 'rol' || n.includes('tipo de persona') ||
            n.includes('tipo de invitado') || n.includes('clasificacion') || n.includes('estatus') ||
            n.includes('caracter') || n.includes('categoria') || n.includes('grupo') ||
            n.includes('sector') || n.includes('area') || n.includes('departamento') ||
            n.includes('invitado') || n.includes('graduando') || CONDICION_NAMES.includes(n);
        if (modo === 'xlsx') {
            // En Excel la hoja ES la parte: cualquier columna "tipo" es la condición.
            esCondicion = esCondicion || n.includes('tipo');
        }
        if (esCondicion) {
            if (mapa.condicion === undefined) mapa.condicion = idx;
            continue;
        }

        if (modo === 'csv' && (n.includes('tipo') || n.includes('parte') || n.includes('categoria'))) {
            if (mapa.tipo === undefined) mapa.tipo = idx;
            continue;
        }
    }

    // Columnas no estándar → datos adicionales.
    const asignados = Object.values(mapa).filter((v) => Number.isInteger(v));
    for (let idx = 0; idx < cabeza.length; idx++) {
        if (!asignados.includes(idx) && String(cabeza[idx] ?? '').trim() !== '') {
            if (!mapa.__extra) mapa.__extra = {};
            mapa.__extra[idx] = String(cabeza[idx]).trim();
        }
    }

    return mapa;
}

// ---------------------------------------------------------------
// Lectura del archivo
// ---------------------------------------------------------------
function bytesMagic(bytes) {
    return Array.from(bytes.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('');
}

function parseCsv(text, delim) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delim) {
            row.push(field);
            field = '';
        } else if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else if (ch === '\r') {
            // ignorar; el \n cierra la fila
        } else {
            field += ch;
        }
    }
    if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows.map((r) => r.map((v) => String(v ?? '').trim()));
}

/**
 * Lee un archivo y devuelve { formato, hojas: [{ nombre, filas }] }.
 */
export function impLeerArchivo(buffer, nombreArchivo = 'archivo') {
    const bytes = new Uint8Array(buffer);
    const magic = bytesMagic(bytes);

    if (magic === 'd0cf11e0') {
        throw new Error(
            'Este archivo es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx ' +
            '(Archivo > Guardar como > Libro de Excel .xlsx) para poder importarlo.'
        );
    }

    if (magic === '504b0304' || magic === '504b0506') {
        const wb = XLSX.read(bytes, { type: 'array', cellDates: false });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
            throw new Error('El archivo .xlsx no contiene hojas.');
        }
        const hojas = wb.SheetNames.map((nombre) => {
            const ws = wb.Sheets[nombre];
            const filas = XLSX.utils.sheet_to_json(ws, {
                header: 1,
                raw: false,
                defval: '',
                blankrows: false,
            });
            return {
                nombre,
                filas: filas.map((fila) => fila.map((v) => String(v ?? '').trim())),
            };
        });
        return { formato: 'xlsx', hojas };
    }

    // CSV
    let contenido = new TextDecoder('utf-8').decode(bytes);
    if (contenido.charCodeAt(0) === 0xfeff) contenido = contenido.slice(1);
    const delim = (contenido.split(';').length >= contenido.split(',').length) ? ';' : ',';
    const filas = parseCsv(contenido, delim);
    const base = String(nombreArchivo || 'archivo').replace(/\.[^.]+$/, '');
    return { formato: 'csv', hojas: [{ nombre: base, filas }] };
}

export function impValidarExtension(nombreArchivo) {
    const ext = String(nombreArchivo || '').split('.').pop().toLowerCase();
    return ext === 'xlsx' || ext === 'csv';
}

// ---------------------------------------------------------------
// Procesamiento e inserción en D1
// ---------------------------------------------------------------
function ubicarCabecera(filas, formato) {
    const n = filas.length;
    const rango = Math.min(n, 15);
    for (let i = 0; i < rango; i++) {
        const mapa = impDetectarCampos(filas[i], formato);
        if (Object.keys(mapa).length >= 2) return { indice: i, mapa };
    }
    for (let i = 0; i < n; i++) {
        if (filas[i].some((v) => String(v ?? '').trim() !== '')) {
            return { indice: i, mapa: impDetectarCampos(filas[i], formato) };
        }
    }
    return { indice: 0, mapa: {} };
}

const BATCH_SIZE = 40;

export async function impProcesarImportacion(state, hojas, usuario = '', formato = 'xlsx') {
    const db = state.db;
    const ahora = localNow(state.env);
    const epoch = Math.floor(Date.now() / 1000);

    const existentes = await all(db, 'SELECT id, cedula, tipo, nombre FROM asistencias');
    const porCedula = new Map();
    const porNombre = new Map();
    for (const r of existentes) {
        if (r.cedula) porCedula.set(`${String(r.cedula).trim()}|${r.tipo}`, r.id);
        if (r.nombre) porNombre.set(`${String(r.nombre).trim().toLowerCase()}|${r.tipo}`, r.id);
    }

    let siguienteId = Number(
        (await first(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM asistencias'))?.id || 1
    );

    const informe = {
        hojas: [],
        totales: {
            hojas: hojas.length,
            filas: 0,
            nuevos: 0,
            actualizados: 0,
            omitidos: 0,
            errores: 0,
            con_mesa: 0,
            con_empresa: 0,
            con_observacion: 0,
            con_condicion: 0,
            con_extra: 0,
        },
    };

    for (const hoja of hojas) {
        const nombreHoja = String(hoja.nombre || '').trim() || 'SIN NOMBRE';
        const filas = hoja.filas || [];
        const resumen = {
            hoja: nombreHoja,
            filas: 0,
            nuevos: 0,
            actualizados: 0,
            omitidos: 0,
            errores: 0,
            columnas: [],
            con_mesa: 0,
            con_observacion: 0,
            con_condicion: 0,
            n_filas_detectadas: filas.length,
        };

        if (filas.length === 0) {
            informe.hojas.push(resumen);
            continue;
        }

        const { indice: indiceCabecera, mapa } = ubicarCabecera(filas, formato);
        resumen.columnas = Object.keys(mapa);
        if (Object.keys(mapa).length === 0) {
            informe.hojas.push(resumen);
            continue;
        }

        const tieneEstado = mapa.estado !== undefined;
        const tieneTipo = mapa.tipo !== undefined;
        const cabecera = filas[indiceCabecera] || [];

        let pendientes = [];
        let contadores = { nuevos: 0, actualizados: 0, errores: 0, omitidos: 0, con_mesa: 0, con_obs: 0, con_cond: 0, con_empresa: 0, con_extra: 0 };

        const flush = async () => {
            if (pendientes.length === 0) return;
            const lote = pendientes;
            pendientes = [];
            try {
                await db.batch(lote.map((p) => p.stmt));
                for (const p of lote) aplicar(p);
            } catch {
                // Aislar errores fila por fila.
                for (const p of lote) {
                    try {
                        await p.stmt.run();
                        aplicar(p);
                    } catch {
                        contadores.errores++;
                    }
                }
            }
        };

        const aplicar = (p) => {
            if (p.tipo === 'nuevo') contadores.nuevos++;
            else contadores.actualizados++;
            if (p.mesa) contadores.con_mesa++;
            if (p.obs) contadores.con_obs++;
            if (p.cond) contadores.con_cond++;
            if (p.empresa) contadores.con_empresa++;
            if (p.extra) contadores.con_extra++;
        };

        for (let i = indiceCabecera + 1; i < filas.length; i++) {
            const fila = filas[i];
            const val = (campo) => {
                const idx = mapa[campo];
                return idx === undefined ? '' : String(fila[idx] ?? '');
            };

            const nombre = val('nombre').trim();
            const cedula = val('cedula').trim();
            const idExcel = val('id').trim();
            const mesa = val('mesa').trim();
            const empresa = val('empresa').trim();
            const obs = val('observacion').trim();
            const condicion = val('condicion').trim();
            const estado = tieneEstado ? (val('estado').trim().toUpperCase() === 'SI' ? 'SI' : '') : '';
            const tipo = tieneTipo && val('tipo').trim() !== '' ? val('tipo').trim() : nombreHoja;

            const extras = [];
            if (mapa.__extra) {
                for (const [colIdx, colTitle] of Object.entries(mapa.__extra)) {
                    const v = String(fila[Number(colIdx)] ?? '').trim();
                    if (v !== '') extras.push(`${colTitle}: ${v}`);
                }
            }
            const extra = extras.join(' · ');

            if (nombre === '' && cedula === '') {
                if (mesa === '' && obs === '' && idExcel === '' && condicion === '' && empresa === '' && extra === '') {
                    continue;
                }
                contadores.omitidos++;
                continue;
            }

            const claveCedula = `${cedula}|${tipo}`;
            const claveNombre = `${nombre.toLowerCase()}|${tipo}`;
            let idExiste = null;
            if (cedula !== '') idExiste = porCedula.get(claveCedula) ?? null;
            if (idExiste === null && nombre !== '') idExiste = porNombre.get(claveNombre) ?? null;

            let stmt;
            if (idExiste === null || idExiste === undefined) {
                const id = siguienteId++;
                stmt = db
                    .prepare(
                        `INSERT INTO asistencias
                         (id, nombre, cedula, estado, mesa, empresa, observacion, condicion, extra, tipo, analista,
                          fecha_registro, fecha_actualizacion, sync_epoch)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                    )
                    .bind(id, nombre, cedula, estado, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, ahora, epoch);
                porCedula.set(claveCedula, id);
                if (nombre !== '') porNombre.set(claveNombre, id);
                pendientes.push({ stmt, tipo: 'nuevo', mesa, obs, cond: condicion, empresa, extra });
            } else {
                if (tieneEstado) {
                    stmt = db
                        .prepare(
                            `UPDATE asistencias SET nombre = ?, cedula = ?, estado = ?, mesa = ?, empresa = ?,
                             observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ?,
                             fecha_actualizacion = ?, sync_epoch = ? WHERE id = ?`
                        )
                        .bind(nombre, cedula, estado, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, epoch, idExiste);
                } else {
                    stmt = db
                        .prepare(
                            `UPDATE asistencias SET nombre = ?, cedula = ?, mesa = ?, empresa = ?,
                             observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ?,
                             fecha_actualizacion = ?, sync_epoch = ? WHERE id = ?`
                        )
                        .bind(nombre, cedula, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, epoch, idExiste);
                }
                if (cedula !== '') porCedula.set(claveCedula, idExiste);
                if (nombre !== '') porNombre.set(claveNombre, idExiste);
                pendientes.push({ stmt, tipo: 'actualizado', mesa, obs, cond: condicion, empresa, extra });
            }

            if (pendientes.length >= BATCH_SIZE) await flush();
        }

        await flush();

        resumen.filas = contadores.nuevos + contadores.actualizados;
        resumen.nuevos = contadores.nuevos;
        resumen.actualizados = contadores.actualizados;
        resumen.omitidos = contadores.omitidos;
        resumen.errores = contadores.errores;
        resumen.con_mesa = contadores.con_mesa;
        resumen.con_observacion = contadores.con_obs;
        resumen.con_condicion = contadores.con_cond;

        const t = informe.totales;
        t.filas += resumen.filas;
        t.nuevos += resumen.nuevos;
        t.actualizados += resumen.actualizados;
        t.omitidos += resumen.omitidos;
        t.errores += resumen.errores;
        t.con_mesa += resumen.con_mesa;
        t.con_observacion += resumen.con_observacion;
        t.con_condicion += resumen.con_condicion;
        t.con_empresa += contadores.con_empresa;
        t.con_extra += contadores.con_extra;

        informe.hojas.push(resumen);
    }

    return informe;
}

// ---------------------------------------------------------------
// Importación con MAPEO MANUAL de columnas (mapear_columnas.php)
// ---------------------------------------------------------------
/**
 * @param {object} state  { db, env }
 * @param {Array<{nombre:string, filas:Array<Array<string>>, mapeo:Object}>} hojasMapeadas
 * @param {string} usuario
 * @param {string} formato
 */
export async function impProcesarMapeo(state, hojasMapeadas, usuario = '', formato = 'xlsx') {
    const db = state.db;
    const ahora = localNow(state.env);
    const epoch = Math.floor(Date.now() / 1000);

    const existentes = await all(db, 'SELECT id, cedula, tipo, nombre FROM asistencias');
    const porCedula = new Map();
    const porNombre = new Map();
    for (const r of existentes) {
        if (r.cedula) porCedula.set(`${String(r.cedula).trim()}|${r.tipo}`, r.id);
        if (r.nombre) porNombre.set(`${String(r.nombre).trim().toLowerCase()}|${r.tipo}`, r.id);
    }

    let siguienteId = Number(
        (await first(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM asistencias'))?.id || 1
    );

    const totales = {
        hojas: hojasMapeadas.length,
        filas: 0,
        nuevos: 0,
        actualizados: 0,
        omitidos: 0,
        errores: 0,
        con_mesa: 0,
        con_observacion: 0,
        con_condicion: 0,
        con_empresa: 0,
        con_extra: 0,
    };
    const resumenHojas = [];

    for (const hoja of hojasMapeadas) {
        const nombreHoja = String(hoja.nombre || '').trim() || 'SIN NOMBRE';
        const filas = hoja.filas || [];
        const mapeo = hoja.mapeo || {};
        const cabecera = filas[0] || [];

        const resumen = {
            hoja: nombreHoja,
            filas: 0,
            nuevos: 0,
            actualizados: 0,
            omitidos: 0,
            errores: 0,
            con_mesa: 0,
            con_observacion: 0,
            con_condicion: 0,
            columnas: Object.values(mapeo).filter((v) => v !== ''),
        };

        if (filas.length <= 1) {
            resumenHojas.push(resumen);
            continue;
        }

        const val = (fila, campo) => {
            for (const [colIdx, campoMapeado] of Object.entries(mapeo)) {
                if (campoMapeado === campo) {
                    const v = fila[Number(colIdx)];
                    return v === undefined || v === null ? '' : String(v);
                }
            }
            return '';
        };

        let pendientes = [];
        const contadores = { nuevos: 0, actualizados: 0, omitidos: 0, errores: 0, con_mesa: 0, con_obs: 0, con_cond: 0, con_empresa: 0, con_extra: 0 };

        const aplicar = (p) => {
            if (p.tipo === 'nuevo') contadores.nuevos++;
            else contadores.actualizados++;
            if (p.mesa) contadores.con_mesa++;
            if (p.obs) contadores.con_obs++;
            if (p.cond) contadores.con_cond++;
            if (p.empresa) contadores.con_empresa++;
            if (p.extra) contadores.con_extra++;
        };

        const flush = async () => {
            if (!pendientes.length) return;
            const lote = pendientes;
            pendientes = [];
            try {
                await db.batch(lote.map((p) => p.stmt));
                for (const p of lote) aplicar(p);
            } catch {
                for (const p of lote) {
                    try {
                        await p.stmt.run();
                        aplicar(p);
                    } catch {
                        p.contador.errores = (p.contador.errores || 0) + 1;
                    }
                }
            }
        };

        for (let i = 1; i < filas.length; i++) {
            const fila = filas[i] || [];
            const nombre = val(fila, 'nombre').trim();
            const cedula = val(fila, 'cedula').trim();
            const mesa = val(fila, 'mesa').trim();
            const empresa = val(fila, 'empresa').trim();
            const obs = val(fila, 'observacion').trim();
            const condicion = val(fila, 'condicion').trim();
            const estadoRaw = val(fila, 'estado');
            const estado = estadoRaw !== '' ? (estadoRaw.trim().toUpperCase() === 'SI' ? 'SI' : '') : '';
            const tipoMapeado = val(fila, 'tipo').trim();
            const tipo = tipoMapeado !== '' ? tipoMapeado : nombreHoja;

            const extras = [];
            for (let colIdx = 0; colIdx < cabecera.length; colIdx++) {
                const campoMapeado = mapeo[colIdx] ?? '';
                const colNombre = String(cabecera[colIdx] ?? '').trim();
                if (campoMapeado === 'extra' || (campoMapeado === '' && colNombre !== '')) {
                    const v = String(fila[colIdx] ?? '').trim();
                    if (v !== '') extras.push(`${colNombre || 'Columna ' + (colIdx + 1)}: ${v}`);
                }
            }
            const extra = extras.join(' · ');

            if (nombre === '' && cedula === '') {
                if (mesa === '' && obs === '' && condicion === '' && empresa === '' && extra === '') {
                    continue;
                }
                contadores.omitidos++;
                continue;
            }

            const claveCedula = `${cedula}|${tipo}`;
            const claveNombre = `${nombre.toLowerCase()}|${tipo}`;
            let idExiste = null;
            if (cedula !== '') idExiste = porCedula.get(claveCedula) ?? null;
            if (idExiste === null && nombre !== '') idExiste = porNombre.get(claveNombre) ?? null;

            let stmt;
            let accion;
            if (idExiste === null || idExiste === undefined) {
                const id = siguienteId++;
                stmt = db
                    .prepare(
                        `INSERT INTO asistencias
                         (id, nombre, cedula, estado, mesa, empresa, observacion, condicion, extra, tipo, analista,
                          fecha_registro, fecha_actualizacion, sync_epoch)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                    )
                    .bind(id, nombre, cedula, estado, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, ahora, epoch);
                porCedula.set(claveCedula, id);
                if (nombre !== '') porNombre.set(claveNombre, id);
                accion = 'nuevo';
            } else {
                if (estado !== '') {
                    stmt = db
                        .prepare(
                            `UPDATE asistencias SET nombre = ?, cedula = ?, estado = ?, mesa = ?, empresa = ?,
                             observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ?,
                             fecha_actualizacion = ?, sync_epoch = ? WHERE id = ?`
                        )
                        .bind(nombre, cedula, estado, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, epoch, idExiste);
                } else {
                    stmt = db
                        .prepare(
                            `UPDATE asistencias SET nombre = ?, cedula = ?, mesa = ?, empresa = ?,
                             observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ?,
                             fecha_actualizacion = ?, sync_epoch = ? WHERE id = ?`
                        )
                        .bind(nombre, cedula, mesa, empresa, obs, condicion, extra, tipo, usuario, ahora, epoch, idExiste);
                }
                if (cedula !== '') porCedula.set(claveCedula, idExiste);
                if (nombre !== '') porNombre.set(claveNombre, idExiste);
                accion = 'actualizado';
            }

            pendientes.push({
                stmt,
                tipo: accion,
                mesa,
                obs,
                cond: condicion,
                empresa,
                extra,
                contador: contadores,
            });
            if (pendientes.length >= BATCH_SIZE) await flush();
        }

        await flush();

        resumen.filas = contadores.nuevos + contadores.actualizados;
        resumen.nuevos = contadores.nuevos;
        resumen.actualizados = contadores.actualizados;
        resumen.omitidos = contadores.omitidos;
        resumen.errores = contadores.errores;
        resumen.con_mesa = contadores.con_mesa;
        resumen.con_observacion = contadores.con_obs;
        resumen.con_condicion = contadores.con_cond;

        totales.filas += resumen.filas;
        totales.nuevos += resumen.nuevos;
        totales.actualizados += resumen.actualizados;
        totales.omitidos += resumen.omitidos;
        totales.errores += resumen.errores;
        totales.con_mesa += contadores.con_mesa;
        totales.con_observacion += contadores.con_obs;
        totales.con_condicion += contadores.con_cond;
        totales.con_empresa += contadores.con_empresa;
        totales.con_extra += contadores.con_extra;

        resumenHojas.push(resumen);
    }

    return { totales, hojas: resumenHojas, formato };
}
