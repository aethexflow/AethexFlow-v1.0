#!/bin/sh
set -eu
cd "$(dirname "$0")"
echo 'Linux setup requires Ollama and an Internet connection.'
echo 'Fetching official Qwen3.5-0.8B through Ollama; this path is untested in the build environment.'
ollama pull qwen3.5:0.8b
printf 'FROM qwen3.5:0.8b
' > /tmp/aethexflow-mini-local-modelfile
sed '1d' Modelfile >> /tmp/aethexflow-mini-local-modelfile
ollama create aethexflow-mini -f /tmp/aethexflow-mini-local-modelfile
