@echo off
REM Start the voice sidecar on http://127.0.0.1:8790 (demo at /demo/). Reads ..\.env for LLM_* keys.
cd /d "%~dp0"
python app.py
