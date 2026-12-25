# Deploy the current AR Garden entry without touching Grass Lab or main.
# The build is staged on a temporary worktree, and only runtime files are published.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$base = '/AR-Garden/experience/'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('ar-garden-pages-' + [Guid]::NewGuid().ToString('N'))
$build = Join-Path $tmp 'build'
$work = Join-Path $tmp 'pages'
New-Item -ItemType Directory -Path $tmp | Out-Null
$worktreeAdded = $false
try {
    git fetch origin gh-pages
    if ($LASTEXITCODE) { throw 'git fetch failed' }
    $previous = (git rev-parse origin/gh-pages).Trim()
    Write-Output "Previous Pages commit: $previous"
    npm.cmd exec -- tsc --noEmit
    if ($LASTEXITCODE) { throw 'TypeScript check failed' }
    npm.cmd exec -- vite build --base $base --outDir $build --emptyOutDir
    if ($LASTEXITCODE) { throw 'Vite build failed' }
    $html = Get-Content (Join-Path $build 'index.html') -Raw
    if (!$html.Contains($base + 'assets/')) { throw 'Incorrect GitHub Pages base path in built HTML' }
    git worktree add --detach $work origin/gh-pages
    if ($LASTEXITCODE) { throw 'git worktree failed' }
    $worktreeAdded = $true
    $dest = Join-Path $work 'experience'
    # This dedicated subpath is managed by this script. No other Pages paths are changed.
    if (Test-Path $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
    New-Item -ItemType Directory -Path (Join-Path $dest 'assets') -Force | Out-Null
    Copy-Item (Join-Path $build 'index.html') $dest
    Copy-Item (Join-Path $build 'assets/experience.json') (Join-Path $dest 'assets/experience.json')
    Get-ChildItem (Join-Path $build 'assets') -File | Where-Object { $_.Extension -in '.js','.css' } | Copy-Item -Destination (Join-Path $dest 'assets')
    $models = @(
        'assets/models/garden/garden-no-sky-gpu-instanced.glb',
        'assets/models/garden/garden-sky-only.glb',
        'assets/models/door/door-open-animated.glb'
    )
    foreach ($model in $models) {
        $target = Join-Path $dest $model
        New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
        Copy-Item (Join-Path $build $model) $target
    }
    $files = Get-ChildItem $dest -File -Recurse
    if ($files.Count -lt 7 -or ($files | Measure-Object Length -Sum).Sum -gt 30000000) { throw 'Unexpected deployment contents' }
    Write-Output 'Publishing only:'
    $files | ForEach-Object { Write-Output ("  " + $_.FullName.Substring($dest.Length+1) + " (" + $_.Length + " bytes)") }
    git -C $work add -- experience
    if ($LASTEXITCODE) { throw 'git add failed' }
    $changes = @(git -C $work diff --cached --name-only)
    if (@($changes | Where-Object { $_ -notlike 'experience/*' }).Count) { throw 'Unexpected staged changes outside experience/' }
    if ($changes.Count -eq 0) { Write-Output 'Already deployed; no changes.'; return }
    git -C $work diff --cached --stat
    git -C $work commit -m 'Publish AR Garden interactive prologue and door placement'
    if ($LASTEXITCODE) { throw 'git commit failed' }
    $commit = (git -C $work rev-parse HEAD).Trim()
    git -C $work push origin HEAD:gh-pages
    if ($LASTEXITCODE) { throw 'git push failed (no force push was attempted)' }
    Write-Output "PAGES_COMMIT=$commit"
    Write-Output 'URL=https://arthurmougin.github.io/AR-Garden/experience/'
} finally {
    if ($worktreeAdded) { git worktree remove --force $work }
    if (Test-Path $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
}
