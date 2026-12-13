@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo ========================================
echo KnowledgeLoop 一键启动
echo ========================================
echo.
where node.exe >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js 22 或更高版本，请先双击“一键安装.cmd”并按提示配置环境。
  goto :failed
)
where pnpm.cmd >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 pnpm，请先双击“一键安装.cmd”并按提示配置环境。
  goto :failed
)
if not exist "node_modules\vite\bin\vite.js" (
  echo 尚未安装项目依赖，正在自动执行一键安装……
  call "%~dp0一键安装.cmd"
  if errorlevel 1 goto :failed
)
node -e "const v=process.versions.node.split('.')[0]; if (+v<22) { console.error('需要 Node.js 22 或更高版本'); process.exit(1) }"
if errorlevel 1 goto :failed
for /f "delims=" %%V in ('pnpm.cmd --version') do set "PNPM_VERSION=%%V"
if not "%PNPM_VERSION%"=="12.26.0" (
  echo [错误] 本项目要求 pnpm 12.26.0，当前版本为 %PNPM_VERSION%。
  goto :failed
)
echo 正在启动网页：http://127.0.0.1:5173/
echo 请保持此窗口开启。停止服务请按 Ctrl+C。
echo.
call pnpm.cmd exec vite --host 127.0.0.1 --port 5173 --strictPort --open
if errorlevel 1 (
  echo.
  echo [错误] 启动失败。若 5173 端口已占用，请关闭占用该端口的程序。
  goto :failed
)
exit /b 0
:failed
echo.
echo 请查看上方提示后重试。
pause
exit /b 1
