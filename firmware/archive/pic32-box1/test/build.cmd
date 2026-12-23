@echo off
rem Builds and runs test_line.exe: the DMX line of dmxbox 1 (the PIC32's src\dmx_line.c) on a
rem pretend UART, with the lights of the simulator on the line (Visual Studio C compiler). It was
rem part of firmware\test\build.cmd until box 1 was archived (2026-12-23).
setlocal
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" (
    echo Visual Studio was not found. Install it with the "Desktop development with C++" workload.
    exit /b 1
)
for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "VSDIR=%%i"
if not defined VSDIR (
    echo The Visual Studio C++ tools are not installed. Add the "Desktop development with C++" workload.
    exit /b 1
)
call "%VSDIR%\VC\Auxiliary\Build\vcvars64.bat" >nul 2>&1 || exit /b 1
cd /d "%~dp0"
if not exist obj mkdir obj
set "PIC=..\src"
set "BOX1=..\..\..\..\boxes\archive\box1\firmware"
set "COMMON=..\..\..\common"
set "SIM=..\..\..\sim"
rem fake_pic32 comes first on the include path: its uart1.h stands in for the PIC's registers.
cl /nologo /std:c11 /O1 /W4 /D_CRT_SECURE_NO_WARNINGS /I"fake_pic32" /I"%PIC%" /I"%BOX1%" /I"%COMMON%" /I"%SIM%" ^
   /Fo"obj\\" /Fe"test_line.exe" test_line.c "%PIC%\dmx_line.c" "%COMMON%\rdm.c" "%SIM%\rdm_lights.c" || exit /b 1
echo.
echo test_line (dmxbox 1):
"%~dp0test_line.exe" || exit /b 1
