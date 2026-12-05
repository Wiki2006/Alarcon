<?php if (($_SESSION['rol'] ?? '') === 'admin'): ?>
    <div class="master-panel">
        <div style="display: flex; justify-content: space-between; align-items: center;">
            <h2 style="font-family: 'Syne', sans-serif; margin: 0; font-size: 1.4rem; color: var(--brand);">REPORTE BALANCE
                MAESTRO</h2>
            <span class="master-badge">ACCESO ADMIN</span>
        </div>
        <div class="master-table-wrap" style="overflow-x: auto; -webkit-overflow-scrolling: touch; margin: 0 -15px; padding: 0 15px;">
            <table class="master-table">
                <thead>
                    <tr>
                        <th>Categoría</th>
                        <th>Total</th>
                        <th>Presentes</th>
                        <th>Faltan</th>
                        <th>Progreso</th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($cats as $c):
                        $si = $cat_stats[$c]['si'];
                        $tot = $cat_stats[$c]['total'];
                        $per = $tot > 0 ? round(($si / $tot) * 100) : 0;
                        ?>
                        <tr>
                            <td style="font-weight: 800; color: <?php echo $color_map[$c]; ?>;">
                                <?php echo htmlspecialchars($c); ?>
                            </td>
                            <td style="font-family: 'Syne'; font-weight: 800;">
                                <?php echo $tot; ?>
                            </td>
                            <td style="color: var(--success); font-weight: 700;">
                                <?php echo $si; ?>
                            </td>
                            <td style="color: var(--danger); opacity: 0.8;">
                                <?php echo $tot - $si; ?>
                            </td>
                            <td style="min-width: 150px;">
                                <div style="display: flex; align-items: center; gap: 10px;">
                                    <div class="progress-bar-container"
                                        style="margin: 0; flex: 1; background: rgba(255,255,255,0.03);">
                                        <div class="progress-fill"
                                            style="width: <?php echo $per; ?>%; background: <?php echo $color_map[$c]; ?>;">
                                        </div>
                                    </div>
                                    <span style="font-size: 0.75rem; font-weight: 800; min-width: 35px; text-align: right;">
                                        <?php echo $per; ?>%
                                    </span>
                                </div>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>

        <div
            style="display: flex; gap: 15px; margin-top: 25px; border-top: 1px solid var(--border); padding-top: 20px; flex-wrap: wrap;">
            <a href="../app/control.php?export=presentes" class="btn-export presentes">
                <svg fill="currentColor" viewBox="0 0 24 24" style="width:16px">
                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path>
                </svg>
                EXPORTAR PRESENTES
            </a>
            <a href="../app/control.php?export=faltantes" class="btn-export faltantes">
                <svg fill="currentColor" viewBox="0 0 24 24" style="width:16px">
                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path>
                </svg>
                EXPORTAR FALTANTES
            </a>
        </div>
    </div>
<?php endif; ?>