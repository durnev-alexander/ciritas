[CmdletBinding()]
param([string]$Root = $PSScriptRoot)
$ErrorActionPreference = 'Stop'
$exe = (Get-Command docker.exe -CommandType Application -ErrorAction Stop).Source
$project = 'ciritas-v15'
$context = 'desktop-linux'
$envFile = Join-Path $Root '.env.lab'
$manifest = Join-Path $Root 'compose.yaml'
function Invoke-LabDocker {
    & $exe --context $context @args
    if ($LASTEXITCODE -ne 0) { throw "Docker stopped with code $LASTEXITCODE" }
}
function Invoke-LabCompose {
    Invoke-LabDocker compose --project-name $project --env-file $envFile --file $manifest @args
}
function New-LabPassword {
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-','')
}
if ($env:DOCKER_HOST -or $env:LAB_DB -or $env:LAB_ADMIN) { throw 'Use a shell without DOCKER_HOST, LAB_DB or LAB_ADMIN overrides.' }
$endpoint = & $exe context inspect $context --format '{{.Endpoints.docker.Host}}'
if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:') { throw 'Local Docker Desktop desktop-linux context required.' }
if ((Invoke-LabDocker info --format '{{.OSType}}') -ne 'linux') { throw 'Docker Desktop Linux containers required.' }
$label = "label=com.docker.compose.project=$project"
if ((Invoke-LabDocker ps -aq --filter $label) -or (Invoke-LabDocker volume ls -q --filter $label) -or (Invoke-LabDocker network ls -q --filter $label)) {
    throw 'Existing ciritas-v15 project detected. Nothing changed. See README.md.'
}
if ((Invoke-LabDocker volume ls -q --filter 'name=^ciritas-v15_data$') -or (Invoke-LabDocker network ls -q --filter 'name=^ciritas-v15_private$')) { throw 'Lab name already reserved.' }
if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 18155) { throw 'Port 18155 is busy.' }
if (!(Test-Path -LiteralPath $envFile)) {
    $lines = @("LAB_DB=$(New-LabPassword)", "LAB_ADMIN=$(New-LabPassword)")
    [IO.File]::WriteAllLines($envFile, [string[]]$lines, [Text.Encoding]::ASCII)
}
Invoke-LabCompose config --quiet
Invoke-LabCompose up --detach --build --wait --wait-timeout 240
Invoke-LabCompose exec -T web php /opt/lab/check.php
$response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18155/products.php' -MaximumRedirection 0 -TimeoutSec 12
if ($response.Content -notmatch 'CIRITAS-LAB') { throw 'Local HTTP check failed.' }
Invoke-LabCompose ps
Write-Host 'CIRITAS LAB OK - http://127.0.0.1:18155/'
Write-Host "Admin: /admin-modern/login.php   User: lab   Password: LAB_ADMIN in $envFile (keep private)"
