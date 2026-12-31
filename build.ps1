# ============================================================================
# Haven PMS Training 0.3.0 — Build Script (build.ps1)
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.
# Steps:
#   1. Fetch & SHA-256-verify pinned WebView2 SDK and WiX Toolset archives
#      from NuGet (skipped if already cached in .build\).
#   2. Generate the 64x64 teal hotel-bell icon (.build\Haven.ico).
#   3. Stage runtime DLLs, licenses, and web UI files into .build\app\.
#   4. Compile src\Haven.cs into .build\app\Haven.exe (.NET Framework 4.8 x64).
#   5. Compile and link src\setup.wxs into dist\HavenPMS-0.3.0-Setup.msi.
#   6. Create dist\HavenPMS-0.3.0-Portable.zip from staged app files.
#   7. Compile standalone one-click installer dist\HavenPMS-0.3.0-Setup.exe
#      embedding the portable ZIP payload (no MSI service required).
#   8. Emit dist\SHA256SUMS.txt for all release artifacts.
# ============================================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location $PSScriptRoot

# Ensure staging and distribution folders exist.
New-Item -ItemType Directory -Force -Path .build/app/ui, dist | Out-Null

# Helper to download, verify SHA-256, and extract a pinned NuGet package.
function Get-BuildPackage($Name, $Package, $Version, $Hash) {
    $zip = ".build/$Name.zip"
    if (!(Test-Path $zip)) {
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/$Package/$Version/$Package.$Version.nupkg" -OutFile $zip -UseBasicParsing
    }
    if ((Get-FileHash $zip).Hash -ne $Hash) { throw "Unexpected archive for $Package" }
    if (!(Test-Path ".build/$Name")) { Expand-Archive $zip ".build/$Name" }
}

Get-BuildPackage webview microsoft.web.webview2 1.0.3537.50 5EA526BBD728ADDA0DA4D31219267E96460494A427E4894C4E09D9F320F4B9AA
Get-BuildPackage wix wix 3.14.1 15D50463C73DCE31FBEA5440AC33AF47E92D54D4188166D207E9E39577B8FE0F

# Render the application icon programmatically using System.Drawing.
Add-Type -AssemblyName System.Drawing
$img = New-Object System.Drawing.Bitmap 64, 64
$g = [Drawing.Graphics]::FromImage($img)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([Drawing.ColorTranslator]::FromHtml('#103847'))
$pen = New-Object Drawing.Pen ([Drawing.ColorTranslator]::FromHtml('#94ebd8')), 4
$g.DrawArc($pen, 11, 18, 42, 44, 180, 180)
$g.DrawLine($pen, 9, 41, 55, 41)
$g.DrawLine($pen, 5, 49, 59, 49)
$g.DrawLine($pen, 32, 12, 32, 18)
$g.DrawLine($pen, 26, 12, 38, 12)
$ico = [Drawing.Icon]::FromHandle($img.GetHicon())
$stream = [IO.File]::Create("$PSScriptRoot\.build\Haven.ico")
$ico.Save($stream)
$stream.Dispose()
$g.Dispose()
$img.Dispose()

# Stage native WebView2 dependencies, notices, and offline UI assets.
$lib = '.build\webview\lib\net462\Microsoft.Web.WebView2'
Copy-Item "$lib.Core.dll", "$lib.WinForms.dll", .build/webview/runtimes/win-x64/native/WebView2Loader.dll, .build/webview/LICENSE.txt, .build/webview/NOTICE.txt .build/app
Copy-Item src/*.js, src/*.css, src/*.html .build/app/ui

# Compile the x64 WinForms desktop host.
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32icon:.build\Haven.ico /out:.build\app\Haven.exe "/r:$lib.Core.dll" "/r:$lib.WinForms.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll src\Haven.cs
if ($LASTEXITCODE) { throw 'Compilation failed' }

# Build the per-user MSI installer using WiX candle + light.
& .build\wix\tools\candle.exe -nologo -out .build\setup.wixobj src\setup.wxs
if ($LASTEXITCODE) { throw 'Installer compilation failed' }
& .build\wix\tools\light.exe -nologo -sval -spdb -ext WixUIExtension -out dist\HavenPMS-0.3.0-Setup.msi .build\setup.wixobj
if ($LASTEXITCODE) { throw 'Installer linking failed' }

# Build the clean portable ZIP from the 13 staged app files (excluding any QA/smoke artifacts).
$portableZip = 'dist\HavenPMS-0.3.0-Portable.zip'
$stageItems = Get-ChildItem '.build\app' | Where-Object { $_.Name -notin @('QA', 'smoke.log') }
if (Test-Path $portableZip) { Remove-Item $portableZip -Force }
Compress-Archive -Path $stageItems.FullName -DestinationPath $portableZip -Force

# Compile standalone one-click Setup.exe embedding the portable ZIP as HavenPayload.zip.
& $csc /nologo /target:winexe /platform:x64 /optimize+ /win32icon:.build\Haven.ico /out:dist\HavenPMS-0.3.0-Setup.exe `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll /r:Microsoft.CSharp.dll `
    /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    "/resource:$portableZip,HavenPayload.zip" src\Installer.cs
if ($LASTEXITCODE) { throw 'Standalone Setup.exe compilation failed' }

# Write SHA256SUMS.txt covering all release binaries and the coverage map.
$artifacts = @(
    'dist\HavenPMS-0.3.0-Setup.exe',
    'dist\HavenPMS-0.3.0-Setup.msi',
    'dist\HavenPMS-0.3.0-Portable.zip',
    'dist\OPERA-Cloud-26.5-Map-0.3.0.html'
) | Where-Object { Test-Path $_ }

$sums = foreach ($path in $artifacts) {
    $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    "$hash  $(Split-Path $path -Leaf)"
}
Set-Content -LiteralPath 'dist\SHA256SUMS.txt' -Value $sums -Encoding ascii
$sums
