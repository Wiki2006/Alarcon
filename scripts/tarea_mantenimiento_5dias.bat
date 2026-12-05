@echo off
REM ============================================================
REM  ALARCON SEGURIDAD - MANTENIMIENTO DE BASE DE DATOS (5 DIAS)
REM  Este script se puede ejecutar a mano o desde el Programador
REM  de tareas de Windows. El PHP decide si ya pasaron 5 dias.
REM ============================================================
setlocal enabledelayedexpansion

set "PHP_BIN="

REM 1) Buscar la version de PHP de WAMP que tenga pdo_pgsql habilitado.
for /d %%D in ("C:\wamp64\bin\php\php*") do (
    if exist "%%D\php.exe" (
        "%%D\php.exe" -m 2>nul | findstr /I /C:pdo_pgsql >nul
        if not errorlevel 1 set "PHP_BIN=%%D\php.exe"
    )
)
for /d %%D in ("C:\wamp\bin\php\php*") do (
    if exist "%%D\php.exe" (
        "%%D\php.exe" -m 2>nul | findstr /I /C:pdo_pgsql >nul
        if not errorlevel 1 set "PHP_BIN=%%D\php.exe"
    )
)

REM 2) Si no se encontro, usar el PHP del PATH.
if not defined PHP_BIN set "PHP_BIN=php"

"%PHP_BIN%" "%~dp0mantenimiento.php" %*
set "CODIGO=%ERRORLEVEL%"
endlocal & exit /b %CODIGO%
