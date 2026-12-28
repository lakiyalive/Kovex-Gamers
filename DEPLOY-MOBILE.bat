@echo off
title Deploy Kovex Gamers Mobile Phone App v12.5.0
cd /d "%~dp0"
echo Deploying Kovex Gamers Mobile Phone App v12.5.0 to Cloudflare Pages...
npx wrangler pages deploy . --project-name=kovex-gamers --branch="Kovex Gamers"
echo.
echo Done! Open https://kovex-gamers.pages.dev on your phone Chrome and tap "Add to Home screen" / "Install app"!
pause
