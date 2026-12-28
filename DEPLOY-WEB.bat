@echo off
title Deploy Kovex Gamers Web v12.5.0
cd /d "%~dp0"
echo Deploying Kovex Gamers Web v12.5.0 to Cloudflare Pages...
echo.
npx wrangler pages deploy . --project-name="kovex-gamers"
echo.
pause
