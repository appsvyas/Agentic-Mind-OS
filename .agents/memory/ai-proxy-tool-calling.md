---
name: AI proxy tool calling
description: Required parameter for function/tool calling with gpt-5.6-terra via the Replit AI integrations OpenAI proxy
---
gpt-5.6-terra via the AI integrations proxy rejects chat-completions requests that include `tools` unless `reasoning_effort: "none"` is also passed (400 otherwise).

**Why:** the proxy applies a default reasoning effort incompatible with function tools on this model.

**How to apply:** any `chat.completions.create` call passing `tools` for gpt-5.6-terra must also pass `reasoning_effort: "none"`.
