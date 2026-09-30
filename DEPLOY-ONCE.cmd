@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title AethexFlow - One-Time Integrated Netlify Deployment
set "SITE_ID=69cf6ea4-0ab3-49cb-bd5e-e2470357d923"
echo.
echo =============================================
echo    AETHEXFLOW  ONE-TIME SOURCE DEPLOYMENT
echo =============================================
echo Target: existing aethexflow.online site. No new site will be created.
echo.
echo BEFORE publishing: check the host/bootstrap keys at
 echo https://app.netlify.com/projects/aethexflow
 echo AETHEX_MASTER_KEY / ADMIN_PASSWORD / SUPABASE_URL /
 echo SUPABASE_SECRET_KEY / SUPABASE_PUBLISHABLE_KEY / AETHEX_PUBLIC_SITE_URL
 echo Session secrets are derived from the master key when not set separately.
 echo Other AI/search/email/OAuth provider credentials are added later in Owner ^> API Connections.
echo.
if not exist netlify.toml (echo ERROR: Run from extracted package root.& exit /b 1)
if not exist netlify\functions\owner-secrets.mjs (echo ERROR: Serverless APIs are missing.& exit /b 1)
where node >nul 2>nul || (echo ERROR: Install Node.js 22 LTS first.& exit /b 1)
where npm >nul 2>nul || (echo ERROR: npm is missing.& exit /b 1)
node -e "if(+process.versions.node.split('.')[0]!==22) process.exit(1)" || (echo ERROR: Please use Node.js 22 LTS to match this release and CI.& exit /b 1)
echo.
echo Check that the bootstrap configuration and required DB migrations have been reviewed.
set /p GO=Type PREVIEW to install dependencies, build and create a NONPRODUCTION preview: 
if not "%GO%"=="PREVIEW" (echo No deployment requested.& exit /b 0)
call npm ci --no-audit --no-fund || exit /b 1
echo.
echo The Netlify source build runs TypeScript, tests, clean-build QA and bundles Functions.
call npx --yes netlify-cli@latest deploy --site %SITE_ID% --build --message "AethexFlow unified one-time review preview" || exit /b 1
echo.
echo Inspect preview routes /api/health /api/config /api/owner/environment.
echo Test the owner vault with a nonproduction credential and confirm no secret is echoed.
echo REQUIRED R8 live gates: two-account OAuth/logout isolation, API keys,
echo Supabase policy, Owner and Team authorization, browser and device,
echo privacy/data deletion support and actual production domain. Review:
echo docs\R8-SECURITY-RELEASE-GATES.md
echo.
set /p LIVE=Type R8-LIVE-GATES-PASSED only after your staging evidence is recorded: 
if not "%LIVE%"=="R8-LIVE-GATES-PASSED" (echo Production unchanged; preview is available for QA.& exit /b 0)
set /p APPROVE=Type PUBLISH-AETHEXFLOW to deploy the SAME source to the existing production site: 
if not "%APPROVE%"=="PUBLISH-AETHEXFLOW" (echo Production unchanged.& exit /b 0)
call npx --yes netlify-cli@latest deploy --site %SITE_ID% --build --prod --message "AethexFlow one-time integrated source release" || exit /b 1
echo.
echo Deploy command finished; confirm production functions/auth/migrations externally.
echo Future provider/API keys, model routing, web appearance and feature controls: Owner Workspace.
echo Deployed source/function changes still require a reviewed, separately approved release.
endlocal
