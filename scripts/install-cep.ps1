# LAPSE!T CEP Installer (Windows)
# Enables PlayerDebugMode for unsigned local CEP extensions and installs dist\cep
param(
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$ExtId = 'LAPSEIT'
$TargetDir = Join-Path "C:\Program Files\Common Files\Adobe\CEP\extensions" $ExtId
$SourceDir = Resolve-Path (Join-Path $PSScriptRoot "..\dist\cep")

# Auto-elevate to Administrator (required for C:\Program Files\...)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
  $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"")
  if ($Uninstall) { $argList += '-Uninstall' }
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList
  exit 0
}

if ($Uninstall) {
  if (Test-Path $TargetDir) {
    Remove-Item -Recurse -Force $TargetDir
    Write-Host "Removed $TargetDir"
  } else {
    Write-Host "Extension not installed at $TargetDir"
  }
  exit 0
}

# Enable PlayerDebugMode for CSXS 5 through 12 (Photoshop CC 2014 - 2025+)
5..12 | ForEach-Object {
  $Key = "HKCU:\Software\Adobe\CSXS.$_"
  if (-not (Test-Path $Key)) {
    New-Item -Path $Key -Force | Out-Null
  }
  Set-ItemProperty -Path $Key -Name "PlayerDebugMode" -Value "1" -Type String
}

if (Test-Path $TargetDir) {
  Remove-Item -Recurse -Force $TargetDir
}
New-Item -ItemType Directory -Path (Split-Path $TargetDir) -Force | Out-Null
Copy-Item -Recurse -Force $SourceDir $TargetDir

Write-Host "LAPSE!T CEP installed to: $TargetDir"
Write-Host "Restart Photoshop and open Window > Extensions (legacy) > LAPSE!T."
