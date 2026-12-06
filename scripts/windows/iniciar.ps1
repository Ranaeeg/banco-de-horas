<#
  Inicia o Banco de Horas em segundo plano (sem janela de terminal), se ainda não estiver rodando.
  -Abrir: depois de subir, abre o sistema numa janela própria do Edge (ou no navegador padrão).

  Usado pelos atalhos criados por instalar-atalhos.ps1:
    - Inicializar do Windows: só sobe o servidor ao entrar no Windows.
    - Área de trabalho: sobe (se preciso) e abre o sistema.
#>
param([switch]$Abrir)

$ErrorActionPreference = 'Stop'
$projeto = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

# Porta e endereço vêm do .env (mesmos padrões de src/server/config.js).
$porta = 3000
$hostAddr = '127.0.0.1'
$envFile = Join-Path $projeto '.env'
if (Test-Path $envFile) {
  foreach ($linha in Get-Content $envFile) {
    if ($linha -match '^\s*PORT\s*=\s*(\d+)') { $porta = [int]$Matches[1] }
    if ($linha -match '^\s*HOST\s*=\s*(\S+)') { $hostAddr = $Matches[1] }
  }
}
# 0.0.0.0 escuta em todas as interfaces; este computador acessa por 127.0.0.1.
$acesso = if ($hostAddr -eq '0.0.0.0') { '127.0.0.1' } else { $hostAddr }
$url = "http://${acesso}:$porta"

function Test-Servidor {
  try {
    $r = Invoke-WebRequest -Uri "$url/api/setup" -UseBasicParsing -TimeoutSec 2
    return $r.StatusCode -eq 200
  } catch { return $false }
}

if (-not (Test-Servidor)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { $node = Join-Path $env:ProgramFiles 'nodejs\node.exe' }

  $logs = Join-Path $projeto 'data\logs'
  New-Item -ItemType Directory -Force $logs | Out-Null

  Start-Process -FilePath $node `
    -ArgumentList '--env-file-if-exists=.env', 'src/server/server.js' `
    -WorkingDirectory $projeto `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs 'servidor.log') `
    -RedirectStandardError (Join-Path $logs 'servidor-erros.log')

  # Espera até 20 s o servidor responder.
  $pronto = $false
  for ($i = 0; $i -lt 40 -and -not $pronto; $i++) {
    Start-Sleep -Milliseconds 500
    $pronto = Test-Servidor
  }
  if (-not $pronto) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show(
      "O Banco de Horas não iniciou.`nVeja $logs\servidor-erros.log",
      'Banco de Horas') | Out-Null
    exit 1
  }
}

if ($Abrir) {
  $edge = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($edge) { Start-Process $edge "--app=$url" } else { Start-Process $url }
}
