# Autonomous continuation of the current quality run. Does not promote candidates.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot;Set-Location $root
$work=Join-Path $root '.gaussian-work';$source=Join-Path $work 'quality-v2-status.json';$status=Join-Path $work 'quality-v2-publish-status.json'
$initial=Get-Content $source -Raw|ConvertFrom-Json
$session=$initial.session;$deadline=[datetime]::Parse($initial.deadline).AddMinutes(30)
function Status($phase,$message){@{phase=$phase;message=$message;session=$session;time=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content "$status.tmp" -Encoding UTF8;Move-Item "$status.tmp" $status -Force;Write-Host "$phase : $message"}
try{
 Status 'waiting' 'Waiting for the revised training candidates'
 while($true){
  if((Get-Date) -gt $deadline){throw 'Review deadline passed'}
  $q=Get-Content $source -Raw|ConvertFrom-Json
  if($q.session -ne $session){throw 'Training session changed; not publishing another run'}
  if($q.phase -eq 'blocked'){throw "Training blocked: $($q.message)"}
  if($q.phase -eq 'ready-for-review'){break}
  Start-Sleep 30
 }
 $candidates=$q.candidates
 Status 'review' 'Rendering all candidates at 1080 x 1728 native portrait size'
 node tools/gaussian-review-candidates.mjs "$candidates" *> (Join-Path $session 'review.log')
 if($LASTEXITCODE -ne 0){throw 'Candidate rendering failed; no publication'}
 if(!(Test-Path (Join-Path $candidates 'review.json'))){throw 'Missing render diagnostics'}
 Status 'publish' 'Publishing render-verified manual candidate options'
 python tools/gaussian-publish-quality-candidates.py "$candidates" *> (Join-Path $session 'publish.log')
 if($LASTEXITCODE -ne 0){throw 'Publication stopped; candidates preserved locally'}
 Status 'published' 'All render-verified candidates available for manual visual review; old 180k remains default low tier'
}catch{Status 'blocked' $_.Exception.Message;exit 1}
