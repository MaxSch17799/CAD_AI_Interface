param([switch]$Once)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$inspector = $null
$attachedPid = 0
$interopLoaded = $false
function Read-Session {
  $result = @{id='solidworks:unavailable';program='solidworks';label='SOLIDWORKS';installed=$false;running=$false;connected=$false;ready=$false;capabilities=@();documents=@();detail='Start SOLIDWORKS, then check connections.'}
  try {
    $registration = Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\SldWorks.Application\CLSID' -ErrorAction SilentlyContinue
    $result.installed = $null -ne $registration
    $processes = @(Get-Process -Name SLDWORKS -ErrorAction SilentlyContinue)
    $result.running = $processes.Count -gt 0
    if ($processes.Count -gt 1) { throw 'Multiple SOLIDWORKS processes detected; active-object binding is ambiguous.' }
    if ($processes.Count -eq 0) {
      $script:inspector = $null
      return $result
    }
    if (-not $script:interopLoaded) {
      $serverKey = Get-ItemProperty ('Registry::HKEY_CLASSES_ROOT\CLSID\' + $registration.'(default)' + '\LocalServer32')
      $executable = [string]$serverKey.'(default)'
      if ($executable -match '^"([^"]+)"') { $executable = $Matches[1] }
      else { $executable = $executable -replace '(?i)\.exe.*$', '.exe' }
      $interop = Join-Path (Split-Path $executable) 'api\redist\SolidWorks.Interop.sldworks.dll'
      if (-not (Test-Path -LiteralPath $interop -PathType Leaf)) { throw 'The installed SOLIDWORKS interop assembly was not found.' }
      [void][Reflection.Assembly]::LoadFrom($interop)
      Add-Type -Path (Join-Path $PSScriptRoot 'Inspector.cs') -ReferencedAssemblies $interop
      $script:interopLoaded = $true
    }
    if ($null -eq $script:inspector -or $script:attachedPid -ne $processes[0].Id -or -not $script:inspector.IsAlive()) {
      $script:inspector = New-Object CADCopilot.SolidworksInspector($processes[0].Id)
      $script:attachedPid = $processes[0].Id
    }
    return $script:inspector.Snapshot()
  } catch {
    $failure = $_.Exception
    while ($failure.InnerException) { $failure = $failure.InnerException }
    $result.detail = 'Typed SOLIDWORKS API probe failed: ' + $failure.Message
    return $result
  }
}
if ($Once) {
  ConvertTo-Json -InputObject (Read-Session) -Depth 14 -Compress
  exit
}
while ($null -ne ($line = [Console]::ReadLine())) {
  $id = $null
  try {
    if ($line.Length -gt 1048576) { throw 'Request exceeds 1 MB.' }
    $request = ConvertFrom-Json -InputObject $line
    $id = $request.id
    if ($request.method -eq 'probe') { $value = Read-Session }
    elseif ($request.method -eq 'execute') {
      if ($null -eq $inspector) { throw 'Check connections before inspecting a document.' }
      $tool = $request.request
      if ($null -eq $tool.arguments -or @($tool.arguments.PSObject.Properties).Count -ne 0) { throw 'Inspection arguments must be empty.' }
      $value = $inspector.Execute([string]$tool.operation, [string]$tool.binding.sessionId, [string]$tool.binding.documentId)
    } else { throw 'Unknown worker method.' }
    $response = @{id=$id;result=$value}
  } catch {
    $failure = $_.Exception
    while ($failure.InnerException) { $failure = $failure.InnerException }
    $response = @{id=$id;error=$failure.Message}
  }
  [Console]::WriteLine((ConvertTo-Json -InputObject $response -Depth 14 -Compress))
}
