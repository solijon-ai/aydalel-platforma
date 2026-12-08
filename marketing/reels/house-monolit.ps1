# "Poydevordan uygacha" (monolit uy) filmini yig'ish: Kling kliplari + texnika va odamlar bilan
# kalit kadrlar orasida silliq almashinuv → bitta MP4 (1920×1080, 24 fps, sof qora fon).
# So'ng saytga kadrlar:
#
#   ./house-monolit.ps1 -Seg1 out\house-seg1.mp4 -Seg2 out\house-seg2.mp4
#   ./film-frames.ps1 -Source out\house-monolit.mp4 -Name house -Fps 16
#
# Ketma-ketlik (har bir kalit kadr oldingisi bilan bir xil burchakda — almashinuv "texnika keldi /
# ketdi" kabi o'qiladi):
#   m2 beton mikser poydevor quyadi ⇢ seg1 (poydevor → armatura) ⇢ m3 kran armatura tushiradi ⇢
#   m4 beton nasosi qolipga quyadi ⇢ seg2 (beton qotadi, qolip yechiladi, tom) ⇢ m5 kran qolipni olib
#   ketadi ⇢ h6 tayyor uy ⇢ m6 kechki chiroqlar, oila uyga kiradi.
#
# Butun film davomida kamera sekin yaqinlashadi (`-Push`): kalit kadrlarda ham harakat to'xtamaydi,
# scroll'da film "rasmlar ketma-ketligi"dek qotib qolmaydi.
param(
  [Parameter(Mandatory = $true)][string]$Seg1,
  [Parameter(Mandatory = $true)][string]$Seg2,
  [string]$Out = "out\house-monolit.mp4",
  # Film oxirigacha kamera yaqinlashuvi (0.1 — 10%)
  [double]$Push = 0.1,
  [string]$Ffmpeg = $(if ($env:FFMPEG_PATH) { $env:FFMPEG_PATH } else { "ffmpeg" }),
  [string]$Ffprobe = $(if ($env:FFPROBE_PATH) { $env:FFPROBE_PATH } else { "ffprobe" })
)
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$kf = Join-Path $here "keyframes"

# Fade — shu bo'lakka kirish almashinuvi (s); Hold — kalit kadrda to'liq turish (s). Qisqa: scroll
# baribir kerakli joyda sekinlashtiradi (lib/film.ts timeline)
$seq = @(
  @{ Src = (Join-Path $kf "m2-mixer.jpg"); Hold = 1.0 },
  @{ Src = $Seg1; Clip = $true; Fade = 1.0 },
  @{ Src = (Join-Path $kf "m3-crane.jpg"); Hold = 1.0; Fade = 1.0 },
  @{ Src = (Join-Path $kf "m4-pump.jpg"); Hold = 1.2; Fade = 1.2 },
  @{ Src = $Seg2; Clip = $true; Fade = 0.8 },
  @{ Src = (Join-Path $kf "m5-strip.jpg"); Hold = 1.0; Fade = 1.0 },
  @{ Src = (Join-Path $kf "h6-house.jpg"); Hold = 0.6; Fade = 1.4 },
  @{ Src = (Join-Path $kf "m6-family.jpg"); Hold = 2.2; Fade = 1.4 }
)

$inv = [Globalization.CultureInfo]::InvariantCulture
function F([double]$v) { $v.ToString("0.######", $inv) }
function Get-Duration([string]$path) {
  [double]::Parse((& $Ffprobe -v error -show_entries format=duration -of csv=p=0 $path), $inv)
}

$norm = "scale=1920:1080,setsar=1,fps=24,format=yuv420p"
$ffIn = @()
$filters = @()
$prev = $null
$total = 0.0
$marks = @()
for ($i = 0; $i -lt $seq.Count; $i++) {
  $s = $seq[$i]
  $fadeIn = if ($s.Fade) { [double]$s.Fade } else { 0.0 }
  $fadeOut = if ($i + 1 -lt $seq.Count -and $seq[$i + 1].Fade) { [double]$seq[$i + 1].Fade } else { 0.0 }
  if ($s.Clip) {
    $len = Get-Duration $s.Src
    $ffIn += @("-i", $s.Src)
    $filters += "[${i}:v]$norm[v$i]"
  }
  else {
    $len = $fadeIn + [double]$s.Hold + $fadeOut
    $ffIn += @("-framerate", "24", "-loop", "1", "-t", (F ($len + 0.5)), "-i", $s.Src)
    $filters += "[${i}:v]$norm,trim=duration=$(F $len)[v$i]"
  }
  if ($null -eq $prev) {
    $prev = "v$i"
    $total = $len
    $marks += "{0}: 0.00" -f (Split-Path -Leaf $s.Src)
    continue
  }
  $offset = $total - $fadeIn
  $filters += "[$prev][v$i]xfade=transition=fade:duration=$(F $fadeIn):offset=$(F $offset)[x$i]"
  $marks += "{0}: {1:N2}" -f (Split-Path -Leaf $s.Src), $offset
  $prev = "x$i"
  $total = $offset + $len
}

# Kamera: 2x kattada yaqinlashtirib, so'ng kichraytirish — piksel "titrashi" ko'rinmaydi
$frames = [int][Math]::Ceiling($total * 24)
$zoom = "[$prev]scale=3840:2160,zoompan=z='1+$(F ($Push / $frames))*in':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=24,setsar=1,format=yuv420p[cam]"

$outPath = Join-Path $here $Out
New-Item -ItemType Directory -Force (Split-Path -Parent $outPath) | Out-Null
& $Ffmpeg -hide_banner -loglevel error -y @ffIn `
  -filter_complex (($filters + $zoom) -join ";") -map "[cam]" -an -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p $outPath
if ($LASTEXITCODE -ne 0) { throw "ffmpeg xatosi" }
"film: $Out, {0:N1} s" -f $total
"bo'laklar boshlanishi (s):"
$marks
