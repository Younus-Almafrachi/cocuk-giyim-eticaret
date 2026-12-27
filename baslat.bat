@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Minoa Kids Sunucu

echo ==========================================
echo   MINOA KIDS SUNUCUSU BASLATILIYOR...
echo ==========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Bilgisayarinizda Node.js kurulu degil!
  echo Lutfen https://nodejs.org adresinden indirip kurun.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Gerekli paketler yukleniyor ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [HATA] Paket yukleme basarisiz oldu.
    pause
    exit /b 1
  )
)

echo Sunucu adresi: http://localhost:3000
echo Kapatmak icin bu pencereyi kapatabilir veya Ctrl+C tusuna basabilirsiniz.
echo.

start "" /b powershell -NoProfile -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:3000'"
node server.js

echo.
echo Sunucu durdu veya baslatilamadi ^(Port 3000 zaten acik olabilir^).
pause
