# Focused new training, independent of the previous night run and its checkpoints.
param([int]$Steps=10000,[int]$Minutes=100,[string]$ResumeSession)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot;Set-Location $root
$work=Join-Path $root '.gaussian-work';$session=if($ResumeSession){(Resolve-Path $ResumeSession).Path}else{Join-Path $work ('quality-v2-'+(Get-Date -Format 'yyyyMMdd-HHmmss'))}
New-Item $session -ItemType Directory -Force|Out-Null
$statusFile=Join-Path $work 'quality-v2-status.json';$deadline=(Get-Date).AddMinutes($Minutes)
$brush=(Get-ChildItem (Join-Path $work 'brush-0.3.0') -Recurse -Filter brush_app.exe|Select-Object -First 1).FullName
if(!$brush){throw 'Brush executable missing'}
if(Get-Process brush_app -ErrorAction SilentlyContinue){throw 'Brush already training; refusing concurrent GPU jobs'}
function Status($phase,$message,$extra=@{}){
 $d=@{phase=$phase;message=$message;time=(Get-Date).ToString('o');session=$session;deadline=$deadline.ToString('o');runnerPid=$PID}
 foreach($k in $extra.Keys){$d[$k]=$extra[$k]}
 $d|ConvertTo-Json -Depth 6|Set-Content -Encoding UTF8 "$statusFile.tmp";Move-Item "$statusFile.tmp" $statusFile -Force
 Write-Host "$(Get-Date -Format o) $phase : $message"
}
function RunPhase([string]$phase,[string]$exe,[string[]]$argv){
 $stdout=Join-Path $session "$phase.stdout.log";$stderr=Join-Path $session "$phase.stderr.log"
 Status $phase "Starting $phase" @{stdout=$stdout;stderr=$stderr}
 $proc=Start-Process $exe -ArgumentList $argv -WorkingDirectory $root -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
 try{
  while(!$proc.HasExited){
   $free=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB
   $disk=(Get-PSDrive -Name ((Get-Item $session).PSDrive.Name)).Free/1GB
   $latest=Get-ChildItem (Join-Path $session 'trained') -Filter 'export_*.ply' -ErrorAction SilentlyContinue|Sort-Object LastWriteTime -Descending|Select-Object -First 1
   Status $phase "Running $phase" @{pid=$proc.Id;freeRAMGiB=[math]::Round($free,1);freeDiskGiB=[math]::Round($disk,1);checkpoint=$latest.Name;stdout=$stdout;stderr=$stderr}
   if((Get-Date) -gt $deadline -or $free -lt 4.5 -or $disk -lt 18){throw "Safety stop: deadline or low resources ($free GiB RAM / $disk GiB disk)"}
   if(Test-Path (Join-Path $work 'quality-v2-stop')){throw 'Manual stop requested'}
   Start-Sleep 8;$proc.Refresh()
  }
  $proc.WaitForExit();if($null -ne $proc.ExitCode -and $proc.ExitCode -ne 0){Get-Content $stderr -Tail 30;throw "$phase exited $($proc.ExitCode)"}
 }finally{if(!$proc.HasExited){& taskkill.exe /PID $proc.Id /T /F | Out-Host}}
}
function Q($s){return ('"{0}"' -f $s)}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class QualityAwake {
 [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
}
'@
[QualityAwake]::SetThreadExecutionState([uint32]2147483649)|Out-Null
try{
 $raw=Join-Path $session 'rgba-1536';$data=Join-Path $session 'rgba-1024';$out=Join-Path $session 'trained';$packs=Join-Path $session 'candidates'
 New-Item $out -ItemType Directory -Force|Out-Null
 $env:GAUSSIAN_BROWSER='playwright';$env:GAUSSIAN_PORT='5194'
 if(!(Test-Path (Join-Path $raw 'capture-progress.json')) -or !(Test-Path (Join-Path $raw 'transforms.json'))){RunPhase 'capture' 'node.exe' @('tools/gaussian-highres-capture.mjs',(Q $raw),'--flowers-v2')}
 $progress=Get-Content (Join-Path $raw 'capture-progress.json') -Raw|ConvertFrom-Json
 if($progress.stage -ne 'captured' -or $progress.done -ne $progress.total -or $progress.done -le 398){throw 'Incomplete revised capture'}
 if(!(Test-Path (Join-Path $data 'transforms.json')) -or !(Test-Path (Join-Path $data 'transforms_val.json'))){RunPhase 'alpha-resample' 'python.exe' @('tools/gaussian-quality-dataset.py',(Q $raw),(Q $data),'--resolution','1024')}
 # Strong alpha consistency prevents opaque black splats from approximating partial coverage.
 # Inputs already match the training resolution, so Brush cannot interpolate transparent RGB.
 RunPhase 'train' $brush @((Q $data),'--total-steps',$Steps,'--max-splats',350000,'--max-resolution',1024,'--growth-grad-threshold','0.000008','--growth-select-fraction','0.20','--growth-stop-iter',[int]($Steps*.8),'--refine-every',200,'--match-alpha-weight','2.0','--ssim-weight','0.15','--eval-split-every',20,'--eval-every',2000,'--eval-save-to-disk','--export-every',500,'--export-path',(Q $out),'--export-name','export_{iter}.ply')
 $final=Join-Path $out "export_$Steps.ply";if(!(Test-Path $final)){throw 'Final trained checkpoint missing'}
 RunPhase 'prune' 'python.exe' @('tools/gaussian-quality-pack.py',(Q $final),(Q $packs),'--steps',$Steps)
 RunPhase 'compress' 'node.exe' @('tools/gaussian-quality-compress.mjs',(Q $packs))
 if(!(Test-Path (Join-Path $packs 'quality-variants.json'))){throw 'Candidate catalogue missing'}
 Status 'ready-for-review' 'New trained models compressed; review before replacing the validated 180k' @{candidates=$packs;checkpoint=$final;alphaWeight=2.0;views=$progress.done}
}catch{Status 'blocked' $_.Exception.Message;exit 1}
finally{[QualityAwake]::SetThreadExecutionState([uint32]2147483648)|Out-Null}
