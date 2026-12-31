# ============================================================================
# Haven PMS Training 1.0.0 — Installer Verification & Portable Packager
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.
# Steps:
#   1. Clean up stale .build\verify-* directories from earlier runs.
#   2. Decompile dist\HavenPMS-1.0.0-Setup.msi with WiX dark.exe.
#   3. Verify all 14 extracted payload files match .build\app\ by SHA-256.
#   4. Compress the verified payload into dist\HavenPMS-1.0.0-Portable.zip.
#   5. Launch the extracted Haven.exe with --smoke-test and check smoke.log.
#   6. Remove the temporary verification folder in a finally block.
# ============================================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Remove any leftover verification directories from prior runs.
Get-ChildItem '.build' -Directory -Filter 'verify-*' -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

$base = Join-Path $PWD ('.build\verify-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path "$base\payload\ui" -Force | Out-Null

try {
    # Extract the embedded CAB payload from the built MSI.
    & .build\wix\tools\dark.exe -nologo -x "$base\cab" dist\HavenPMS-1.0.0-Setup.msi -o "$base\package.wxs" > "$base\dark.log"
    if ($LASTEXITCODE) { throw 'Could not extract installer payload' }

    # Confirm exact file count (6 host/runtime + 8 web UI = 14 files) and hashes.
    $files = Get-ChildItem "$base\cab\File" -File
    if ($files.Count -ne 14) { throw "Unexpected file count: $($files.Count)" }
    foreach ($f in $files) {
        $name = $f.Name
        if ($name -eq 'Exe') { $name = 'Haven.exe' }
        if ($name -match '\.(css|js|html)$') { $name = 'ui\' + $name }
        if ((Get-FileHash $f.FullName).Hash -ne (Get-FileHash ".build\app\$name").Hash) {
            throw "Mismatch: $name"
        }
        Copy-Item -LiteralPath $f.FullName -Destination "$base\payload\$name"
    }
    Write-Output 'All 14 installer payload files match the staging directory.'

    # Emit the standalone portable ZIP from the verified payload.
    Compress-Archive -Path "$base\payload\*" -DestinationPath dist\HavenPMS-1.0.0-Portable.zip -Force

    # Launch the extracted executable headlessly to verify WebView2 + UI startup.
    $desktop = Start-Process -FilePath "$base\payload\Haven.exe" -ArgumentList '--smoke-test' -WindowStyle Hidden -PassThru
    if (!$desktop.WaitForExit(30000)) { throw 'Launch timed out' }
    $log = Get-Content "$base\payload\smoke.log"
    if ($desktop.ExitCode -ne 0 -or $log -notmatch 'PASS') { throw "$log" }
    Write-Output $log
} finally {
    # Always tidy up the temporary extraction folder.
    Remove-Item -LiteralPath $base -Recurse -Force -ErrorAction SilentlyContinue
}
