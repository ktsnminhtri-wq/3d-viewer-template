@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title R2 Test Model Upload
if "%~1"=="" goto NO_FILE
where node.exe >nul 2>&1
if errorlevel 1 goto NO_NODE
pushd "%~dp0"
if errorlevel 1 goto NO_DIRECTORY
call node.exe --max-old-space-size=8192 "%~dp0scripts\upload-test-model-r2.mjs" "%~f1"
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" goto FAILED
echo Upload finished successfully. No Git deployment was performed.
goto END
:NO_FILE
echo ERROR: Drag a .glb file onto UPLOAD_TEST_MODEL_R2.bat.
set "RESULT=1"
goto END
:NO_NODE
echo ERROR: Node.js is not available in PATH.
set "RESULT=1"
goto END
:NO_DIRECTORY
echo ERROR: Cannot open the project folder.
set "RESULT=1"
goto END
:FAILED
echo ERROR: Upload failed. Read logs\upload-test-model-r2-last.log.
:END
echo Press any key to close.
pause >nul
endlocal & exit /b %RESULT%
