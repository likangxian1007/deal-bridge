#!/usr/bin/env sh
# Start the voice sidecar on http://127.0.0.1:8790 (demo at /demo/). Reads ../.env for LLM_* keys.
cd "$(dirname "$0")" && exec python app.py
