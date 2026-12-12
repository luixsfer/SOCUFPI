@echo off
setlocal
cd /d "%~dp0"
set "PUBLIC_ORIGIN="
set "NODE_ENV=development"
set "PORT=3000"
set "DATA_DIR=%~dp0dados"
set "RUNTIME="
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do if not defined RUNTIME set "RUNTIME=%%N"
if defined RUNTIME (
  "%RUNTIME%" -e "process.exit(+process.versions.node.split('.')[0]>=24?0:1)"
  if errorlevel 1 set "RUNTIME="
)
if not defined RUNTIME (
  for /f "usebackq delims=" %%N in (`powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1"`) do set "RUNTIME=%%N"
)
if not defined RUNTIME (
  echo Para iniciar, instale o Node.js 24 LTS em https://nodejs.org/ e tente outra vez.
  pause
  exit /b 1
)
echo Deixe esta janela aberta. Para parar, pressione Ctrl+C.
"%RUNTIME%" server.mjs --open
if errorlevel 1 pause
