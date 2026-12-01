# Environment

Server secrets are read only in `lib/env.ts`.

## Emphasis models

Automatic important-word picking calls a model chain, then the local rules engine.

| Variable | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | No | First model, `claude-haiku-5-5`. Missing key skips this provider. |
| `OPENAI_API_KEY` | No | Second model, `gpt-6-luna`. Missing key skips this provider. Put the real key in `.env.local`. |
| `EMPHASIS_MODEL_CHAIN` | No | Comma-separated `provider:model` list. Default is `anthropic:claude-haiku-5-5,openai:gpt-6-luna`. |

Logs for a model attempt contain provider, model, status, and latency only.
