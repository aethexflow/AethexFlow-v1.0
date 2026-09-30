@echo off
setlocal
cd /d "%~dp0.."
echo AethexFlow private Research Library: download only linked PDFs, no public redistribution.
node scripts/sync_research.mjs
if errorlevel 1 (echo Site inaccessible. Download from source manually if desired; nothing was falsely indexed.& pause & exit /b 1)
if not exist "knowledge\ahlesunnat\pdfs\*.pdf" (echo No PDF links were downloaded. The 27-paper title catalog remains available.& pause & exit /b 2)
where py >nul 2>nul
if not errorlevel 1 (set "PY=py -3") else (set "PY=python")
%PY% --version >nul 2>nul
if errorlevel 1 (echo Python 3 is required for local PDF text extraction.& pause & exit /b 3)
%PY% -c "import fitz" >nul 2>nul
if errorlevel 1 (
  echo Installing PyMuPDF PDF reader locally using Python pip (first run only)...
  %PY% -m pip install --user "pymupdf>=1.25,<2"
  if errorlevel 1 (echo PDF library install failed. No extracted text has been claimed.& pause & exit /b 4)
)
%PY% scripts/import_research.py
if errorlevel 1 (echo PDF indexing was unsuccessful. See the error above.& pause & exit /b 5)
echo Import finished. Inspect pages and original sources before relying on conclusions.
pause
