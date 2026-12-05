$ErrorActionPreference = 'Stop'
$result = [ordered]@{id='solidworks:unavailable';program='solidworks';label='SOLIDWORKS';installed=$false;running=$false;connected=$false;ready=$false;capabilities=@();documents=@();detail='No running SOLIDWORKS automation session.'}
try {
  $clsid = Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\SldWorks.Application\CLSID' -ErrorAction SilentlyContinue
  $result.installed = $null -ne $clsid
  $processes = @(Get-Process -Name SLDWORKS -ErrorAction SilentlyContinue)
  $result.running = $processes.Count -gt 0
  if ($processes.Count -gt 1) { $result.detail='Multiple SOLIDWORKS processes detected. COM active-object binding is ambiguous; inspection disabled.' }
  elseif ($processes.Count -eq 1) {
    $stage = 'attach to running COM object'
    $app = [Runtime.InteropServices.Marshal]::GetActiveObject('SldWorks.Application')
    $result.id = 'solidworks:' + $processes[0].Id
    $result.connected = $true
    $stage = 'read RevisionNumber through COM dispatch'
    $result.version = [string]$app.RevisionNumber()
    $stage = 'enumerate native documents'
    $documents = @()
    $doc = $app.GetFirstDocument()
    $count = 0
    while ($null -ne $doc -and $count -lt 500) {
      $path = [string]$doc.GetPathName()
      $title = [string]$doc.GetTitle()
      $documents += @{id= $(if($path){$path}else{$title});name=$title;path=$path;modified=[bool]$doc.GetSaveFlag()}
      $next = $doc.GetNext()
      [void][Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
      $doc = $next
      $count++
    }
    $result.documents = @($documents)
    $result.capabilities = @('list_documents')
    $result.ready = $true
    $result.detail = 'COM attachment and document enumeration succeeded. Modelling and Maker edition compatibility remain unverified.'
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
  }
} catch { $result.detail = 'COM probe failed during ' + $stage + ': ' + $_.Exception.Message }
$result | ConvertTo-Json -Depth 8 -Compress
