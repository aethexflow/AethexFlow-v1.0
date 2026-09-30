# Windows PowerShell 5.1+; fetches real licensed model GGUF and verifies publisher-reported SHA-256.
param([string]$LocalModelFile = "", [switch]$DownloadOnly)
$ErrorActionPreference='Stop'
$folder=Split-Path -Parent $MyInvocation.MyCommand.Path
$dest=Join-Path $folder 'Qwen3.5-0.8B-S-TS-Q4_K_S.gguf'
$url='https://huggingface.co/TheStageAI/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-S-TS-Q4_K_S.gguf?download=true'
$expected='8916BE129E5BB4EA16001F73F67888517E41FAD86CB14E48B0FE34B333C063D0'
try {
 if(!$DownloadOnly -and !(Get-Command ollama -ErrorAction SilentlyContinue)){throw 'Ollama is missing. Install from https://ollama.com/download/windows before model setup.'}
 if($LocalModelFile) {
   if(!(Test-Path -LiteralPath $LocalModelFile -PathType Leaf)){throw "Provided model file not found: $LocalModelFile"}
   if((Resolve-Path -LiteralPath $LocalModelFile).Path -ne $dest){Copy-Item -LiteralPath $LocalModelFile -Destination $dest -Force}
 }
 if(!(Test-Path -LiteralPath $dest)){
   Write-Host 'Downloading actual 418 MB Qwen3.5-0.8B GGUF. Internet required for first setup.'
   $tmp=$dest+'.download'; Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
   try { Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing -MaximumRedirection 10 }
   catch { Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue; throw "Model download failed: $($_.Exception.Message)" }
   Move-Item -LiteralPath $tmp -Destination $dest -Force
 }
 $hash=(Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToUpperInvariant()
 if($hash -ne $expected){ Remove-Item -LiteralPath $dest -ErrorAction SilentlyContinue; throw "Model SHA-256 mismatch. Expected $expected; got $hash. Invalid file deleted." }
 Write-Host 'VERIFIED: GGUF model SHA-256 matches published checkpoint.'
 if($DownloadOnly){exit 0}
 $ollama=Get-Command ollama -ErrorAction SilentlyContinue
 if(!$ollama){throw 'Ollama is missing. Install it from https://ollama.com/download/windows then run this script again.'}
 try { & ollama list | Out-Null } catch { Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden | Out-Null; Start-Sleep -Seconds 4 }
 & ollama create aethexflow-mini -f (Join-Path $folder 'Modelfile')
 if($LASTEXITCODE -ne 0){throw 'Ollama create failed: confirm Ollama service is running.'}
 & ollama show aethexflow-mini | Select-Object -First 12
 if($LASTEXITCODE -ne 0){throw 'Ollama verification failed.'}
 Write-Host 'READY: local Ollama model aethexflow-mini created; this is configured from open weights, not a fine-tuned foundation checkpoint.'
} catch { Write-Error $_.Exception.Message; exit 1 }
