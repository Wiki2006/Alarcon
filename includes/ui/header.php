<header class="dash-header">
    <div class="brand-section">
        <div class="logo-nav"></div>
        <div class="header-titles">
            <span class="kicker">Sistema de Control de Acceso</span>
            <div class="brand-badge">
                <h1>ALARCÓN<span>SEGURIDAD</span></h1>
            </div>
        </div>
    </div>

    <?php $inicial = $inicial ?? strtoupper(substr($_SESSION['analista'] ?? 'A', 0, 1)); ?>
    <div class="user-widget">
        <!-- Fila superior: reloj, estado DB, turno, herramientas -->
        <div class="header-top-row">
            <div class="header-clock" id="header-clock" title="Hora y Fecha Operativa del Sistema">
                <span class="clock-time" id="clock-time">--:--:--</span>
                <span class="clock-date" id="clock-date">-- --- ----</span>
            </div>
            <?php
            $mantenimiento_tooltip = 'Estado de la base de datos y latencia';
            if (!empty($mantenimiento_estado['proxima_ejecucion'])) {
                $ts_proximo = strtotime((string)$mantenimiento_estado['proxima_ejecucion']);
                if ($ts_proximo !== false) {
                    $mantenimiento_tooltip .= ' · Próximo mantenimiento automático: '
                        . date('d/m/Y H:i', $ts_proximo);
                }
            }
            ?>
            <div class="mode-badge-db" title="<?php echo htmlspecialchars($mantenimiento_tooltip, ENT_QUOTES, 'UTF-8'); ?>">
                🟢 DB <span id="db-latency"><?php echo $db_latency ?? 5; ?></span>ms
            </div>
            <div class="shift-wrapper">
                <?php
                // Respetar el turno ya fijado (automático o manual) en la sesión.
                if (empty($_SESSION['turno'])) {
                    $hour = (int)date('G');
                    if ($hour >= 6 && $hour < 14) {
                        $_SESSION['turno'] = 'Mañana';
                    } elseif ($hour >= 14 && $hour < 22) {
                        $_SESSION['turno'] = 'Tarde';
                    } else {
                        $_SESSION['turno'] = 'Nocturno';
                    }
                }
                $auto_shift = $_SESSION['turno'];
                $auto_icon = $auto_shift === 'Tarde' ? '🌤️' : ($auto_shift === 'Nocturno' ? '🌙' : '☀️');
                ?>
                <div id="shift-badge" class="select-shift" style="cursor: default; display: inline-flex; align-items: center; gap: 6px;" title="Turno Operativo Automático según la hora"><?php echo $auto_icon . ' ' . $auto_shift; ?></div>
            </div>
            <button type="button" class="btn-theme" id="btn-theme" onclick="toggleTheme()" title="Cambiar tema">🌙</button>
            <button type="button" class="btn-theme" id="btn-fullscreen" onclick="toggleFullScreen()" title="Pantalla Completa (F11)">⛶</button>
            <button type="button" class="btn-theme" id="btn-shortcuts" onclick="toggleShortcutsModal()" title="Atajos de teclado (?)">⌨️</button>
            <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
            <button type="button" class="btn-theme" id="btn-temas" onclick="toggleTemas()" title="Seleccionar tema" aria-label="Seleccionar tema">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 3a9 9 0 1 0 0 18c1.66 0 2.5-1 2.5-2.2 0-1.2-.83-1.8-.83-2.8 0-1 .8-1.8 2-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.2-9-7.2Z"></path>
                    <circle cx="7.5" cy="11.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="10" cy="7.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="14.5" cy="7.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="17.5" cy="11" r="1.1" fill="currentColor" stroke="none"></circle>
                </svg>
            </button>
            <?php endif; ?>
            <?php if (is_https()): ?>
            <div class="badge-secure">🔒 HTTPS</div>
            <?php endif; ?>
        </div>

        <!-- Fila inferior: acciones + usuario + salir -->
        <div class="header-bottom-row">
            <div class="header-actions">
            <?php if (($_SESSION['rol'] ?? '') !== 'stack'): ?>
                <button class="btn-scan-main" onclick="startScanner()" title="Escanear código QR">
                    <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M3 7V5a2 2 0 0 1 2-2h2"></path>
                        <path d="M17 3h2a2 2 0 0 1 2 2v2"></path>
                        <path d="M21 17v2a2 2 0 0 1-2 2h-2"></path>
                        <path d="M7 21H5a2 2 0 0 1-2-2v-2"></path>
                        <line x1="7" y1="12" x2="17" y2="12"></line>
                    </svg>
                    <span>ESCANEAR</span>
                </button>
            <?php endif; ?>

            <?php if (($_SESSION['rol'] ?? '') !== 'stack'): ?>
            <a href="exportar_qrs.php" class="btn-scan-main" title="Exportar todos los QR">
                <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M3 3h7v7H3z"></path>
                    <path d="M14 3h7v7h-7z"></path>
                    <path d="M14 14h7v7h-7z"></path>
                    <path d="M3 14h3v3H3z"></path>
                    <path d="M7 14h3v3H7z"></path>
                    <path d="M11 14h2v2h-2z"></path>
                    <path d="M14 11h3v3h-3z"></path>
                    <path d="M18 11h3v3h-3z"></path>
                    <path d="M11 18h3v3h-3z"></path>
                    <path d="M17 18h3v3h-3z"></path>
                    <path d="M8 20v3"></path>
                </svg>
                <span>EXPORTAR QR</span>
            </a>
            <?php endif; ?>

            <?php if (($_SESSION['rol'] ?? '') === 'admin'): ?>
            <a href="admin_usuarios.php" class="btn-scan-main" title="Panel de Administración">
                <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <line x1="19" y1="8" x2="19" y2="14"></line>
                    <line x1="22" y1="11" x2="16" y2="11"></line>
                </svg>
                <span>PANEL ADMIN</span>
            </a>
            <?php endif; ?>
            </div>

            <button type="button" class="btn-sound" id="btn-sound" onclick="toggleSound()" title="Sonidos"></button>

            <div class="user-pill">
                <div class="user-avatar">
                    <?php echo htmlspecialchars($inicial, ENT_QUOTES, 'UTF-8'); ?>
                </div>
                <span class="user-name-text">
                    <?php echo htmlspecialchars($_SESSION['analista'] ?? '', ENT_QUOTES, 'UTF-8'); ?>
                </span>
                <span class="rol-badge"><?php echo strtoupper($_SESSION['rol'] ?? 'analista'); ?></span>
            </div>
            <a href="../app/control.php?logout=1&csrf=<?php echo urlencode(csrf_token()); ?>" class="logout-btn">SALIR</a>
        </div>

        <!-- Panel de temas (oculto por defecto) -->
        <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
        <div id="tema-panel" class="tema-selector" style="display:none;">
            <span class="tema-title">Elegir tema</span>
            <button onclick="setTema('dark')">OSCURO</button>
            <button onclick="setTema('light')">CLARO</button>
            <button onclick="setTema('noche')">NOCHE</button>
            <button onclick="setTema('seguridad')">SEGURIDAD</button>
        </div>
        <?php endif; ?>
    </div>
</header>
