# Bounded unattended launch. Prerequisite downloads run separately; never duplicate them.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot;Set-Location $root
$work=Join-Path $root '.gaussian-work';New-Item -ItemType Directory -Force $work|Out-Null
$deadline=(Get-Date).AddMinutes(20)
$log=Join-Path $work 'supervisor.log'
function Note($s){$line="$(Get-Date -Format o) $s";$line|Add-Content $log;Write-Host $line}
try{
 Note 'Waiting for Brush SHA256 verification and Chromium installation.'
 do{
  $state=$null;try{$state=Get-Content (Join-Path $work 'night-status.json') -Raw|ConvertFrom-Json}catch{}
  if($state.phase -eq 'blocked'){throw $state.message}
  $shell=Get-ChildItem "$env:LOCALAPPDATA\ms-playwright" -Recurse -Filter chrome-headless-shell.exe -ErrorAction SilentlyContinue|Select-Object -First 1
  $installed=Get-ChildItem "$env:LOCALAPPDATA\ms-playwright" -Recurse -Filter INSTALLATION_COMPLETE -ErrorAction SilentlyContinue|Where-Object {$_.FullName -match 'chromium_headless_shell'}|Select-Object -First 1
  if($state.phase -eq 'installed' -and $shell -and $installed){break}
  if((Get-Date) -gt $deadline){throw 'Dependency preparation did not finish in 20 minutes'}
  Start-Sleep 15
 }while($true)
 $env:GAUSSIAN_BROWSER='playwright';$env:GAUSSIAN_PORT='5189'
 Note 'Dependencies ready. Launching bounded pilot and full pass.'
 & "$PSScriptRoot\gaussian-night.ps1"
 if($LASTEXITCODE -ne 0){throw "Night runner exited $LASTEXITCODE"}
 Note 'Night runner complete.'
}catch{Note "BLOCKED: $($_.Exception.Message)";exit 1}
