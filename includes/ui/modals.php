<!-- UI MODALES -->
<div id="qr-modal" class="modal-overlay" onclick="if(event.target==this) closeQR()">
    <div class="modal-content">
        <span class="close-modal" onclick="closeQR()">✕</span>
        <div class="qr-name" id="qr-name">Nombre Persona</div>
        <div class="qr-container" id="qrcode"></div>
        <p style="color: var(--text-muted); font-size: 0.8rem;">Código QR permanente para acceso rápido</p>
        <button class="btn-filter" onclick="imprimirQR()" style="margin-top: 20px; width: 100%;">IMPRIMIR QR</button>
    </div>
</div>

<div id="scanner-overlay">
    <div id="reader"></div>
    <div class="scanner-status" id="scanner-status">Iniciando cámara…</div>
    <div class="scanner-controls">
        <button class="btn-scanner-close" onclick="stopScanner()">CERRAR ESCÁNER</button>
    </div>
</div>

<!-- MODAL CONFIRMACIÓN POST-ESCANEO -->
<div id="confirm-modal" class="modal-overlay">
    <div class="confirm-card">
        <div class="confirm-avatar" id="conf-avatar">?</div>
        <div class="confirm-name" id="conf-name">Nombre Persona</div>
        <div class="confirm-details">
            <span class="confirm-tag" id="conf-cedula">V-00000000</span>
            <span class="confirm-tag" id="conf-cond" style="display:none;">CONDICIÓN</span>
            <span class="confirm-tag" id="conf-cat">CATEGORÍA</span>
            <span class="confirm-tag" id="conf-mesa" style="display:none;">MESA</span>
            <span class="confirm-tag" id="conf-empresa" style="display:none;">EMPRESA</span>
        </div>
        <div id="conf-extra" style="display:none; font-size:0.72rem; color:var(--text-muted); margin-top:8px; line-height:1.4;"></div>
        <div id="conf-alerta-reingreso" style="display:none; margin: 12px 0 4px; padding: 8px 12px; background: rgba(255, 160, 46, 0.15); border: 1px solid rgba(255, 160, 46, 0.45); border-radius: 8px; font-size: 0.74rem; font-weight: 700; color: #ffa02e; text-align: center; letter-spacing: 0.04em;">
            ⚠️ ATENCIÓN: ESTA PERSONA YA REGISTRÓ INGRESO
        </div>

        <div class="confirm-actions">
            <button class="btn-confirm-no" onclick="closeConfirmQR()">CANCELAR</button>
            <button class="btn-confirm-yes" onclick="executeConfirm()">MARCAR INGRESO</button>
        </div>
    </div>
</div>

<!-- MODAL REGISTRO RÁPIDO DE PERSONA -->
<div id="modal-registro-rapido" class="modal-overlay" onclick="if(event.target==this) cerrarRegistroRapido()">
    <div class="modal-content">
        <span class="close-modal" onclick="cerrarRegistroRapido()">✕</span>
        <div style="font-family: var(--font-display); font-size: 1.3rem; color: var(--brand-3); font-weight: 800; margin-bottom: 20px;">REGISTRO RÁPIDO</div>
        <form id="form-registro-rapido" onsubmit="enviarRegistroRapido(event)">
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Nombre completo</label>
                <input type="text" id="rr-nombre" required placeholder="Ej: Juan Pérez" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Cédula</label>
                <input type="text" id="rr-cedula" required placeholder="Ej: 12345678" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Empresa / Organización</label>
                <input type="text" id="rr-empresa" placeholder="Ej: Seguridad C.A." style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Categoría / Tipo</label>
                <input type="text" id="rr-tipo" placeholder="GENERAL" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Mesa</label>
                <input type="text" id="rr-mesa" placeholder="Ej: Mesa 1" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Condición</label>
                <input type="text" id="rr-condicion" placeholder="Ej: Invitado VIP" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Observación</label>
                <input type="text" id="rr-observacion" placeholder="Notas adicionales" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <input type="hidden" name="csrf_token" value="<?php echo htmlspecialchars(csrf_token(), ENT_QUOTES, 'UTF-8'); ?>">
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                <button type="button" class="btn-confirm-no" onclick="cerrarRegistroRapido()">CANCELAR</button>
                <button type="submit" class="btn-confirm-yes">REGISTRAR PERSONA</button>
            </div>
        </form>
        <div id="rr-mensaje" style="margin-top:14px; font-size:0.78rem; min-height:20px;"></div>
    </div>
</div>

<!-- MODAL DE ATAJOS DE TECLADO -->
<div id="modal-shortcuts" class="modal-overlay" onclick="if(event.target==this) toggleShortcutsModal()">
    <div class="modal-content" style="max-width: 480px; text-align: left;">
        <span class="close-modal" onclick="toggleShortcutsModal()">✕</span>
        <div style="font-family: var(--font-display); font-size: 1.15rem; color: var(--brand-3); font-weight: 800; margin-bottom: 6px; display: flex; align-items: center; gap: 8px;">
            <span>⌨️</span> CENTRO DE CONTROL · ATAJOS
        </div>
        <p style="font-size: 0.72rem; color: var(--text-muted); margin-bottom: 18px; text-transform: uppercase; letter-spacing: 0.08em;">
            Operación rápida sin necesidad de ratón
        </p>

        <div style="display: flex; flex-direction: column; gap: 10px; font-size: 0.8rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Escanear código QR</span>
                <div>
                    <kbd style="background: rgba(231,126,1,0.18); color: var(--brand-3); border: 1px solid var(--brand); padding: 3px 8px; border-radius: 6px; font-weight: 800; font-family: monospace;">F2</kbd> o <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Espacio</kbd>
                </div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Buscar persona</span>
                <div>
                    <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">/</kbd> o <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Ctrl + K</kbd>
                </div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Pantalla Completa (Kiosk)</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">F11</kbd>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Cerrar escáner / modal</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Esc</kbd>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Ver esta ayuda de atajos</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">?</kbd>
            </div>
        </div>

        <button type="button" class="btn-confirm-yes" onclick="toggleShortcutsModal()" style="margin-top: 18px; width: 100%;">ENTENDIDO</button>
    </div>
</div>