@echo off
REM ============================================================
REM  REGISTRAR TAREA PROGRAMADA EN WINDOWS - CADA 5 DIAS
REM  Ejecutar como Administrador para registrar la tarea.
REM ============================================================
echo ============================================================
echo   ALARCON SEGURIDAD - PROGRAMADOR DE MANTENIMIENTO DB (5 DIAS)
echo ============================================================
echo.

set "SCRIPT_BAT=%~dp0tarea_mantenimiento_5dias.bat"
set "NOMBRE_TAREA=Alarcon_Mantenimiento_DB_5Dias"

echo Registrando tarea programada: %NOMBRE_TAREA%
echo Ejecutando cada 5 dias a las 03:00 AM...
echo.

schtasks /create /tn "%NOMBRE_TAREA%" /tr "\"%SCRIPT_BAT%\"" /sc daily /mo 5 /st 03:00 /f /rl HIGHEST

if %ERRORLEVEL% equ 0 (
    echo.
    echo ============================================================
    echo [EXITO] La tarea se registro correctamente en Windows!
    echo Se ejecutara cada 5 dias a las 03:00 AM automaticamente.
    echo ============================================================
) else (
    echo.
    echo ============================================================
    echo [AVISO] No se pudo registrar directamente. Si no ejecutaste
    echo como Administrador, haz clic derecho sobre este archivo y
    echo selecciona "Ejecutar como administrador".
    echo ============================================================
)

echo.
pause

