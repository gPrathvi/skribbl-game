@echo off
setlocal
set NODE_OPTIONS=
set PARCEL_WORKERS=0
if exist .parcel-cache rmdir /s /q .parcel-cache
npx parcel@2.9.3 serve src/index.html --port 7001 --open --no-cache
endlocal
