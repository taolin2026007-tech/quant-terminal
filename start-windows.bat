@echo off
chcp 65001 >nul
title 跨市场宏观 & 量化看盘终端 2.0

echo ==================================================
echo   跨市场宏观 & 量化看盘终端 (Web / H5)
echo   免 API Key · 零模拟行情 · 实盘直连
echo ==================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装 Node.js 20 或以上版本：
    echo https://nodejs.org/
    echo.
    pause
    exit /b 1
)

for /f "tokens=1 delims=v." %%a in ('node -v') do set NODE_MAJOR=%%a
echo [信息] 当前 Node.js 版本：
node -v
echo.

set PORT=3000
echo [信息] 正在启动本地行情聚合服务 http://localhost:%PORT% ...
echo [提示] 关闭本窗口即可停止服务。
echo.

start "" "http://localhost:%PORT%"
node server.js

pause
