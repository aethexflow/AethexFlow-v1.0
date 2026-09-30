# Model card | Integrated local companion

**Trained in this package:** 11-class Naive Bayes char-ngram command classifier weights (`intent-weights.json`), trained on 76 synthetic and curated multilingual command examples (not user private chats). Reproducible via `node train-intents.mjs`. It recognizes limited commands, not general intelligence.

**Foundation inference model:** upstream Qwen3.5-0.8B, quantized Q4_K_S by TheStageAI, Apache-2.0 weights, to be installed locally with checksum-verified script. Original GGUF bytes were NOT available to this artifact runtime and are not bundled. System prompt config in `Modelfile` creates `aethexflow-mini`; no LoRA, SFT, or upstream weights modification. Full conversation requires separate installed Ollama, and model quality/performance not benchmarked here.

**Operator improvements:** deterministic authorized browser tools and consented memory; never confuse workflow prompts with trained model weights. The user remains final authority. See `REAL-MODEL-STATUS.md`.
