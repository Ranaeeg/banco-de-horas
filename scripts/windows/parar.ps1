<#
  Para o servidor do Banco de Horas que está rodando em segundo plano (npm run parar).
#>
$ErrorActionPreference = 'Stop'
$projeto = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

$porta = 3000
$envFile = Join-Path $projeto '.env'
if (Test-Path $envFile) {
  foreach ($linha in Get-Content $envFile) {
    if ($linha -match '^\s*PORT\s*=\s*(\d+)') { $porta = [int]$Matches[1] }
  }
}

$pids = Get-NetTCPConnection -LocalPort $porta -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique
$nodes = $pids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue } |
  Where-Object { $_.ProcessName -eq 'node' }

if (-not $nodes) { Write-Host "Nenhum servidor na porta $porta."; exit 0 }
$nodes | Stop-Process -Force
Write-Host "Servidor da porta $porta parado."
