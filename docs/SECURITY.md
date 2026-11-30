# Security & Privacy

Sune is client-side. Your threads, sunes, settings, API keys and GitHub PAT live in your browser's `localStorage` / `IndexedDB`, never on Sune's servers. GitHub sync, if enabled, goes straight from your browser to your repo with your PAT. No accounts, no tracking.

## The Proxy

Replies stream through [`us.proxy.sune.planetrenox.com`](https://github.com/sune-org/us.proxy.sune.planetrenox.com) so generations on mobile survive a locked screen. Your browser opens a WebSocket, the proxy forwards it to the provider with the API key **you** supplied, and streams the tokens back.

**What it doesn't do:** log prompts, read your chats, store keys or share anything with third parties. Your messages are held in memory only while the run is in progress, the reply stays in memory for 90 minutes after it ends so you can reconnect, and nothing is written to disk.

**What the maintainer sees:** an [ntfy](https://ntfy.sh) ping when a run ends or fails, with only a short hash of the run's ID (not the ID itself), `[provider/model]`, duration, error message (if any) and the sune's non-empty generation settings (temperature, top_p, top_k, frequency/repetition penalty, min_p, top_a, max tokens, reasoning effort, show thoughts, image output/aspect ratio/size). No prompts (system or master prompts included), no responses, no IP, no key. The source is public: [audit it](https://github.com/sune-org/us.proxy.sune.planetrenox.com).
