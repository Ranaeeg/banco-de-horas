<#
  Alternativa pelo PowerShell após compilar o lançador com npm run atalhos.
  -Abrir também abre o sistema no navegador.
#>
param([switch]$Abrir)

$ErrorActionPreference = 'Stop'
$lancador = Join-Path $PSScriptRoot 'BancoDeHoras.exe'
if (-not (Test-Path -LiteralPath $lancador)) {
  throw 'Lançador não encontrado. Rode npm run atalhos para compilá-lo.'
}

$opcoes = @{ FilePath = $lancador; PassThru = $true }
if (-not $Abrir) { $opcoes.ArgumentList = '--sem-navegador' }
$processo = Start-Process @opcoes
try {
  $processo.WaitForExit()
  exit $processo.ExitCode
} finally {
  $processo.Dispose()
}
