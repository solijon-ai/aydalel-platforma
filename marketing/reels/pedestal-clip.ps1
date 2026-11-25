# Flow'dan yuklangan postament klipini sayt uchun tayyorlash: 3:4 ga kesish (markaz),
# 600×800, ovozsiz, yengil H.264 (~0,5–1 MB), `apps/site/public/media/pedestal/<Key>.mp4`.
#
#   ./pedestal-clip.ps1 -Source "$HOME\Downloads\....mp4" -Key ks
#
# So'ng `apps/site/src/lib/media.ts` dagi PEDESTAL_CLIPS ga qator qo'shing (skript chiqaradi).
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][ValidateSet("ks", "ksFlamed", "grade", "bd", "paving", "strip", "curb", "block")][string]$Key,
  [string]$Ffmpeg = $(if ($env:FFMPEG_PATH) { $env:FFMPEG_PATH } else { "ffmpeg" })
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$outDir = Join-Path $root "apps\site\public\media\pedestal"
New-Item -ItemType Directory -Force $outDir | Out-Null
$out = Join-Path $outDir "$Key.mp4"

# Har qanday nisbatdagi videodan markaziy 3:4 bo'lak
$vf = "crop='min(iw,ih*3/4)':'min(ih,iw*4/3)',scale=600:800:flags=lanczos,unsharp=5:5:0.4,format=yuv420p"
& $Ffmpeg -hide_banner -loglevel error -y -i $Source -an -vf $vf -c:v libx264 -profile:v high -crf 27 -preset slow -movflags +faststart $out
if ($LASTEXITCODE -ne 0) { throw "ffmpeg xatosi" }

"{0}: {1:N2} MB" -f $out, ((Get-Item $out).Length / 1MB)
"media.ts -> PEDESTAL_CLIPS ga qo'shing:  $Key`: `"/media/pedestal/$Key.mp4`","
