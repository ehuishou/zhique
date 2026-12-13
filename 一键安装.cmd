@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo ========================================
echo KnowledgeLoop 一键安装
echo ========================================
echo.
where node.exe >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js。请先安装 Node.js 22 或更高版本，然后重新运行此脚本。
  echo 下载地址：https://nodejs.org/
  goto :failed
)
node --version
for /f "tokens=1" %%V in ('node --version') do set "NODE_VERSION=%%V"
for /f "tokens=1,2 delims=v." %%A in ("%NODE_VERSION%") do set "NODE_MAJOR=%%A"
if %NODE_MAJOR% LSS 22 (
  echo [错误] 当前 Node.js 版本低于 22，请升级后重试。
  goto :failed
)
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 pnpm。请执行 corepack enable，然后重新运行此脚本。
  echo 或运行：npm install --global pnpm@12.26.0
  goto :failed
)
for /f "delims=" %%V in ('pnpm.cmd --version') do set "PNPM_VERSION=%%V"
echo pnpm %PNPM_VERSION%
if not "%PNPM_VERSION%"=="12.26.0" (
  echo [错误] 本项目要求 pnpm 12.26.0，请运行：corepack prepare pnpm@12.26.0 --activate
  goto :failed
)
echo.
echo 正在按锁文件安装依赖，请保持窗口打开……
call pnpm.cmd install --frozen-lockfile --prod=false
if errorlevel 1 (
  echo.
  echo [错误] 依赖安装失败。请检查网络后重新运行。
  goto :failed
)
echo.
echo [完成] 安装成功！双击“一键启动.cmd”打开网页。
pause
exit /b 0
:failed
echo.
echo 请按任意键关闭窗口。
pause >nul
exit /b 1
