@echo off
setlocal
set "compiler=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%compiler%" set "compiler=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%compiler%" (
  echo The .NET Framework compiler was not found. Please install .NET Framework 4.8.
  pause
  exit /b 1
)
"%compiler%" /nologo /optimize+ /target:exe /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /out:"%~dp0CourseDropSetup.exe" "%~dp0Setup.cs"
if errorlevel 1 (
  echo Extract all files to a writable folder and try again.
  pause
  exit /b 1
)
if /i "%~1"=="remove" (
  "%~dp0CourseDropSetup.exe" remove
) else (
  "%~dp0CourseDropSetup.exe"
)
pause
