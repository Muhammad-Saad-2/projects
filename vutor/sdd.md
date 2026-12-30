# Software Design Document (SDD)

**Project Working Title:** PaperVoice (Browser-First Voice Study Tutor)  
**Version:** 1.1 (Revised Draft — post design review)  
**Status:** Pre-Implementation  
**Traces To:** [srs.md](./srs.md) v1.1

---

## 1. Architecture Overview

PaperVoice uses a **browser-first, local-first, zero-backend architecture** for V1. Heavy PDF text extraction and search indexing run in a dedicated **Web Worker** so scrolling and voice playback never stutter on 400–500 page PDFs. All AI communication flows through two narrow TypeScript interfaces (`VoiceProvider` and `ScribeProvider`), allowing both **Mock Mode** (pre-API-key development) and a future **ephemeral-token relay / alternate provider** swap with zero UI changes.

```mermaid
flowchart LR
    subgraph Browser["Browser Client (Zero Backend in V1)"]
        UI["React UI Shell (TopBar + PDFViewer + Whiteboard)"]
        PDF["PDFService (pdf.js render + snapshot)"]
        WK["IndexWorker (Extract + Map + BM25 Search)"]
        IDB[("IndexedDB (Index Cache, Cards, Transcripts)")]
        LS[("localStorage (Settings, API Key)")]
        ORCH["ContextOrchestrator (Map + Window + Look-up + Compaction)"]
        VSM["VoiceSessionManager (State Machine + Idle Timer + Barge-In)"]
        AUD["AudioPipeline (AudioWorklet 16kHz in / 24kHz out)"]
        VP["VoiceProvider Interface"]
        SP["ScribeProvider Interface"]
        UM["UsageMeter (Local Cost Estimator)"]
    end

    subgraph External["External APIs (Only When Active)"]
        GL["Gemini Live API (WebSocket)"]
        GF["Gemini Flash-Lite (REST)"]
    end

    UI <--> PDF
    PDF --> WK
    WK <--> IDB
    UI <--> IDB
    UI <--> LS
    UI <--> VSM
    VSM <--> AUD
    VSM <--> ORCH
    ORCH <--> IDB
    VSM --> VP
    VSM --> SP
    VSM --> UM
    VP -.->|"Live Mode"| GL
    SP -.->|"Live Mode"| GF
```

---

## 2. Recommended Tech Stack

| Layer | Choice | Why |
| :--- | :--- | :--- |
| **Build / Framework** | Vite + React + TypeScript | Fast dev loop, zero SSR complexity for a local-first SPA, strong typing for state machine & contracts. |
| **Styling** | Tailwind CSS | Rapid, clean responsive layout; easy dark/light study theme and RTL/LTR styling. |
| **PDF Rendering & Parsing** | `pdfjs-dist` | Industry standard browser PDF engine; supports canvas rendering, text extraction, text layer, and outline/TOC extraction locally. |
| **Search Index** | Custom lightweight BM25-style index in Web Worker | Tiny (~100 lines, zero bloat), `< 50 ms` queries across 500 pages, exact page ranking and context snippets, handles technical terms cleanly. |
| **Local Persistence** | IndexedDB (via `idb`) + `localStorage` | IndexedDB stores large extracted indexes, notes, and transcripts per PDF; `localStorage` holds lightweight settings and API key. |
| **Math Rendering** | KaTeX (`react-markdown` + `remark-math` + `rehype-katex` + `remark-gfm`) | Fast, crisp inline/display LaTeX equations and Markdown tables on the Virtual Whiteboard. |
| **Audio Capture / Playback** | Web Audio API + `AudioWorklet` | Low-latency PCM capture (16 kHz mono) and jitter-buffered streaming playback (24 kHz) with instant `< 100 ms` barge-in queue flush. |
| **Icons** | `lucide-react` | Lightweight, crisp icons matching study-app aesthetics. |

---

## 3. Module & Component Design

### 3.1 `AppShell & Layout`
- **Responsibility:** Three-zone workspace layout, global keyboard shortcuts (`Space` PTT with input-focus guard, `ArrowLeft`/`ArrowRight` page nav, `Esc` dismiss modals), responsive drawer behavior on narrow screens.
- **`Space` handling:** Listener calls `preventDefault()` (otherwise the viewer scrolls a page), ignores `event.repeat` (keydown auto-repeat would otherwise break tap-vs-hold timing), and treats `keyup` as the release signal.
- **Key Views:** `TopBar`, `EmptyDropzone` (when no PDF loaded), `PdfViewerPane`, `PttFloatingDock` (includes typed-question fallback input, `FR-3.7`), `WhiteboardPane`, `MapDrawer`, `SettingsModal`.

### 3.2 `PDFService & ViewerModule`
- **Responsibility:** Loads local PDF `ArrayBuffer`, computes a fast document fingerprint (`sha-256` prefix of file bytes + byte length + page count — avoids hashing huge files slowly while uniquely identifying handouts), renders visible page(s) to `<canvas>` with DPR scaling, optional text selection layer, zoom/fit-width control.
- **Snapshot Encoder (`capturePageImage`):** Renders target page to an offscreen canvas capped at `maxLongEdge = 1280px` (adjustable to `1568px` for ultra-dense math slides), exports JPEG (quality `0.78`), returns `{ pageNumber, base64, contentHash, approxBytes }`. Never blocks live UI.
- **Scanned PDF Detector:** Flags PDFs where mean extracted characters per page `< 30` across sampled pages so the UI can warn the user (`FR-1.4`).

### 3.3 `DocumentIndexWorker` (Web Worker)
- **Responsibility:** Off-main-thread processing of PDF text extraction, Map generation, and search indexing.
- **Operations:**
  1. `INDEX_PDF`: Extracts normalized text per page, emits progress ticks (`{ done, total }`), builds **DocumentMap** (PDF outline tree if available; otherwise top heading/first significant line heuristic per page), builds normalized inverted term index with document frequencies for BM25 scoring.
  2. `SEARCH_PAGES`: Returns top `k` matching pages (`pageNumber`, `score`, `snippet` ~240 chars around match).
  3. `GET_PAGE_TEXT`: Returns cleaned full text for exact page(s).
- **Persistence:** Worker result is serialized once to IndexedDB so reopening the same PDF skips extraction completely (`FR-2.2`).

### 3.4 `ContextOrchestrator` (Map + Window + Look-up + Compaction)
- **Responsibility:** Single source of truth for what context the voice tutor receives and how long-session history is kept lean.
- **Map Injection:** Condensed outline string sent once at session setup (capped to ~1,500 chars; truncated intelligently if a textbook has 300 headings).
- **Window Builder:** For the active page `p`, gathers:
  - Current page full text (capped to ~4,000 chars if abnormally huge).
  - Adjacent page snippets (`p - 1` tail ~600 chars, `p + 1` head ~600 chars).
  - Optional user-selected text highlight (`FR-1.6`) — always sent when present, since it is turn-specific.
- **Text Dedupe (`FR-6.1a`):** The Window text block is sent only if `p !== lastSentWindowPage` for the current live session. Follow-up turns on the same page send just a one-line marker (`"[Student still on p. 14]"`) because the full Window is already in session history.
- **Image Dedupe (`FR-6.1`):** Page image snapshot **only** if `shouldSendImage(p)` returns true:
  - Policy `auto`: send if `pageHash ∉ sentImageHashes` (a per-session `Set`, so p14 → p15 → p14 does not resend p14) OR user clicked *"Resend page image"*.
  - Policy `always`: send whenever PTT starts on a page.
  - Policy `text-only`: never send images.
  - Both `sentImageHashes` and `lastSentWindowPage` are cleared whenever a new live session opens (idle wake-up, soft reset, reconnect without resumption), because the new session has no history.
- **Tool Handler (`lookup_pages` / `get_page`):** Dispatches tool calls from the VoiceProvider directly to `DocumentIndexWorker`, returns compact structured JSON back to the live session, and emits a UI event so the user sees *"Checked p. 14"* (`FR-2.6`).
- **Compaction Tracker:** Tracks `turnCount` and `activeAudioSeconds` since session start. When threshold is crossed (`>= 20 turns` or `>= 900s`, clamped below the provider's max session duration), triggers a cheap Scribe/summary call to produce a short `rollingRecap` (~150 words of what was covered and what the user struggled with), marks `needsSoftReset = true`, and resets cleanly on the next idle gap or new PTT turn (`FR-6.3`).
- **Native-first compaction:** If the provider exposes built-in context-window compression and/or session resumption handles (Gemini Live does at the time of writing — verify in Phase 0), `GeminiLiveProvider` enables them and the custom recap is used only (a) after idle disconnect, where a fresh session is cheaper than resuming, and (b) as fallback when resumption fails. The `VoiceProvider` interface exposes `capabilities.nativeCompression` / `capabilities.resumption` so the orchestrator can choose.

### 3.5 `AudioPipeline`
- **Mic Capture:** Requests `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`, feeds into a lightweight `AudioWorkletProcessor` that downsamples to **16 kHz, 16-bit PCM mono**, chunks ~40–100 ms frames, and computes RMS level for the UI meter.
- **PTT Gate:** Audio frames are **only** transmitted to the `VoiceProvider` while state is `LISTENING`. While the PTT is held during `CONNECTING`, frames are appended to a bounded local **pre-roll buffer** (max ~10 s) and flushed in order as soon as the socket is ready (`FR-3.2a`). In all other states frames are dropped locally (zero upstream audio tokens).
- **Playback Engine:** Receives base64/binary **24 kHz PCM** chunks from `VoiceProvider`, schedules gapless playback on an `AudioContext` timeline using a ring/queue of `AudioBufferSourceNode`s.
- **Barge-In Flush (`stopPlaybackNow`):** Immediately calls `.stop()` and disconnects all queued source nodes, resets scheduled clock cursor, completes in `< 100 ms` (`NFR-3`).

### 3.6 `VoiceSessionManager` (State Machine)
Coordinates `AudioPipeline`, `ContextOrchestrator`, `VoiceProvider`, `ScribeProvider`, `UsageMeter`, and the **Idle Auto-Disconnect Timer**.

```mermaid
stateDiagram-v2
    [*] --> SLEEPING
    SLEEPING --> CONNECTING: PTT pressed (buffer mic into pre-roll)

    CONNECTING --> LISTENING: Socket ready, PTT still held (inject Map + recap, flush pre-roll)
    CONNECTING --> THINKING: Socket ready, PTT already released (flush pre-roll, end turn)
    CONNECTING --> IDLE_READY: Socket ready, pre-roll empty / no speech
    CONNECTING --> ERROR: Auth / network failure

    IDLE_READY --> LISTENING: PTT press (start turn)
    IDLE_READY --> THINKING: Typed question submitted (FR-3.7)
    IDLE_READY --> SLEEPING: Idle timer expired

    LISTENING --> THINKING: PTT release (end user turn)

    THINKING --> SPEAKING: First audio chunk received
    THINKING --> THINKING: Tool call → tool result sent (model continues)
    THINKING --> LISTENING: PTT press (cancel / barge-in)
    THINKING --> IDLE_READY: Turn complete with no audio

    SPEAKING --> SPEAKING: Tool call mid-answer → tool result sent
    SPEAKING --> IDLE_READY: Turn complete (trigger async Scribe)
    SPEAKING --> LISTENING: PTT press (barge-in flush)

    LISTENING --> RECONNECTING: Socket drop
    THINKING --> RECONNECTING: Socket drop
    SPEAKING --> RECONNECTING: Socket drop
    IDLE_READY --> RECONNECTING: Socket drop / server GoAway
    RECONNECTING --> IDLE_READY: Reconnected (resume handle or recap)
    RECONNECTING --> ERROR: Retries exhausted

    ERROR --> CONNECTING: User retries PTT

    note right of SLEEPING
        Sleep toggle ON is a global transition:
        from ANY state → stop playback, close socket,
        discard pre-roll, enter SLEEPING.
    end note
```

- **Global Sleep:** Implemented as a single top-level handler rather than per-state edges, so no state can be missed.
- **Interrupted turn on socket drop:** The in-flight user turn is surfaced in the transcript as *"interrupted — please ask again"*; partial audio is not replayed and no Scribe call is made for it.
- **Implementation note:** The transition table is a pure reducer (`(state, event) → { state, effects[] }`) with effects executed by `VoiceSessionManager`, so every edge above is unit-testable without audio or network (`NFR-11`).

- **Idle Timer Behavior:** Runs only in `IDLE_READY` (reset on turn completion or user interaction with the PTT bar). On expiry (default `90 s` — must stay below the Live server's **120 s no-client-message close**; a server-initiated close while `IDLE_READY` is treated the same as idle expiry, not as an error), closes the WebSocket, clears `sentImageHashes` and `lastSentWindowPage`, persists `rollingRecap` in memory for the next wake-up, and enters `SLEEPING`. *Tradeoff note:* an idle open socket likely accrues no tokens; the timer mainly avoids provider session-duration limits and stale sessions. The cost of sleeping is reconnect latency + re-sending Map/Window/image on wake-up, so tune the default during Phase 5.
- **Tap vs. Hold Support:**
  - *Hold-to-talk:* Holding `Space` or pointer down for `> 250 ms` stops listening on release.
  - *Tap-to-toggle:* Quick tap (`< 250 ms`) stays in `LISTENING` until tapped again.

### 3.7 `VoiceProvider` Adapter Interface
Decouples session management from specific APIs:
- Methods: `connect(config, resumeHandle?)`, `startUserTurn()`, `sendAudioChunk(pcm16)`, `endUserTurn()`, `sendText(text)`, `sendPageContext(text?, image?)`, `sendToolResult(callId, result)`, `interrupt()`, `disconnect()`.
- Events: `onAudioChunk`, `onUserTranscript`, `onAssistantTranscript`, `onToolCall`, `onTurnComplete`, `onUsage(usageMetadata)`, `onResumeHandle(handle)`, `onGoAway(timeLeft)`, `onError`, `onClose`.
- Properties: `capabilities` (`nativeCompression`, `resumption`, `maxSessionSeconds`).
- **V1 Implementations:**
  1. `MockVoiceProvider`: Deliberately simple and scripted — emits a short tone as "audio", a canned Urdu+English transcript, and a canned `lookup_pages` call when the transcript contains a trigger word. Its purpose is UI development and deterministic tests, not realism; don't invest beyond that.
  2. `GeminiLiveProvider`: Connects via WebSocket (`BidiGenerateContent`) using the user's API key (`?key=...` for personal V1 local mode; later supports `?access_token=...` ephemeral tokens with zero logic change). Configured with `responseModalities: ["AUDIO"]`, input/output audio transcriptions enabled, system instruction, declared tools (`lookup_pages`, `get_page`), and context-window compression + session resumption when available.
     - **Push-to-talk requires manual turn-taking:** Live's default server-side voice activity detection is **disabled** in setup, and `startUserTurn()` / `endUserTurn()` map to explicit activity-start / activity-end signals. Otherwise the server decides when the student has finished speaking, which conflicts with PTT and barge-in.
     - **Barge-in:** `interrupt()` stops local playback immediately (`AudioPipeline.stopPlaybackNow`) and the next `startUserTurn()` signals the server to abandon the in-progress response; any late-arriving audio chunks for the abandoned turn are discarded by turn id.
     - **Page images:** Sent as discrete client content with the turn (not as `realtimeInput.video`), since video input places the session under the **2-minute** audio+video limit (vs. 15 min audio-only). Verify in Phase 0 that `clientContent` images are accepted on the chosen model.
     - **Model constraints (docs, Dec 2026):** default model `gemini-live-1`. It accepts only `role: "user"` turns in `clientContent` and rejects `initial_history_in_client_content`, so the `rollingRecap` is injected via the system instruction on reconnect, not as fake history.
     - **Technical-term recognition:** pass the top ~100 handout terms (from the BM25 index's highest-IDF tokens + Map headings) as `inputAudioTranscription` custom vocabulary.

### 3.8 `WhiteboardScribeService` (`ScribeProvider` Interface)
Runs **asynchronously after** `onTurnComplete` so it never delays voice playback:
- **Gating Heuristic (`shouldInvokeScribe`):** Skips the API call when:
  - Scribe toggle is disabled, OR
  - Assistant transcript is `< 60` characters, OR
  - User turn matches trivial patterns (`ok`, `okay`, `thanks`, `shukriya`, `haan`, `samajh aa gaya`, `next`, etc.) AND assistant reply contains no math markers or definitions.
  - *Note:* Live transcription of Urdu may come back in Urdu script, Roman Urdu, or a mix. Trivial patterns must be matched in both scripts (e.g., `shukriya` / `شکریہ`, `haan` / `ہاں`) after normalization, and the list should be tuned from real transcripts in Phase 5.
- **Equation source (`FR-5.8`):** The tutor intentionally does not speak equations, and pdf.js text extraction of math is unreliable, so neither the transcript nor `pageExcerpt` is a trustworthy source of LaTeX. When `turnInvolvesMath` (math symbols/keywords in page text or transcript, or page flagged equation-heavy by a low letters-to-symbols ratio), the Scribe request includes the cached page snapshot JPEG and is instructed to transcribe equations from the image.
- **V1 Implementations:**
  1. `MockScribeProvider`: Returns a fixed set of sample Markdown + LaTeX cards demonstrating RTL/LTR Urdu + English rendering.
  2. `GeminiFlashLiteScribe`: Calls Gemini Flash-Lite REST endpoint (multimodal when an image is attached) with JSON structured output mode: returns `{ should_record, title, category, markdown_body }` (`category`: `equation` | `takeaway` | `definition` | `comparison` | `exam_tip`). Also provides `compactSessionSummary(history)` for `FR-6.3`.

### 3.9 `StorageService`
- **IndexedDB Database (`papervoice_db`, v1):**
  - `documents` — metadata, fingerprint, page count, last viewed page, scanned warning flag, timestamps.
  - `page_indexes` — serialized per-page text array, `DocumentMap`, BM25 term stats.
  - `whiteboard_cards` — persisted structured cards indexed by `documentId` + `createdAt`.
  - `transcripts` — optional raw turn log indexed by `documentId` + `createdAt`.
- **`localStorage`:** `papervoice_settings` (language config, idle timeout, compaction limit, image policy, scribe toggle, theme) and `papervoice_api_key` (plain local key with warning banner and clear button).
- **Markdown Export:** Compiles all (or pinned) `WhiteboardCard`s for the active PDF grouped or annotated by page number into a clean downloadable `<pdf-name>-notes.md` file.

### 3.10 `UsageMeter`
Pure client-side estimator aggregating per-session and lifetime counters:
- `userAudioSeconds`, `assistantAudioSeconds`, `turns`, `imagesSent`, `lookupCalls`, `scribeCalls`, `scribeTokensIn/Out`.
- **Token source:** Prefers provider-reported usage metadata (`onUsage`) for both Live and Scribe calls, which correctly counts session history re-billed on every turn. Falls back to duration-based estimates only when metadata is absent (e.g., Mock mode).
- Applies pricing constants from a single editable `pricing.ts` table (with a `lastVerified` date shown in the meter tooltip) purely as a **visual cost-awareness indicator** labeled *"Estimated (Paid Tier)"*.

---

## 4. Key Runtime Flows

### 4.1 Flow A: Load & Index PDF (First Time vs. Cached)
```mermaid
sequenceDiagram
    actor U as Student
    participant UI as PdfViewerPane
    participant DB as IndexedDB
    participant WK as IndexWorker

    U->>UI: Drop / select handout.pdf
    UI->>UI: Compute fast fingerprint
    UI->>DB: Lookup cached index by fingerprint
    alt Cache hit
        DB-->>UI: DocumentRecord + Map + Index + WhiteboardCards
        UI->>UI: Jump to lastPage (near-instant)
    else First time
        UI->>WK: INDEX_PDF(arrayBuffer)
        UI-->>U: Render page 1 immediately
        loop Background chunks
            WK-->>UI: Progress (done/total)
        end
        WK-->>UI: Full text + Map + BM25 index + scannedFlag
        UI->>DB: Persist DocumentRecord + Index
    end
```

### 4.2 Flow B: Push-to-Talk Turn + Smart Image Dedupe + Look-up + Async Scribe
```mermaid
sequenceDiagram
    actor U as Student
    participant VSM as VoiceSessionManager
    participant ORCH as ContextOrchestrator
    participant WK as IndexWorker
    participant GL as Gemini Live WS
    participant SC as Flash-Lite Scribe
    participant WB as WhiteboardPane

    U->>VSM: Hold Space (page 14)
    opt Was SLEEPING
        VSM->>GL: Connect + Setup (system prompt + Map + rollingRecap + tools)
    end
    VSM->>ORCH: buildWindowContext(page 14)
    ORCH-->>VSM: textWindow? (only if page changed) + image? (only if hash not yet sent)
    VSM->>GL: startUserTurn() + page context + stream 16kHz PCM frames
    U->>VSM: Release Space
    VSM->>GL: endUserTurn()
    opt Cross-page reference
        GL-->>VSM: ToolCall lookup_pages("deadlock theorem")
        VSM->>WK: SEARCH_PAGES("deadlock theorem")
        WK-->>VSM: Top snippets (e.g., p. 5, p. 11)
        VSM->>GL: ToolResult(snippets)
        VSM-->>UI: Show badge "Checked p. 5"
    end
    GL-->>VSM: Streaming 24kHz audio + transcripts
    VSM-->>U: Play audio live
    GL-->>VSM: TurnComplete
    VSM->>VSM: Reset Idle Timer (90s)
    VSM->>SC: Async gate & summarize (turn transcript + page 14 excerpt + page image if math)
    alt Substantive turn
        SC-->>WB: Structured card (Markdown + LaTeX + p. 14)
        WB->>DB: Persist card
    else Small talk / trivial
        SC-->>VSM: skipped (0 tokens)
    end
```

---

## 5. Conceptual Data Contracts

*(Language-agnostic field definitions to implement as TypeScript interfaces when coding begins.)*

- **`DocumentRecord`:** `id` (fingerprint), `fileName`, `pageCount`, `lastPage`, `isLikelyScanned`, `createdAt`, `lastOpenedAt`.
- **`DocumentMap`:** `source` (`outline` | `heuristic`), `entries[]` (`title`, `pageNumber`, `level`).
- **`PageIndexEntry`:** `pageNumber`, `text`, `charCount`.
- **`WhiteboardCard`:** `id`, `documentId`, `pageNumber`, `category` (`equation` | `takeaway` | `definition` | `comparison` | `exam_tip`), `title`, `markdownBody`, `pinned`, `createdAt`.
- **`TranscriptEntry`:** `id`, `documentId`, `pageNumber`, `role` (`user` | `assistant`), `text`, `lookupPages[]`, `createdAt`.
- **`TutorSettings`:** `mode` (`mock` | `gemini`), `nativeLanguage`, `techLanguage`, `customStyleHint`, `idleTimeoutSeconds` (default `90`, max `110`), `compactionTurnLimit` (default `20`), `imagePolicy` (`auto` | `always` | `text-only`), `scribeEnabled` (`true`), `pttMode` (`hybrid` | `hold` | `toggle`).
- **`SessionSnapshot`:** `rollingRecap`, `sentImageHashes` (Set), `lastSentWindowPage`, `resumeHandle?`, `turnCount`, `activeAudioSeconds`, `needsSoftReset`.
- **`UsageStats`:** `userAudioSeconds`, `assistantAudioSeconds`, `turns`, `imagesSent`, `lookupCalls`, `scribeCalls`, `scribeTokensIn`, `scribeTokensOut`, `estimatedCostUsd`.

---

## 6. Prompt & Output Contracts

### 6.1 Voice Tutor System Prompt Rules
- Role: Concise, encouraging university exam tutor speaking in `{nativeLanguage}` while keeping technical terms, symbols, theorem names, and code identifiers in `{techLanguage}` verbatim (natural code-switching).
- Always ground answers in the handout's Window or call `lookup_pages` / `get_page` before guessing about earlier/later sections.
- Mention exact page numbers when pulling from another page.
- Never read long equations symbol-by-symbol; explain the *meaning and intuition* aloud and trust the Virtual Whiteboard to display the exact LaTeX.
- Keep spoken turns crisp (typically 20–45 seconds) so the student can steer or barge in quickly.

### 6.2 Whiteboard Scribe Prompt Rules
- Input: `{ userText, assistantText, pageNumber, pageExcerpt, pageImage?, nativeLanguage, techLanguage }`.
- When `pageImage` is present, transcribe any equation the explanation refers to **from the image**, not from `pageExcerpt`; never invent an equation that does not appear on the page or in the transcript.
- Strict JSON output: `{ should_record: boolean, category?, title?, markdown_body? }`.
- Set `should_record: false` for greetings, confirmations, or repetitions with no new exam value.
- Format equations using standard LaTeX (`$...$` / `$$...$$`), preserve `{techLanguage}` identifiers in backticks or plain English, write brief bullet explanations in `{nativeLanguage}` or clean Roman-script/native script matching user preference.
- Target brevity: 2–5 high-yield bullets or 1 equation + 1–2 line meaning.

---

## 7. Guardrails & Edge-Case Handling

| Scenario | Handling Strategy |
| :--- | :--- |
| **User reads silently > 90 s** | Idle timer fires in `IDLE_READY` → disconnects live WebSocket → transitions to `SLEEPING`. Zero ongoing billing. (Server would otherwise close at 120 s of client silence.) |
| **Long cram session (> 20 turns)** | ContextOrchestrator generates concise `rollingRecap`, flags `needsSoftReset`, starts fresh WebSocket next turn with recap injected. |
| **Follow-up on same page** | `contentHash ∈ sentImageHashes` → image omitted; Window text omitted (page unchanged). User can force resend with one button click. |
| **PTT pressed while Sleeping** | Mic audio buffered into pre-roll during `CONNECTING`, flushed on socket ready — first words are not lost. |
| **Server `GoAway` / session limit approaching** | Store latest resume handle; reconnect via resumption in `IDLE_READY` before the limit, or fall back to recap if resumption fails. |
| **Microphone unavailable** | Typed-question input in the PTT dock routes through the same context + Scribe pipeline (`FR-3.7`). |
| **Scanned / image-only PDF** | `isLikelyScanned` triggers banner warning; current-page image snapshot still works visually for active page Q&A. |
| **API `429` / Quota / Network drop** | Exponential backoff (max 2 retries on transient WS drop), clear toast with actionable hint (e.g., switch to Mock mode or wait for rate limit), never loses whiteboard notes. |
| **Mic denied / missing device** | Clean error banner with instructions; PDF viewer, Map, and existing notes remain fully usable. |
| **Browser autoplay block** | `AudioContext.resume()` triggered explicitly inside the user's PTT gesture handler. |
| **Mixed RTL (Urdu) + LTR (Math/English)** | Card containers use `dir="auto"`; inline math (`.katex`) and `<code>` explicitly enforce `direction: ltr; unicode-bidi: isolate;`. |
| **Accidental `Space` while typing** | Global PTT hotkey listener ignores events when target is `input`, `textarea`, `select`, or `contentEditable`. |
| **`Space` scrolls viewer / key auto-repeat** | `preventDefault()` on PTT `Space`; `event.repeat` keydowns ignored so tap-vs-hold timing stays correct. |
| **Page refresh mid-study** | IndexedDB restores last page, full index, Map, whiteboard cards, and transcript immediately. |

---

## 8. Security, Privacy & Future Evolution Path

- **V1 (Personal-First Local Mode):**
  - PDF bytes stay strictly in browser memory; only active context snippets/snapshots and voice audio hit the configured AI API.
  - API key stored only in `localStorage` with clear UI warning and one-click erase.
  - Privacy note highlights Google AI Studio free-tier terms (inputs may be used to improve models) vs. paid-tier privacy.
- **V1.1 (Public BYOK):** Add guided 3-step setup modal + alternate provider adapters (e.g., OpenAI Realtime `mini`) implementing `VoiceProvider`.
- **V2 (Freemium / Hosted):** Deploy a single stateless serverless endpoint (`/api/ephemeral-token`) that mints short-lived Gemini Live tokens (`auth_tokens`) and proxies Scribe calls with per-user rate limits. `GeminiLiveProvider` switches from `?key=` to `?access_token=` — **no UI, PDF, Audio, or Whiteboard refactoring required.**

---

## 9. Proposed Repository Structure

When implementation begins (in this repository; the existing `srs.md` / `sdd.md` move into `docs/`):

```text
papervoice/
├── docs/
│   ├── srs.md
│   └── sdd.md
├── spike/
│   └── live-urdu-spike.html            # Phase 0 throwaway (not shipped)
├── public/
│   └── audio/
│       └── pcm-capture-processor.js    # AudioWorklet for 16kHz PCM capture
├── src/
│   ├── app/                            # AppShell, layout, global shortcuts
│   ├── components/
│   │   ├── TopBar.tsx
│   │   ├── PdfViewerPane.tsx
│   │   ├── MapDrawer.tsx
│   │   ├── PttFloatingDock.tsx
│   │   ├── WhiteboardPane.tsx
│   │   ├── UsageMeter.tsx
│   │   └── SettingsModal.tsx
│   ├── services/
│   │   ├── pdf/                        # pdfService, snapshot encoder, scanned detector
│   │   ├── index/                      # indexWorker, bm25 search, map builder
│   │   ├── audio/                      # audioPipeline, barge-in playback queue
│   │   ├── context/                    # contextOrchestrator, compaction
│   │   ├── session/                    # voiceSessionManager state machine, idle timer
│   │   ├── providers/
│   │   │   ├── types.ts                # VoiceProvider & ScribeProvider interfaces
│   │   │   ├── mockVoiceProvider.ts
│   │   │   ├── mockScribeProvider.ts
│   │   │   ├── geminiLiveProvider.ts
│   │   │   └── geminiFlashLiteScribe.ts
│   │   ├── storage/                    # IndexedDB wrapper, settings, markdown export
│   │   └── usage/                      # usageMeter, pricing.ts (editable, dated)
│   ├── types/                          # Domain contracts from Section 5
│   └── main.tsx
├── index.html
├── package.json
└── vite.config.ts
```

---

## 10. Phased Implementation Plan

0. **Phase 0 — Feasibility Spike (1–2 days, throwaway):** A single HTML file with a free-tier AI Studio key that opens a Gemini Live session with **manual activity detection**, sends one handout page image + Window text, records a spoken Urdu + English question, and plays back the answer. Measure and record:
   - Code-switching quality: Urdu fluency, pronunciation of English CS/Math terms (Risk #2).
   - Latency from PTT release to first audio.
   - Browser `?key=` WebSocket auth works (Risk #3).
   - Tool call round-trip with a stub `lookup_pages`.
   - Session duration limits with images attached; availability of context compression + session resumption.
   - Urdu input/output transcription script (Urdu vs. Roman) and quality.
   - Flash-Lite transcription of an equation from a page image vs. from pdf.js text.
   - Whether a Live-model `write_whiteboard` tool call is viable vs. the separate Scribe.
   **Go/No-go:** if Urdu quality or latency is unacceptable, try the fallback provider in the same spike before building Phases 1–4 around Gemini.
1. **Phase 1 — Foundation & PDF Workspace:** Project scaffold, TopBar/3-pane layout, `pdfjs-dist` viewer, fast fingerprint, IndexedDB cache, `IndexWorker` (text extraction + Map + BM25 search), scanned PDF warning.
2. **Phase 2 — Virtual Whiteboard & Persistence:** Card UI, KaTeX + Markdown + RTL/LTR isolation (test Nastaliq + inline math on day one of this phase — Risk #4), pinned/delete/clear, collapsed transcript tab, Markdown `.md` export, Settings drawer, Usage Meter.
3. **Phase 3 — Audio Pipeline & State Machine:** `AudioWorklet` capture with pre-roll buffer, 24 kHz playback queue with `< 100 ms` barge-in, pure-reducer `VoiceSessionManager` state machine with unit tests for every edge, hold/tap `Space` PTT, idle auto-disconnect, typed-question fallback. Minimal scripted `MockVoiceProvider` + `MockScribeProvider` only as needed to drive the UI and tests.
4. **Phase 4 — Live Provider Integration:** Wire `GeminiLiveProvider` + `GeminiFlashLiteScribe` using the findings from Phase 0, tool calling (`lookup_pages`, `get_page`), image + text dedupe, native compression/resumption with recap fallback, usage metadata into the meter, image-attached Scribe for math turns.
5. **Phase 5 — Real-World Ear Test & Hardening:** Test with real STEM and theory handouts in Urdu + English code-switching; tune tutor prompt, image max dimension, idle timeout, and scribe gating heuristic (including bilingual trivial-pattern list); verify all SRS Section 6 acceptance criteria.

### 10.1 Testing Strategy
- **Unit (Vitest):** State-machine reducer (every transition incl. global Sleep and socket-drop edges), `shouldSendImage` / Window text dedupe, `shouldInvokeScribe` gating (both scripts), BM25 ranking & snippet extraction, Map builder heuristics, Markdown export, pricing estimator.
- **Integration (Mock providers):** Full PTT turn → tool call → Scribe card → persistence → export, with fake timers for idle/compaction thresholds.
- **Manual / ear tests:** Real-provider checklist mapped 1:1 to SRS Section 6 acceptance criteria, run at end of Phase 4 and Phase 5.

---

## 11. Key Open Risks (Pre-Implementation Verification)

*All risks below are to be retired or confirmed in Phase 0, not Phase 4.*

1. **Gemini Live Model IDs & Free-Tier Availability:** Verify the exact current model name(s) (including native-audio vs. half-cascade variants — native audio may handle Urdu prosody better), WebSocket `BidiGenerateContent` payload format, and free-tier rate limits on Google AI Studio.
2. **Urdu + English Code-Switching Quality:** First live test with an API key must validate accent, pronunciation of CS/Math English jargon, and response latency — keep `VoiceProvider` clean in case OpenAI Realtime `mini` is needed as a comparison/fallback.
3. **Browser `BidiGenerateContent` Auth:** Verify direct `?key=` browser WebSocket connection works cleanly for local V1 self-use; document ephemeral-token relay as the required step before public deployment.
4. **Nastaliq/RTL Rendering Alongside Math:** Test KaTeX inline math surrounded by Urdu text early in Phase 2 to prevent ugly bidirectional reordering bugs.
5. **Session Duration Limits:** Live sessions are capped (more strictly when image/video input is involved). Confirm limits and whether discrete page images count toward the stricter cap; size compaction thresholds and `GoAway` handling accordingly.
6. **Equation Fidelity on the Whiteboard:** Confirm Flash-Lite reliably transcribes equations from a ~1280px page snapshot; if not, raise snapshot resolution for math pages or move equation capture to the Live model via a tool call.
7. **Urdu Transcription Script & Quality:** Output/input transcriptions may mix Urdu script and Roman Urdu or mis-transcribe technical terms, affecting the transcript tab, Scribe input, and trivial-turn gating.
