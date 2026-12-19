@echo off
setlocal
cd /d "%~dp0"
set "PORT=%~1"
if not defined PORT set "PORT=8080"
where java >nul 2>&1
if errorlevel 1 goto missing
where javac >nul 2>&1
if errorlevel 1 goto missing
if not exist "lib\h2-2.3.232.jar" goto incomplete
if not exist build mkdir build
echo Compiling the Java server...
javac -source 21 -target 21 -encoding UTF-8 -d build backend\*.java
if errorlevel 1 goto failed
echo Open http://127.0.0.1:%PORT%/ when the server is ready.
java -Xmx768m -cp "build;lib/*" AtlasServer "%PORT%"
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install JDK 21 with Add to PATH enabled, then reopen this file.
goto failed
:incomplete
echo Missing H2 driver. Extract the complete ZIP before running.
:failed
echo Check java -version and javac -version. Both should be 21 or newer.
echo For a busy port try start-windows.bat 8090
pause
exit /b 1
