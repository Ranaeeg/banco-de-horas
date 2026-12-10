<#
  Cria os atalhos do Banco de Horas neste computador (rode uma vez: npm run atalhos):
    - Área de trabalho e Menu Iniciar: "Banco de Horas" sobe o servidor (se preciso) e abre o sistema.
  Remove o atalho antigo da pasta Inicializar, se existir.
  Para desfazer: npm run atalhos -- -Remover
#>
param([switch]$Remover)

$ErrorActionPreference = 'Stop'
$nome = 'Banco de Horas'
$lancador = Join-Path $PSScriptRoot 'BancoDeHoras.exe'
$fonte = Join-Path $PSScriptRoot 'BancoDeHoras.cs'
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

$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) {
  $csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path -LiteralPath $csc)) { throw 'Compilador C# do .NET Framework não encontrado.' }
& $csc /nologo /target:winexe "/win32icon:$icone" "/out:$lancador" $fonte
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o lançador do Banco de Horas.' }

if (Test-Path -LiteralPath $destinos.Startup) {
  Remove-Item -LiteralPath $destinos.Startup
  Write-Host "Removido: $($destinos.Startup)"
}

$shell = New-Object -ComObject WScript.Shell
foreach ($caminho in @($destinos.Desktop, $destinos.Menu)) {
  $lnk = $shell.CreateShortcut($caminho)
  $lnk.TargetPath = $lancador
  $lnk.Arguments = ''
  $lnk.WorkingDirectory = $PSScriptRoot
  $lnk.IconLocation = $icone
  $lnk.Description = 'Abre o Banco de Horas'
  $lnk.Save()
  Write-Host "Criado: $caminho"
}
