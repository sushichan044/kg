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
$files = (Invoke-WebRequest "$u/_/api/files").Content | ConvertFrom-Json
Say files ($files | ConvertTo-Json -Compress -Depth 5)
$all = if ($files.files) { $files.files } else { $files }
$memo = ($all | Where-Object path -like '*メモ*').id
$ids = "$memo"; Say memo $ids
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
& $kg --shutdown
exit 0
