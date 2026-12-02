@echo off
chcp 65001 >nul
cd /d %~dp0
set KEYFILE=%USERPROFILE%\.dealbridge_key
if not exist "%KEYFILE%" (
  echo 第一次运行：请粘贴你的 DeepSeek API Key（只保存在本机 %KEYFILE%），直接回车则使用离线演示模式
  set /p DBKEY=API Key: 
  call echo %%DBKEY%%> "%KEYFILE%"
)
set /p DB_API_KEY=<"%KEYFILE%"
if "%DB_API_BASE%"=="" set DB_API_BASE=https://api.deepseek.com
start "" http://localhost:8080
python server.py
