# Model manifest — read before distribution

- Selected inference weights: TheStageAI/Qwen3.5-0.8B-GGUF, Q4_K_S file Qwen3.5-0.8B-S-TS-Q4_K_S.gguf, 418 MB. Upstream Qwen weights Apache-2.0; quantizer attribution TheStageAI.
- Exact SHA256 copied from model file's Hugging Face publisher page: `8916be129e5bb4ea16001f73f67888517e41fad86cb14e48b0fe34b333c063d0`.
- This ZIP **DOES NOT contain GGUF bytes**: outbound download was blocked in artifact runtime. The Windows installer downloads the original weights over HTTPS, verifies SHA256, then creates `aethexflow-mini` in Ollama with this package's operator policy. It can also accept an already downloaded local GGUF path (same hash) via `-LocalModelFile`.
- Do not use file size, ZIP size, or a Modelfile as proof of model presence. GGUF is not custom fine-tuned; the **separate bundled task-intent classifier** is genuinely locally trained. The quantized checkpoint requires a compatible Ollama release; runtime not verified on owner's device.
- No automatic public inference from Netlify: a user-facing Netlify Function cannot access your home PC via localhost. Hosting needs a separate secured inference service and explicit deployment.
- Source: https://huggingface.co/TheStageAI/Qwen3.5-0.8B-GGUF/blob/main/Qwen3.5-0.8B-S-TS-Q4_K_S.gguf and https://huggingface.co/Qwen/Qwen3.5-0.8B
