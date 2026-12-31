# ============================================================================
# Haven PMS Training 1.0.0 — Local Folder Installer (Install-Local.ps1)
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.
# Extracts dist\HavenPMS-1.0.0-Portable.zip into "Haven Training\" beside this
# script, preserves any existing StudentData\ folder, verifies every file's
# SHA-256 against .build\app\, and creates/verifies "Start Haven PMS.lnk".
# ============================================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location $PSScriptRoot

$target = Join-Path $PSScriptRoot 'Haven Training'
$marker = Join-Path $target 'local.install'
$shortcut = Join-Path $PSScriptRoot 'Start Haven PMS.lnk'

# Refuse to overwrite an unrelated directory.
if ((Test-Path -LiteralPath $target) -and !(Test-Path -LiteralPath $marker)) {
    throw 'The target directory already exists and is not a Haven installation.'
}

# Prevent file-in-use errors if this folder copy is currently running.
if (Get-Process -Name Haven -ErrorAction SilentlyContinue | Where-Object Path -eq (Join-Path $target 'Haven.exe')) {
    throw 'Close this copy of Haven before updating.'
}

$source = Join-Path $PSScriptRoot 'dist\HavenPMS-1.0.0-Portable.zip'
if (!(Test-Path $source)) { throw 'Build and validate the desktop package first.' }

# Extract portable files (StudentData\ is not in the ZIP, so progress is preserved).
New-Item -ItemType Directory -Force -Path $target | Out-Null
Set-Content -LiteralPath $marker -Value 'Haven Training 1.0.0'
Expand-Archive -LiteralPath $source -DestinationPath $target -Force

# Load System.IO.Compression assembly for Windows PowerShell 5.1 compatibility.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$exe = Join-Path $target 'Haven.exe'
$package = [IO.Compression.ZipFile]::OpenRead($source)
try {
    foreach ($entry in $package.Entries) {
        if (!$entry.Name) { continue }
        $relative = $entry.FullName
        $installed = Join-Path $target $relative
        $built = Join-Path $PSScriptRoot ".build\app\$relative"
        if ((Get-FileHash -LiteralPath $installed).Hash -ne (Get-FileHash -LiteralPath $built).Hash) {
            throw "Installed file does not match build: $relative"
        }
    }
} finally {
    $package.Dispose()
}

# Create and verify the launcher shortcut inside the workspace folder.
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($shortcut)
if ((Test-Path -LiteralPath $shortcut) -and $link.TargetPath -ne $exe) {
    throw 'Shortcut name already in use.'
}
$link.TargetPath = $exe
$link.WorkingDirectory = $target
$link.Description = 'Haven PMS Training · Front desk practice'
$link.IconLocation = "$exe,0"
$link.Save()
if ($shell.CreateShortcut($shortcut).TargetPath -ne $exe) {
    throw 'Could not verify shortcut'
}

Write-Output "Installed: $exe"
Write-Output "Launch: $shortcut"
