param([Parameter(Mandatory=$true)][string]$FreeCADPath)
$ErrorActionPreference='Stop'
$repository=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$configDirectory=Join-Path $repository '.cad-copilot'
$exportDirectory=Join-Path $repository 'artifacts\freecad-exports'
New-Item -ItemType Directory -Force -Path $configDirectory,$exportDirectory | Out-Null
$bytes=New-Object byte[] 32
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$token=[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
@{token=$token;workspace=$exportDirectory} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $configDirectory 'live-test.json') -Encoding UTF8
$env:CAD_COPILOT_REPO=$repository
$macro=Join-Path $PSScriptRoot 'live-freecad.FCMacro'
$process=Start-Process -FilePath $FreeCADPath -ArgumentList @('"'+$macro+'"') -WindowStyle Hidden -PassThru
@{processId=$process.Id;config=(Join-Path $configDirectory 'live-test.json');exports=$exportDirectory} | ConvertTo-Json -Compress
