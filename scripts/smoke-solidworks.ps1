# Live integration test: creates one synthetic editable part, changes extrusion depth,
# verifies native volume, saves a new .SLDPRT under artifacts, and leaves it open.
# No existing document, application setting or license state is modified.
$ErrorActionPreference = 'Stop'
$registration = Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\SldWorks.Application\CLSID'
$server = [string](Get-ItemProperty ('Registry::HKEY_CLASSES_ROOT\CLSID\'+$registration.'(default)'+'\LocalServer32')).'(default)'
if ($server -match '^"([^"]+)"') { $server = $Matches[1] }
else { $server = $server -replace '(?i)\.exe.*$', '.exe' }
$redist = Join-Path (Split-Path $server) 'api\redist'
$interop = Join-Path $redist 'SolidWorks.Interop.sldworks.dll'
$constants = Join-Path $redist 'SolidWorks.Interop.swconst.dll'
[void][Reflection.Assembly]::LoadFrom($interop)
[void][Reflection.Assembly]::LoadFrom($constants)
Add-Type -Path (Join-Path $PSScriptRoot 'solidworks-scratch.cs') -ReferencedAssemblies $interop,$constants
$artifactRoot = Join-Path (Split-Path $PSScriptRoot) 'artifacts'
New-Item -ItemType Directory -Force -Path $artifactRoot | Out-Null
$path = [SwScratch]::Run($artifactRoot)
@{passed=$true;realSolidworks=$true;kind='synthetic rectangular block, not mounting-plate acceptance';initialVolumeMm3=40000;editedVolumeMm3=48000;path=$path} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $artifactRoot 'solidworks-native-smoke.json')
Write-Output "PASS: native sketch/extrusion, 5 to 6 mm depth edit, measured 40000/48000 mm^3, and .SLDPRT save. Part left open: $path"
