<#
  Cria os atalhos do Banco de Horas neste computador (rode uma vez: npm run atalhos):
    - Área de trabalho e Menu Iniciar: "Banco de Horas" sobe o servidor (se preciso) e abre o sistema.
    - Inicializar do Windows: sobe o servidor em segundo plano ao entrar no Windows.
  Para desfazer: npm run atalhos -- -Remover
#>
param([switch]$Remover)

$ErrorActionPreference = 'Stop'
$nome = 'Banco de Horas'
$iniciar = Join-Path $PSScriptRoot 'iniciar.ps1'
$icone = Join-Path $PSScriptRoot 'banco-de-horas.ico'

$destinos = @{
  Desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) "$nome.lnk"
  Menu    = Join-Path ([Environment]::GetFolderPath('Programs')) "$nome.lnk"
  Startup = Join-Path ([Environment]::GetFolderPath('Startup')) "$nome (servidor).lnk"
}

if ($Remover) {
  $destinos.Values | Where-Object { Test-Path $_ } | ForEach-Object { Remove-Item $_; Write-Host "Removido: $_" }
  exit 0
}

# Ícone de relógio (o mesmo desenho do favicon), gerado uma vez.
if (-not (Test-Path $icone)) {
  Add-Type -AssemblyName System.Drawing
  $bmp = New-Object System.Drawing.Bitmap 64, 64
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.FillEllipse([System.Drawing.Brushes]::White, 4, 4, 56, 56)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(37, 99, 235)), 6
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
  $g.DrawEllipse($pen, 6, 6, 52, 52)
  $g.DrawLine($pen, 32, 32, 32, 16)
  $g.DrawLine($pen, 32, 32, 42, 38)
  $g.Dispose()
  $ico = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  $fs = [System.IO.File]::Create($icone)
  $ico.Save($fs)
  $fs.Close()
}

# conhost --headless roda o PowerShell sem piscar janela; -WindowStyle Hidden é o reserva.
$shell = New-Object -ComObject WScript.Shell
function New-Atalho($caminho, $argsExtras, $descricao) {
  $lnk = $shell.CreateShortcut($caminho)
  $lnk.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
  $lnk.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$iniciar`" $argsExtras".Trim()
  $lnk.WorkingDirectory = $PSScriptRoot
  $lnk.IconLocation = $icone
  $lnk.Description = $descricao
  $lnk.Save()
  Write-Host "Criado: $caminho"
}

New-Atalho $destinos.Desktop '-Abrir' 'Abre o Banco de Horas'
New-Atalho $destinos.Menu '-Abrir' 'Abre o Banco de Horas'
New-Atalho $destinos.Startup '' 'Inicia o servidor do Banco de Horas ao entrar no Windows'
