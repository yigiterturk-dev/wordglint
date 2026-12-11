#!/bin/sh
# web uygulamasını (repo kökü) native/www içine kopyalar
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www
cp ../index.html ../manifest.webmanifest www/
cp -R ../icons ../packs www/
mkdir -p www/brand && cp -R ../brand/ic ../brand/*.webp www/brand/
# fontlar gömülü: uygulama hiçbir dış font sunucusuna istek atmasın (App Store "Data Not Collected")
cp -R ../fonts www/fonts
if grep -qE 'googleapis|gstatic' www/index.html; then echo "HATA: index.html Google Fonts çağırıyor"; exit 1; fi
echo "www hazır: $(ls www | tr '\n' ' ')"
