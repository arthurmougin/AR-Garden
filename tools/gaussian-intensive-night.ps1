# Unattended sequential GPU training, hard cutoff at 09:00 local time.
param([datetime]$Deadline=(Get-Date -Hour 9 -Minute 0 -Second 0),[switch]$SkipFull,[string]$ResumeSession)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot;Set-Location $root
if($Deadline -le (Get-Date)){throw 'Deadline has passed; specify an explicit future deadline.'}
$work=Join-Path $root '.gaussian-work';$session=if($ResumeSession){(Resolve-Path $ResumeSession).Path}else{Join-Path $work ('intensive-'+(Get-Date -Format 'yyyyMMdd-HHmmss'))}
New-Item $session -ItemType Directory -Force|Out-Null
$statusFile=Join-Path $work 'intensive-status.json';$manifestFile=Join-Path $session 'variants.json'
$stopFile=Join-Path $work 'intensive-stop'
$results=@();$active=$null
$brush=(Get-ChildItem (Join-Path $work 'brush-0.3.0') -Recurse -Filter brush_app.exe|Select-Object -First 1).FullName
if(!$brush){throw 'Verified Brush executable missing'}
if(Get-Process brush_app -ErrorAction SilentlyContinue){throw 'Another Brush instance is already running; not starting a second GPU job.'}
function Status($phase,$message,$extra=@{}){
 $d=@{phase=$phase;message=$message;time=(Get-Date).ToString('o');deadline=$Deadline.ToString('o');session=$session;runnerPid=$PID;results=$results}
 foreach($k in $extra.Keys){$d[$k]=$extra[$k]}
 $d|ConvertTo-Json -Depth 8|Set-Content -Encoding UTF8 "$statusFile.tmp";Move-Item "$statusFile.tmp" $statusFile -Force
 Write-Host "$(Get-Date -Format o) $phase : $message"
}
function Validate-Ply($file){
 if(!(Test-Path $file)){return $null}
 try{
 $f=[IO.File]::OpenRead($file)
 try{
  $buf=New-Object byte[] 16384;$n=$f.Read($buf,0,$buf.Length);$h=[Text.Encoding]::ASCII.GetString($buf,0,$n)
  $end=[regex]::Match($h,'end_header\r?\n');$vertices=[regex]::Match($h,'element vertex (\d+)')
  if(!$end.Success -or !$vertices.Success){return $null}
  $header=$h.Substring(0,$end.Index+$end.Length);$props=[regex]::Matches($header,'(?m)^property float ').Count
  if($props -le 0 -or $f.Length -ne ($header.Length+[long]$vertices.Groups[1].Value*$props*4)){return $null}
  return @{path=$file;count=[long]$vertices.Groups[1].Value;bytes=$f.Length}
 }finally{$f.Dispose()}
 }catch{return $null}
}
function Latest($dir){
 foreach($p in (Get-ChildItem $dir -Filter 'export_*.ply' -ErrorAction SilentlyContinue|Sort-Object LastWriteTime -Descending)){
  $v=Validate-Ply $p.FullName;if($v){return $v}
 }
 return $null
}
function Kill-Own($p){
 if($p){$p.Refresh();if(!$p.HasExited){& taskkill.exe /PID $p.Id /T /F | Out-Host;try{$p.WaitForExit(5000)|Out-Null}catch{}}}
}
function Check-Stop(){
 if((Get-Date) -ge $Deadline){return '09:00 deadline reached'}
 if(Test-Path $stopFile){return 'Manual stop requested'}
 return $null
}
function Monitor($p,$phase,$name,$stdout,$stderr,$outDir){
 $lastActivity=Get-Date;$prevSize=-1;$lastCheckpoint='';$latest=$null
 try{
 while(!$p.HasExited){
   $stop=Check-Stop;if($stop){return $stop}
   $os=Get-CimInstance Win32_OperatingSystem;$free=$os.FreePhysicalMemory/1MB
   $drive=(Get-PSDrive -Name ((Get-Item $session).PSDrive.Name)).Free/1GB
   if($free -lt 4.5){return "Memory safety stop ($([math]::Round($free,1)) GiB free)"}
   if($drive -lt 18){return "Disk safety stop ($([math]::Round($drive,1)) GiB free)"}
   $size=0;foreach($f in @($stdout,$stderr)){if(Test-Path $f){$size+=(Get-Item $f).Length}}
   if($size -ne $prevSize){$lastActivity=Get-Date;$prevSize=$size}
   if($outDir){$latest=Latest $outDir;if($latest -and $latest.path -ne $lastCheckpoint){$lastCheckpoint=$latest.path;$lastActivity=Get-Date}}
   if((Get-Date)-$lastActivity -gt [TimeSpan]::FromMinutes(30)){return 'No log or complete checkpoint for 30 minutes'}
   Status $phase "Running $name" @{pid=$p.Id;freeRAMGiB=[math]::Round($free,1);freeDiskGiB=[math]::Round($drive,1);checkpoint=$latest}
   $remaining=[int][math]::Max(1,[math]::Min(10,($Deadline-(Get-Date)).TotalSeconds));Start-Sleep -Seconds $remaining;$p.Refresh()
 }
 $p.WaitForExit()
 if($null -ne $p.ExitCode -and $p.ExitCode -ne 0){return "Exit code $($p.ExitCode)"}
 return 'complete'
 }finally{Kill-Own $p}
}
function Capture($name,$full=$false){
 $dataset=Join-Path $session $name;New-Item $dataset -ItemType Directory -Force|Out-Null
 $progressPath=Join-Path $dataset 'capture-progress.json'
 if(Test-Path $progressPath){
   $existing=Get-Content $progressPath -Raw|ConvertFrom-Json
   if($existing.stage -eq 'captured' -and $existing.done -eq $existing.total){
     Status 'capture' "Reusing verified completed $name" @{dataset=$dataset;views=$existing.done}
     return $dataset
   }
 }
 $stdout=Join-Path $session "$name.capture.stdout.log";$stderr=Join-Path $session "$name.capture.stderr.log"
 $env:GAUSSIAN_BROWSER='playwright';$env:GAUSSIAN_PORT='5192'
 $args=@('tools/gaussian-highres-capture.mjs',('"{0}"' -f $dataset));if($full){$args+='--full-scene'}
 Status 'capture' "Starting 768x1536 portrait capture: $name" @{dataset=$dataset}
 $p=Start-Process -FilePath 'node.exe' -ArgumentList $args -WorkingDirectory $root -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru -WindowStyle Hidden
 $reason=Monitor $p 'capture' $name $stdout $stderr $null
 if($reason -ne 'complete'){throw "Capture $name stopped: $reason"}
 $progress=Get-Content (Join-Path $dataset 'capture-progress.json') -Raw|ConvertFrom-Json
 if($progress.stage -ne 'captured' -or $progress.done -ne $progress.total){throw 'Capture incomplete'}
 if(!$full){
  $file=Join-Path $dataset 'validation/view_4.png'
  & python -c "from PIL import Image; import sys; im=Image.open(sys.argv[1]); print('alpha',im.mode,im.getchannel('A').getextrema()); assert im.mode=='RGBA' and im.getchannel('A').getextrema()[0]<255" "$file" | Out-Host
  if($LASTEXITCODE -ne 0){throw 'No transparent pixels in sky-facing no-envelope validation view'}
 }
 return $dataset
}
function Train($dataset,$name,$steps,$count,$resolution,$grad,$fraction,$growthStop,$isFull=$false){
 if(Check-Stop){return}
 $out=Join-Path $session "$name-output";New-Item $out -ItemType Directory -Force|Out-Null
 $stdout=Join-Path $session "$name.train.stdout.log";$stderr=Join-Path $session "$name.train.stderr.log"
 $args=@(('"{0}"' -f $dataset),'--total-steps',$steps,'--max-splats',$count,'--max-resolution',$resolution,'--growth-grad-threshold',$grad,'--growth-select-fraction',$fraction,'--growth-stop-iter',$growthStop,'--refine-every',200,'--match-alpha-weight','0.25','--eval-split-every',20,'--eval-every',2000,'--eval-save-to-disk','--export-every',500,'--export-path',('"{0}"' -f $out),'--export-name','export_{iter}.ply')
 Status 'train' "Starting $name" @{steps=$steps;maxSplats=$count;resolution=$resolution;gradient=$grad;fraction=$fraction;dataset=$dataset}
 $p=Start-Process -FilePath $brush -ArgumentList $args -WorkingDirectory $root -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru -WindowStyle Hidden
 $reason=Monitor $p 'train' $name $stdout $stderr $out
 $last=Latest $out
 if($reason -eq 'complete' -and !(Validate-Ply (Join-Path $out "export_$steps.ply"))){$reason='No complete final checkpoint'}
 $result=@{name=$name;maxSplats=$count;steps=$steps;resolution=$resolution;envelopeIncluded=$isFull;reason=$reason;checkpoint=$last;output=$out;time=(Get-Date).ToString('o')}
 $script:results+=,$result;$script:results|ConvertTo-Json -Depth 6|Set-Content -Encoding UTF8 $manifestFile
 Status 'checkpoint' "$name $reason" @{variant=$result}
 # Never overwrite the previous published full-scene checkpoint.
 if($last -and !$isFull){
   $dest=Join-Path $root 'public/gaussian-generated/no-envelope-latest.ply'
   Copy-Item $last.path "$dest.tmp" -Force;Move-Item "$dest.tmp" $dest -Force
 }
 if($reason -match '^Memory safety|^Disk safety'){throw $reason}
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GardenAwake {
 [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
}
'@
[GardenAwake]::SetThreadExecutionState([uint32]2147483649)|Out-Null
try{
 if(Test-Path $stopFile){Remove-Item $stopFile}
 Status 'starting' 'GPU night session; no parallel GPU training; stop at local 09:00'
 $dataset=Capture 'garden-no-envelope'
 Train $dataset 'no-envelope-350k' 10000 350000 1024 '0.000008' '0.20' 8000
 Train $dataset 'no-envelope-800k' 20000 800000 1536 '0.000003' '0.25' 16500
 Train $dataset 'no-envelope-1500k' 60000 1500000 1536 '0.0000015' '0.30' 48000
 if(!$SkipFull -and !(Check-Stop)){
   # Only spend time recapturing if at least 75 minutes remain.
   if(($Deadline-(Get-Date)).TotalMinutes -gt 75){$full=Capture 'garden-full-highres' $true}else{$full=Join-Path $work 'dataset'}
   Train $full 'full-450k' 12000 450000 1280 '0.000005' '0.22' 9500 $true
   Train $full 'full-1000k' 35000 1000000 1536 '0.000002' '0.28' 27000 $true
 }
 $why=Check-Stop
 if(!$why){$why='All planned variants completed'}
 Status 'complete' $why
}catch{Status 'blocked' $_.Exception.Message;exit 1}
finally{[GardenAwake]::SetThreadExecutionState([uint32]2147483648)|Out-Null}
