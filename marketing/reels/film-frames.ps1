# "Sahna" filmini sayt uchun tayyorlash: AI video (sof qora fonda obyekt) → fon aynan sayt
# rangiga (#121417) keltiriladi → 960 va 1280 px WebP kadrlar + birinchi kadr (poster).
#
#   ./film-frames.ps1 -Source out\tests\stone-float.mp4 -Name float -Fps 20
#
# To'liq kadrli "xona" filmlari (fon yo'q) uchun ranglash o'chiriladi:
#
#   ./film-frames.ps1 -Source out\room-bedroom.mp4 -Name room-bedroom -Fps 12 -NoGrade
#
# Mayda tafsilotli tashqi manzara (bruschatka, daraxtlar) og'ir chiqadi: sifat pastroq va
# o'tkirlashsiz — hajm ~1,6 baravar kam:
#
#   ./film-frames.ps1 -Source out\scene-house.mp4 -Name scene-house -Fps 8 -NoGrade -Quality 58 -NoSharpen
#
# Telefon (tik ekran) uchun alohida kadrlar — videoning markaziy tik bo'lagi asl o'lchamda
# (keng kadrni kichraytirib, so'ng telefonda qayta kattalashtirishdan tiniqroq va ~2,5 baravar
# yengil). `-Crop` — ffmpeg `crop=w:h:x:y`, `-Widths` — chiqadigan kengliklar:
#
#   ./film-frames.ps1 -Source out\scene-house.mp4 -Name scene-house-tall -Fps 8 -NoGrade -Quality 58 -NoSharpen -Crop 600:720:340:0 -Widths 600
#
# Natija: apps/site/public/media/film/<Name>/{960,1280}/NNN.webp va poster.webp.
# Kadrlar soni chiqariladi — lib/film.ts dagi film ta'rifiga yoziladi.
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Name,
  [int]$Fps = 20,
  [switch]$NoGrade,
  # WebP sifati (0 — standart: 960 px uchun 72, 1280 px uchun 76)
  [int]$Quality = 0,
  [switch]$NoSharpen,
  # Kesish (ffmpeg crop=w:h:x:y), masalan telefon uchun tik bo'lak: 600:720:340:0
  [string]$Crop = "",
  [int[]]$Widths = @(960, 1280),
  [string]$Ffmpeg = $(if ($env:FFMPEG_PATH) { $env:FFMPEG_PATH } else { "ffmpeg" })
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$out = Join-Path $root "apps\site\public\media\film\$Name"

# 1) Fondagi qora shovqin (0–6) toza qoraga; 2) qora → #121417 (18,20,23), oq o'zgarmaydi
$grade = "lutrgb=r='if(lte(val\,6)\,0\,val)':g='if(lte(val\,6)\,0\,val)':b='if(lte(val\,6)\,0\,val)'," +
  "colorlevels=romin=0.0706:gomin=0.0784:bomin=0.0902,"
if ($NoGrade) { $grade = "" }
$sharpen = if ($NoSharpen) { "" } else { ",unsharp=5:5:0.4" }
$cut = if ($Crop) { "crop=$Crop," } else { "" }

foreach ($w in $Widths) {
  $dir = Join-Path $out $w
  if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
  New-Item -ItemType Directory -Force $dir | Out-Null
  $q = if ($Quality -gt 0) { $Quality } elseif ($w -eq 960) { 72 } else { 76 }
  & $Ffmpeg -hide_banner -loglevel error -i $Source -vf "fps=$Fps,${cut}${grade}scale=${w}:-2:flags=lanczos$sharpen" -c:v libwebp -quality $q -compression_level 5 -y "$dir\%03d.webp"
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg xatosi ($w)" }
  $files = Get-ChildItem $dir -Filter *.webp
  "{0}: {1} kadr, {2:N1} MB" -f $w, $files.Count, (($files | Measure-Object Length -Sum).Sum / 1MB)
}
Copy-Item (Join-Path $out "$($Widths[-1])\001.webp") (Join-Path $out "poster.webp") -Force
"poster: $out\poster.webp"
