param([switch]$InstallOnly,[switch]$SkipPilotCapture)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot; Set-Location $root
$work=Join-Path $root '.gaussian-work'; New-Item -ItemType Directory -Force $work | Out-Null
$deadline=(Get-Date).AddHours(6)
$statusFile=Join-Path $work 'night-status.json'
function Status($phase,$message,$extra=@{}){
 $data=@{phase=$phase;message=$message;time=(Get-Date).ToString('o');deadline=$deadline.ToString('o')};foreach($k in $extra.Keys){$data[$k]=$extra[$k]}
 $data|ConvertTo-Json -Depth 4|Set-Content -Encoding utf8 "$statusFile.tmp";Move-Item -Force "$statusFile.tmp" $statusFile
 Write-Host ("[{0}] {1}: {2}" -f (Get-Date),$phase,$message)
}
function Install-Brush {
 $dest=Join-Path $work 'brush-0.3.0'
 $brush=Get-ChildItem $dest -Recurse -Filter brush_app.exe -ErrorAction SilentlyContinue|Select-Object -First 1
 if($brush){return $brush.FullName}
 $url='https://github.com/ArthurBrussee/brush/releases/download/v0.3.0/brush-app-x86_64-pc-windows-msvc.zip'
 $archive=Join-Path $work 'brush-0.3.0.zip';$checksum="$archive.sha256"
 Status 'install' 'Downloading official pinned Brush 0.3.0 and SHA256'
 if(!(Test-Path $archive)){& curl.exe -fL --connect-timeout 20 --max-time 300 --retry 1 $url -o $archive;if($LASTEXITCODE -ne 0){throw 'Brush archive download failed'}}
 if(!(Test-Path $checksum)){& curl.exe -fL --connect-timeout 20 --max-time 60 "$url.sha256" -o $checksum;if($LASTEXITCODE -ne 0){throw 'Brush checksum download failed'}}
 $expected=[regex]::Match((Get-Content $checksum -Raw),'[a-fA-F0-9]{64}').Value
 $sha=[System.Security.Cryptography.SHA256]::Create();$stream=[System.IO.File]::OpenRead($archive);try{$actual=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','')}finally{$stream.Dispose();$sha.Dispose()}
 if(!$expected -or $actual -ne $expected){throw 'Brush package checksum mismatch'}
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 [System.IO.Compression.ZipFile]::ExtractToDirectory($archive,$dest)
 $brush=Get-ChildItem $dest -Recurse -Filter brush_app.exe|Select-Object -First 1
 if(!$brush){throw 'Brush executable missing'}
 Status 'installed' 'Brush checksum verified and executable extracted' @{brush=$brush.FullName}
 return $brush.FullName
}
function Capture-Scene($name,[switch]$Pilot){
 $dataset=Join-Path $work $name
 $progress=Join-Path $dataset 'capture-progress.json'
 if(Test-Path $progress){$old=Get-Content $progress -Raw|ConvertFrom-Json;if($old.stage -eq 'captured'){Status 'capture' "Reusing completed $name dataset" @{frames=$old.done};return $dataset}}
 Status 'capture' "Capturing $name dataset"
 $args=@('tools/gaussian-capture.mjs',$dataset);if($Pilot){$args+='--pilot'}
 & node @args 2>&1 | Tee-Object -FilePath (Join-Path $work "$name-capture.log") | Out-Host
 if($LASTEXITCODE -ne 0){throw "Capture $name failed"}
 if(!(Test-Path $progress)){throw 'Capture produced no progress JSON'}
 $p=Get-Content $progress -Raw|ConvertFrom-Json;if($p.stage -ne 'captured' -or $p.done -ne $p.total){throw 'Dataset incomplete'}
 return $dataset
}
function Validate-Ply($file){
 if(!(Test-Path $file)){return $false}
 $f=[System.IO.File]::OpenRead($file)
 try {
  $buf=New-Object byte[] 16384;$n=$f.Read($buf,0,$buf.Length);$h=[Text.Encoding]::ASCII.GetString($buf,0,$n)
  $end=[regex]::Match($h,'end_header\r?\n');$vertices=[regex]::Match($h,'element vertex (\d+)')
  if(!$end.Success -or !$vertices.Success){return $false}
  $header=$h.Substring(0,$end.Index+$end.Length);$props=[regex]::Matches($header,'(?m)^property float ').Count
  return ($props -gt 0 -and $f.Length -eq ($header.Length+[long]$vertices.Groups[1].Value*$props*4))
 }finally{$f.Dispose()}
}
function Train($brush,$dataset,$name,$steps,$count,$resolution){
 $out=Join-Path $work "$name-output";New-Item -ItemType Directory -Force $out|Out-Null
 $stdout=Join-Path $work "$name-train.log";$stderr=Join-Path $work "$name-train.err.log"
 $target=Join-Path $root 'public\gaussian-generated';New-Item -ItemType Directory -Force $target|Out-Null
 $final=Join-Path $out "export_$steps.ply"
 if(Validate-Ply $final){Copy-Item $final "$target\latest.ply.tmp" -Force;Move-Item -Force "$target\latest.ply.tmp" "$target\latest.ply";Status 'checkpoint' "Reusing validated completed $name" @{checkpoint=$final;bytes=(Get-Item $final).Length};return}
 $args=@(('"{0}"' -f $dataset),'--total-steps',$steps,'--max-splats',$count,'--max-resolution',$resolution,'--export-every',250,'--export-path',('"{0}"' -f $out),'--export-name','export_{iter}.ply')
 Status 'train' "Starting $name" @{steps=$steps;maxSplats=$count;resolution=$resolution}
 $p=Start-Process -FilePath $brush -ArgumentList $args -WorkingDirectory $root -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru -WindowStyle Hidden
 try{$p.PriorityClass='BelowNormal'}catch{}
 $target=Join-Path $root 'public\gaussian-generated';New-Item -ItemType Directory -Force $target|Out-Null
 $lastPublished='';$lastActivity=Get-Date;$previousLength=-1
 try{
  while(!$p.HasExited){
   Start-Sleep -Seconds 20;$p.Refresh()
   $free=(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB
   $latest=Get-ChildItem $out -Filter '*.ply'|Where-Object {$_.Length -gt 1024 -and $_.LastWriteTime -lt (Get-Date).AddSeconds(-15)}|Sort-Object LastWriteTime -Descending|Select-Object -First 1
   $len=(Get-Item $stdout).Length+(Get-Item $stderr).Length
   if($len -ne $previousLength){$previousLength=$len;$lastActivity=Get-Date}
   if($latest -and $latest.FullName -ne $lastPublished){Copy-Item $latest.FullName "$target\latest.ply.tmp" -Force;Move-Item -Force "$target\latest.ply.tmp" "$target\latest.ply";$lastPublished=$latest.FullName;$lastActivity=Get-Date}
   $tail=Get-Content $stdout -Tail 4 -ErrorAction SilentlyContinue
   Status 'train' "Running $name" @{pid=$p.Id;freeRAMGiB=[math]::Round($free,1);checkpoint=$lastPublished;logTail=($tail -join ' ')}
   if($free -lt 4){throw 'Memory safety stop: less than 4 GiB available'}
   if((Get-Date) -gt $deadline){throw 'Night time budget exceeded'}
   if((Get-Date)-$lastActivity -gt [TimeSpan]::FromMinutes(30)){throw 'Training stalled for 30 minutes'}
  }
  $p.WaitForExit();if($null -ne $p.ExitCode -and $p.ExitCode -ne 0){throw "Brush exited $($p.ExitCode); see $stderr"}
  if(!(Validate-Ply $final)){throw 'Brush finished without a complete final binary PLY checkpoint'}
  $latest=Get-Item $final
  Copy-Item $latest.FullName "$target\latest.ply.tmp" -Force;Move-Item -Force "$target\latest.ply.tmp" "$target\latest.ply"
  Status 'checkpoint' "$name completed" @{checkpoint=$latest.FullName;bytes=$latest.Length}
 }finally{if(!$p.HasExited){Stop-Process -Id $p.Id -ErrorAction SilentlyContinue}}
}
try{
 $brush=Install-Brush
 if($InstallOnly){exit 0}
 if($SkipPilotCapture){$pilot=Join-Path $work 'pilot';$progress=Get-Content (Join-Path $pilot 'capture-progress.json') -Raw|ConvertFrom-Json;if($progress.stage -ne 'captured'){throw 'Pilot capture not complete'}}else{$pilot=Capture-Scene 'pilot' -Pilot}
 Train $brush $pilot 'pilot' 750 150000 640
 if((Get-Date) -gt $deadline){throw 'Time budget used by pilot'}
 $dataset=Capture-Scene 'dataset'
 Train $brush $dataset 'full' 4000 300000 960
 Status 'complete' 'Night training complete; inspect held-out images and benchmark before deployment'
}catch{Status 'blocked' $_.Exception.Message;exit 1}
