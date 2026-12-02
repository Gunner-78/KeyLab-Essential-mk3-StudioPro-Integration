# Installs the KeyLab Essential mk3 device into Fender Studio Pro 8 (and Studio One 6/7, if present).
# Easiest: double-click install-windows.bat. Quit Studio Pro first - devices are only read at startup.

$ErrorActionPreference = "Stop"
$src = Join-Path $PSScriptRoot "Arturia\KeyLab Essential mk3"

if (-not (Test-Path (Join-Path $src "KeyLabEssentialMk3.device"))) {
    Write-Host "Cannot find the device files next to this installer ($src)."
    exit 1
}

$profiles = @()
foreach ($root in @((Join-Path $env:APPDATA "Fender"), (Join-Path $env:APPDATA "PreSonus"))) {
    if (Test-Path $root) {
        $profiles += Get-ChildItem -Path $root -Directory |
            Where-Object { $_.Name -like "Studio Pro*" -or $_.Name -like "Studio One*" }
    }
}

if ($profiles.Count -eq 0) {
    Write-Host "No Studio Pro / Studio One user folder found under $env:APPDATA\Fender or $env:APPDATA\PreSonus."
    Write-Host "Start Studio Pro once, quit it, and run this again - or copy the folder"
    Write-Host "  Arturia\KeyLab Essential mk3"
    Write-Host "into  <your profile>\User Devices\  by hand."
    exit 1
}

foreach ($p in $profiles) {
    $target = Join-Path $p.FullName "User Devices\Arturia\KeyLab Essential mk3"
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Path (Join-Path $src "*") -Destination $target -Force
    Write-Host "Installed -> $target"
}

Write-Host ""
Write-Host "Done. Start Studio Pro, then open Options (Ctrl+,) > External Devices > Add..."
Write-Host "and pick  Arturia > KeyLab Essential mk3."
