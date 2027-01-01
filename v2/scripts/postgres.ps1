# PowerShell 7. Only the local, disposable 2.0 preview cluster.
param([ValidateSet('init','start','stop','status')] [string]$Action='status', [string]$Bin)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if(!$Bin){$Bin=Join-Path $root '.local\pg-bin\node_modules\@embedded-postgres\windows-x64\native\bin'}
$Bin=(Resolve-Path -LiteralPath $Bin).Path
$data=Join-Path $root '.local\pg-data'
$pass=Join-Path $root '.local\pg-password'
$log=Join-Path $root '.local\postgres.log'
$ctl=Join-Path $Bin 'pg_ctl.exe'
if($Action -eq 'init'){
  if((Test-Path $data) -or (Test-Path $pass)){throw 'Refusing to overwrite a cluster or credential'}
  $null=New-Item -ItemType Directory -Force -Path (Join-Path $root '.local')
  $password=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(36))
  [IO.File]::WriteAllText($pass,$password,[Text.Encoding]::ASCII)
  & (Join-Path $Bin 'initdb.exe') -D $data -U preview_owner --auth=scram-sha-256 --encoding=UTF8 --locale=C --data-checksums "--pwfile=$pass"
  if($LASTEXITCODE){throw 'initdb failed'}
  Add-Content -LiteralPath "$data\postgresql.conf" -Encoding ascii -Value @"
listen_addresses='127.0.0.1'
port=18157
timezone='UTC'
shared_buffers='64MB'
"@
  $Action='start'
}
if(!(Test-Path "$data\PG_VERSION") -or !(Test-Path $pass)){throw 'Unknown cluster'}
if($Action -eq 'start'){
  & $ctl -D $data status *> $null
  if(!$LASTEXITCODE){Write-Output 'Preview cluster already running';exit 0}
  $spawn=Start-Process -FilePath $ctl -WindowStyle Hidden -ArgumentList @('-D',('"' + $data + '"'),'-l',('"' + $log + '"'),'-w','start') -PassThru
  $spawn.WaitForExit()
  if($spawn.ExitCode){throw 'pg_ctl failed'}
  Write-Output 'CIRITAS PREVIEW PG READY'
} else {
  & $ctl -D $data $Action
  exit $LASTEXITCODE
}
