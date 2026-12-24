$ErrorActionPreference = 'Continue'
$PSNativeCommandUseErrorActionPreference = $false
function Say($k, $v) { Write-Host "PROBE $k => $v" }
function Try-It($k, $b) { try { $r = & $b; Say $k "OK $r" } catch { Say $k "FAIL $($_.Exception.Message)" } }
$bin = "$env:RUNNER_TEMP\bin"; New-Item -ItemType Directory $bin | Out-Null
go build -o "$bin\kg.exe" .
$kg = "$bin\kg.exe"
$w = "$env:RUNNER_TEMP\w"
New-Item -ItemType Directory "$w\novel\本編\第一章" -Force | Out-Null
$utf8 = [Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllText("$w\novel\本編\第一章\第1話.txt", "　吾輩は｜猫《ねこ》である。`r`n「なに！？」`r`n", $utf8)
[IO.File]::WriteAllText("$w\novel\メモ.txt", "メモ`r`n", $utf8)
$u = 'http://127.0.0.1:6280'
Set-Location "$w\novel"
Say start ((& $kg --no-open . 2>&1) -join ' | ')
Say status ((& $kg --status) -join ' ')
$files = Invoke-RestMethod "$u/_/api/files"
Say files ($files | ConvertTo-Json -Compress -Depth 5)
$all = if ($files.files) { $files.files } else { $files }
$memo = ($all | Where-Object path -like '*メモ*').id
$ep = ($all | Where-Object path -like '*第1話*').id
$fp = "$w\novel\メモ.txt"
function Save($id, $text) {
  $url = "$u/_/api/files/$id/content"
  $g = Invoke-WebRequest $url
  $etag = [string]($g.Headers.ETag | Select-Object -First 1)
  $r = Invoke-WebRequest $url -Method Put -Body ([Text.Encoding]::UTF8.GetBytes($text)) -Headers @{ 'If-Match' = $etag } -SkipHeaderValidation -SkipHttpErrorCheck
  "$($r.StatusCode) $($r.Content)"
}
Try-It save { Save $memo "一`n二`n" }
Try-It bytes { [BitConverter]::ToString([IO.File]::ReadAllBytes($fp)) }
foreach ($share in 'ReadWrite', 'Read', 'ReadWrite, Delete') {
  $h = [IO.File]::Open($fp, 'Open', 'Read', $share)
  Try-It "save while another app holds the file, share=$share" { Save $memo "共有 $share`n" }
  $h.Close()
}
function Post($path, $obj) {
  $r = Invoke-WebRequest "$u$path" -Method Post -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Compress))) -SkipHttpErrorCheck
  "$($r.StatusCode) $($r.Content)"
}
foreach ($n in '第2話:出会い', 'なに?', 'CON', 'nul', 'a.', '第3話') { Try-It "create '$n'" { Post '/_/api/files' @{ name = $n; beside = $memo } } }
Say dir ((Get-ChildItem "$w\novel" -Force | ForEach-Object { "$($_.Name)($($_.Length))" }) -join ', ')
Say streams ((Get-ChildItem "$w\novel" -File | Get-Item -Stream * -ErrorAction SilentlyContinue | Where-Object Stream -ne ':$DATA' | ForEach-Object { "$($_.FileName):$($_.Stream)" }) -join ', ')
Try-It 'rename watched leaf folder' { Rename-Item "$w\novel\本編\第一章" '第1章' -ErrorAction Stop }
Try-It 'rename folder with watched child' { Rename-Item "$w\novel\本編" '本編2' -ErrorAction Stop }
Try-It 'delete watched folder' { New-Item -ItemType Directory "$w\novel\tmp" | Out-Null; Start-Sleep 2; Remove-Item "$w\novel\tmp" -Recurse -ErrorAction Stop }
Set-Location $env:RUNNER_TEMP
Try-It 'rename root folder (daemon cwd)' { Rename-Item "$w\novel" 'novel2' -ErrorAction Stop }
if (Test-Path "$w\novel2") { Rename-Item "$w\novel2" 'novel' }
Try-It 'overwrite running kg.exe' { Copy-Item $kg "$kg.new"; Copy-Item "$kg.new" $kg -Force -ErrorAction Stop }
Try-It 'rename running kg.exe' { Rename-Item $kg 'kg-old.exe' -ErrorAction Stop; Copy-Item "$kg.new" $kg }
Set-Location "$w\novel"
Say 'same folder, other case' ((& $kg --no-open ($w.ToUpper() + '\NOVEL') 2>&1) -join ' | ')
Say 'status after case' ((& $kg --status --json) -join ' ')
Say glob ((& $kg --no-open '*.txt' 2>&1) -join ' | ')
Say restart ((& $kg --restart 2>&1) -join ' | '); Start-Sleep 3
Say 'status after restart' ((& $kg --status) -join ' ')
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$e = Start-Process $edge -PassThru -ArgumentList '--headless=new', '--disable-gpu', '--no-first-run', '--window-size=1400,900', '--virtual-time-budget=15000', "--user-data-dir=$env:RUNNER_TEMP\edge", "--screenshot=$env:GITHUB_WORKSPACE\shot.png", $u
$e.WaitForExit(40000) | Out-Null
Say shutdown ((& $kg --shutdown 2>&1) -join ' | '); Start-Sleep 2
Say 'status after shutdown' ((& $kg --status) -join ' ')
Say log ((Get-Content "$env:LOCALAPPDATA\kg\kg.log" -Tail 25) -join "`n")
# The daemon must survive its launcher's console and process tree.
$p = Start-Process pwsh -PassThru -ArgumentList '-NoProfile', '-Command', "Set-Location '$w\novel'; & '$kg' --no-open ."
$p.WaitForExit(20000) | Out-Null
Say 'alive after launcher exit' ((& $kg --status) -join ' ')
& $kg --shutdown
exit 0
