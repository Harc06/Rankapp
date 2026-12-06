#!/usr/bin/env bash
# Genera clips sintéticos para pruebas (SOLO desarrollo; requiere ffmpeg nativo en la máquina de desarrollo).
# El usuario final nunca necesita ffmpeg: la app procesa todo en el navegador.
set -euo pipefail
OUT="$(dirname "$0")/../tests/fixtures/media"
mkdir -p "$OUT"
cd "$OUT"
q="-loglevel error -y"
# 01: vertical 1080x1920 @30, H.264 + AAC 440 Hz (azul)
ffmpeg $q -f lavfi -i "color=c=0x0000ff:s=1080x1920:r=30:d=3" -f lavfi -i "sine=f=440:d=3:sample_rate=48000" \
  -vf "drawbox=x='mod(t*300,900)':y=1500:w=180:h=180:c=white:t=fill" -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest 01.mp4
# 02: horizontal 1920x1080 @25, H.264 + AAC 550 Hz (verde)
ffmpeg $q -f lavfi -i "color=c=0x00ff00:s=1920x1080:r=25:d=3" -f lavfi -i "sine=f=550:d=3:sample_rate=44100" \
  -c:v libx264 -pix_fmt yuv420p -c:a aac -ac 1 -shortest 02.mp4
# 03: cuadrado 720x720 @24 en MOV, H.264 + AAC 660 Hz (magenta)
ffmpeg $q -f lavfi -i "color=c=0xff00ff:s=720x720:r=24:d=2.5" -f lavfi -i "sine=f=660:d=2.5:sample_rate=48000" \
  -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest 03.mov
# 04: 1280x720 @60 con rotación de metadatos 90° (se muestra vertical), SIN audio (cian)
ffmpeg $q -f lavfi -i "color=c=0x00ffff:s=1280x720:r=60:d=3" -c:v libx264 -pix_fmt yuv420p -an tmp04.mp4
ffmpeg $q -display_rotation 90 -i tmp04.mp4 -c copy 04.mp4 && rm tmp04.mp4
# 05: vertical 720x1280 @30 WebM VP9 + Opus 330 Hz (naranja)
ffmpeg $q -f lavfi -i "color=c=0xff8000:s=720x1280:r=30:d=3" -f lavfi -i "sine=f=330:d=3:sample_rate=48000" \
  -c:v libvpx-vp9 -b:v 1M -deadline realtime -c:a libopus -shortest 05.webm
# Música de fondo de prueba (tono 220 Hz, 4 s, MP3)
ffmpeg $q -f lavfi -i "sine=f=220:d=4:sample_rate=44100" -c:a libmp3lame -b:a 128k music.mp3
ls -la
