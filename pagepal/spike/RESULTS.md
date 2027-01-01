# Phase 0 Spike — Results

Throwaway feasibility spike for PagePal (see [SDD §10 Phase 0](../docs/sdd.md)). Fill this in as you test; it decides go/no-go before Phase 1.

## How to run

```bash
cd spike
python3 -m http.server 8000
# open http://localhost:8000/live-urdu-spike.html in Chrome
```

`localhost` is required: microphone access and `crypto.subtle` need a secure context, so opening the file directly (`file://`) won't work reliably.

1. Paste a Google AI Studio API key (kept in this browser's `localStorage` only; **Clear** removes it).
2. Load a real handout PDF (one STEM/math, one theory/text).
3. Hold **Space** (or the button) and ask a mixed Urdu + English question; release to end the turn.
4. Use **Copy turns as Markdown** and paste each run into the log section below.

Each turn row shows connect time, pre-roll frames (speech buffered while connecting), what context was sent, release-to-first-audio latency, tool calls, usage metadata, and both transcripts. The **text** / **+img** buttons run the Scribe on that turn without and with the page image.

## Verified from docs before the spike (2026-12-28)

- Endpoint: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=…`
- Current Live models: `gemini-live-1` (recommended), `gemini-4-live`; `gemini-3.8-live` is previous-gen; `gemini-2.5-flash-native-audio-preview-12-2025` shuts down 2027-03-31.
- Current Flash-Lite: `gemini-3.5-flash-lite` (recommended for new projects).
- Manual turn-taking: `realtimeInputConfig.automaticActivityDetection.disabled = true` + `activityStart` / `activityEnd`.
- **Server closes the socket after 120 s with no client messages** (ping/pong doesn't count). The SDD's 180 s idle timer is longer than this.
- Session limits: 15 min audio-only, **2 min audio + video**. Images sent as `realtimeInput.video` probably count as video.
- On `gemini-live-1`, `clientContent` accepts only `role: "user"` turns; `history_config.initial_history_in_client_content` is rejected.
- `inputAudioTranscription` accepts a `custom_vocabulary` list (≤1,000 terms, ~100 ideal). This could help with technical terms.
- Setup `generationConfig` does not support `responseSchema` / `responseMimeType` (irrelevant for Live; the Scribe uses REST).

## Checklist

| # | Question | How to test | Result | Notes |
|---|---|---|---|---|
| 1 | Urdu + English code-switching sounds natural; English technical terms pronounced correctly | Ask 5+ questions on a CS/math page and 5+ on a theory page. Try `gemini-live-1` and `gemini-4-live`, and different voices. | | |
| 2 | Release → first audio latency acceptable (target < 1.5 s) | Turn table column; compare thinking levels | | |
| 3 | Browser `?key=` WebSocket auth works | Connect succeeds | | |
| 4 | Speech during connect is kept (pre-roll) | From Sleep, press and speak immediately; check pre-roll frames > 0 and the transcript is complete | | |
| 5 | Barge-in: server stops the old answer, no stale audio leaks | Press Space mid-answer; check `interrupted` in the log and the stale chunks count | | |
| 6 | Tool calling round-trip | Ask about a term defined on a different page; expect `lookup_pages` / `get_page` | | |
| 7 | Image via `clientContent` accepted on `gemini-live-1` | Image mode = clientContent; ask "what does this diagram show?" | | |
| 8 | Image via `realtimeInput.video` → 2-minute session limit? | Image mode = video; keep the session past 2 min and watch for `goAway` / close | | |
| 9 | Window text via `clientContent` (turnComplete:false) before `activityStart` — accepted? Does it trigger a reply or interrupt? | ctx transport = clientContent vs. realtimeInput.text | | |
| 10 | 120 s server idle close | Connect, ask once, wait; note the close code and timing | | |
| 11 | Context compression + session resumption available | Check `sessionResumptionUpdate` in the log; use "Reconnect with resume handle" and ask a follow-up that needs earlier context | | |
| 12 | `usageMetadata` semantics: per-response or cumulative? Does history re-billing show up? | Same page, 5 follow-ups; watch prompt tokens grow | | |
| 13 | Urdu transcription script (Urdu vs. Roman) and quality, both directions | Transcript columns | | |
| 14 | Equation fidelity: Scribe text-only vs. +image | On an equation-heavy page, compare the two cards with the PDF | | |
| 15 | Live-model `write_whiteboard` tool vs. separate Scribe | Enable the tool; compare card quality and timing to the Scribe | | |
| 16 | Typed question fallback works | Send a typed question | | |
| 17 | pdf.js text extraction of math | Expand "extracted text" on a math page | | |

## Go / No-go

- **Code-switching quality:**
- **Latency:**
- **Decision:** ☐ Go with Gemini Live · ☐ Try fallback provider · ☐ Rethink

## Design changes triggered

_List any SRS/SDD changes the results require (e.g., idle timer default, image transport, compaction approach)._

## Run log

_Paste "Copy turns as Markdown" output per run, with the date and the PDF used._
