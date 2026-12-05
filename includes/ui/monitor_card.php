<?php if (in_array($_SESSION['rol'] ?? '', ['stack', 'admin'], true)): ?>
    <div class="monitor-card">
        <div class="monitor-info">
            <span class="monitor-subtitle">Métrica en tiempo real</span>
            <h2 class="monitor-title">Asistencia de Invitados</h2>
            <div class="monitor-metrics">
                <div class="metric-card">
                    <span class="metric-label">Han Ingresado</span>
                    <span class="metric-value metric-val-arrival" id="mon-si">
                        <?php echo $total_si; ?>
                    </span>
                </div>
                <div class="metric-card">
                    <span class="metric-label">Faltan por Llegar</span>
                    <span class="metric-value metric-val-missing" id="mon-no">
                        <?php echo $total_registros - $total_si; ?>
                    </span>
                </div>
                <div class="metric-card">
                    <span class="metric-label">Total Invitados</span>
                    <span class="metric-value metric-val-total">
                        <?php echo $total_registros; ?>
                    </span>
                </div>
            </div>
        </div>
        <div class="chart-container">
            <canvas id="mainChart"></canvas>
            <div class="chart-center">
                <div id="mon-percent">0%</div>
                <span>LLEGADOS</span>
            </div>
        </div>
    </div>
<?php endif; ?>