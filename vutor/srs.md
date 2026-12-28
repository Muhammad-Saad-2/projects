# Software Requirements Specification (SRS)

**Project Working Title:** StudyVoice (Browser-First Voice Study Tutor)  
**Version:** 1.1 (Revised Draft — post design review)  
**Status:** Pre-Implementation  
**Scope:** V1 MVP (Personal-first, architected for future public BYOK / freemium expansion)

---

## 1. Introduction

### 1.1 Purpose
This document defines the functional, non-functional, interface, and quality requirements for **StudyVoice**, a browser-first web application that acts as a real-time, code-switching voice tutor alongside university PDF handouts (STEM and theory/text-based). It serves as the contract for design ([sdd.md](./sdd.md)) and subsequent implementation.

### 1.2 Product Vision
University students studying dense English handouts often learn faster when they can talk through concepts in their native language mixed naturally with English technical terms (code-switching, e.g., spoken Urdu + English terms like *eigenvalue*, *deadlock*, or *amortization*). StudyVoice lets a student open a PDF, read normally at zero API cost, hold a key or button to ask questions aloud, receive fast spoken explanations, and simultaneously accumulate crisp, structured study notes and equations on a **Virtual Whiteboard** side panel for exam revision.

### 1.3 Scope
- **In Scope (V1 MVP):**
  - Built-in PDF viewer supporting single documents up to 400 pages (500 pages stretch max).
  - Generic document support (STEM slides/equations/diagrams and dense theoretical text).
  - Local **Map + Window + Look-up** context retrieval (no cloud vector DB).
  - Push-to-talk (tap/hold + keyboard shortcut) with manual barge-in and master Sleep/Pause toggle.
  - Language-agnostic code-switching tutor configuration (native language + technical term language).
  - **Virtual Whiteboard** collapsible side panel (LaTeX equations, bullet takeaways, definitions, tables) with optional collapsed raw transcript drawer.
  - Cost & context guardrails (smart image deduplication, idle auto-disconnect, session compaction, cheap/gated whiteboard scribe, local usage meter).
  - Local browser persistence per PDF + Markdown export.
  - Pluggable provider layer with a lightweight **Mock/Demo mode** (for UI development and automated tests without an API key) and **Gemini Live + Gemini Flash-Lite** as the initial real provider.
  - Typed-question fallback when no microphone is available.
- **Out of Scope (Deferred to V1.1+):**
  - Drag-box region snipping for specific diagrams/equations.
  - Multiple PDFs / full-semester cross-document RAG.
  - Prebuilt study mode presets (*Cram / Deep / Quiz Me* selector).
  - User accounts, billing, freemium quotas, hosted PDF storage, and backend ephemeral-token relay.
  - Public BYOK onboarding wizard.
  - Native desktop/mobile apps and OS-level screen watching.

### 1.4 Target Users
- **Primary User (V1):** Individual university student (creator) studying exam handouts on a laptop/desktop browser.
- **Future Users (V2+):** General students using any native language + English (or source-language) technical terms via BYOK or freemium.

### 1.5 Definitions & Acronyms
| Term | Meaning |
| :--- | :--- |
| **PTT** | Push-to-Talk (tap/hold button or `Space` key to open the mic). |
| **Code-Switching** | Naturally blending a native language with technical terms from the handout's language (e.g., Urdu + English). |
| **Map** | Lightweight structural overview of the PDF (TOC/outline or extracted headings with page numbers). |
| **Window** | Active context around the currently viewed page (current page text, ±1–2 adjacent pages, and an on-demand page image snapshot). |
| **Look-up** | Fast local in-browser keyword search & exact page fetch callable by the tutor when referenced pages lie outside the Window. |
| **Virtual Whiteboard** | Structured side panel storing crisp equations, bullets, and definitions instead of raw voice transcripts. |
| **Scribe** | Cheap, separate text model step that distills meaningful spoken turns into Virtual Whiteboard notes. |
| **BYOK** | Bring Your Own Key (user supplies their own AI provider API key). |
| **Barge-In** | Interrupting active tutor speech immediately when the user presses Talk. |

---

## 2. Overall Description

### 2.1 Product Perspective
StudyVoice is a standalone, **browser-first, local-first Single Page Application (SPA)**. All PDF parsing, rendering, indexing, search, whiteboard storage, and usage tracking run inside the user's browser. In V1, no custom backend server is required; external communication occurs strictly between the browser and the configured AI provider APIs when the user actively initiates a voice turn or scribe note.

### 2.2 Operating Environment
- Modern desktop web browsers (latest Chrome, Edge, Firefox, Safari) with Web Audio API, `AudioWorklet`, WebSockets, Web Workers, and IndexedDB support.
- Responsive degradation for tablet/narrow viewports (collapsible whiteboard drawer).
- Requires microphone access for real-time voice turns (graceful text/mock fallback if unavailable).

### 2.3 Constraints
1. **No Required Backend (V1):** Must run locally/statically without user accounts, server databases, or cloud file storage.
2. **Cost Sensitivity:** Must minimize wasted tokens during silent reading, idle pauses, follow-up questions on the same page, and trivial spoken turns.
3. **Provider Interchangeability:** Voice and Scribe integrations must sit behind clean adapter interfaces so providers (or a future backend ephemeral-token relay) can be swapped without modifying core UI or PDF logic.
4. **No Hardcoded Single Language:** While Urdu + English is the initial test profile, prompts, settings, and text direction (`RTL`/`LTR`) must remain generic.
5. **Single Key Simplicity (Initial Provider):** Initial real provider targets a single API key covering both live voice (Gemini Live API) and cheap whiteboard notes (Gemini Flash-Lite).

### 2.4 Assumptions & Dependencies
- Users open digital/searchable PDFs primarily; scanned image-only PDFs are supported visually via page image snapshots with a clear warning that full-text Look-up is limited without OCR.
- Users supply their own API key when running live mode; Mock mode allows full non-AI development and UX validation prior to acquiring a key.
- Google AI Studio free tier offers a \$0 testing option (rate-limited; free-tier inputs may be used by Google to improve models), while paid tier provides higher limits and privacy guarantees.

---

## 3. Functional Requirements

Priorities follow MoSCoW: **Must** (required for V1), **Should** (high-value V1), **Could** (nice-to-have if low effort).

### 3.1 Document Ingestion & PDF Viewer (`FR-1`)
- **FR-1.1 (Must):** Allow users to load a local PDF file (up to 400 pages target, 500 pages max) via file picker or drag-and-drop without uploading the file to any server.
- **FR-1.2 (Must):** Render PDF pages cleanly in a built-in viewer supporting page navigation (previous/next, direct page number input, keyboard arrows), zoom controls, and smooth scrolling/jumping.
- **FR-1.3 (Must):** Persist and restore the last viewed page per PDF across browser refreshes.
- **FR-1.4 (Should):** Display a clear warning banner if a PDF exceeds 500 pages (soft cap warning) or appears scanned/image-only (low extracted text ratio).
- **FR-1.5 (Should):** Provide a collapsible PDF outline/TOC jump drawer derived from the Map.
- **FR-1.6 (Could):** Capture selected text on the current page and optionally include it as highlighted focus context on the next PTT turn.

### 3.2 Context Engine: Map + Window + Look-up (`FR-2`)
- **FR-2.1 (Must):** Extract text from every PDF page locally in a background Web Worker without blocking the UI thread, displaying indexing progress.
- **FR-2.2 (Must):** Cache the extracted page text, Map, and search index in IndexedDB keyed by a fast document fingerprint so reopening a previously studied PDF is near-instant.
- **FR-2.3 (Must — Map):** Build a compact document **Map** using embedded PDF bookmarks/outline when present, falling back to lightweight heading/first-line heuristics when absent.
- **FR-2.4 (Must — Window):** Assemble active turn context consisting of the current page number, current page text, bounded excerpts of ±1–2 neighboring pages, and (when eligible per `FR-6.1`) a compressed visual snapshot image of the current page.
- **FR-2.5 (Must — Look-up):** Expose a fast local search tool (`lookup_pages`) and exact page fetcher (`get_page`) that the voice tutor can invoke on demand to answer cross-page questions anywhere in the PDF.
- **FR-2.6 (Should):** Visually indicate in the UI when the tutor fetches another page via Look-up (e.g., subtle badge: *"Checked p. 14"* with one-click jump).

### 3.3 Voice Session & Push-to-Talk Controls (`FR-3`)
- **FR-3.1 (Must):** Provide an explicit **Sleep / Active** master toggle so the user can completely disable the live connection while reading silently or stepping away.
- **FR-3.2 (Must):** Provide **Push-to-Talk** via both an on-screen button (supporting hold-to-talk and tap-to-toggle modes) and the `Space` keyboard shortcut (disabled when focus is inside text inputs; suppresses the browser's default Space-to-scroll and ignores key auto-repeat).
- **FR-3.2a (Must — No Lost Speech):** Speech captured while the live session is still connecting (e.g., first question after Sleep) shall be buffered locally and delivered once the connection is ready, not dropped.
- **FR-3.3 (Must — Barge-In):** Pressing PTT while the tutor is speaking shall immediately halt audio playback, cancel/interrupt the active response, and switch to listening.
- **FR-3.4 (Must):** Clearly display the current session state at all times: `Sleeping`, `Idle (Ready)`, `Connecting`, `Listening`, `Thinking`, `Speaking`, `Reconnecting`, or `Error`.
- **FR-3.5 (Must):** Handle microphone permission denial, missing audio devices, and browser autoplay restrictions with clear, actionable user messages.
- **FR-3.6 (Should):** Show a subtle live audio-level indicator during listening and speaking.
- **FR-3.7 (Should — Text Fallback):** Provide a typed-question input that uses the same context, Look-up, and Whiteboard pipeline when the microphone is unavailable or denied (tutor still answers in audio unless muted).

### 3.4 Code-Switching Tutoring & Language Settings (`FR-4`)
- **FR-4.1 (Must):** Allow configuring **Native Explanation Language** (e.g., Urdu, Hindi, Arabic, Spanish, English) and **Technical Term Language** (default: English), plus an optional short free-text preference (e.g., *"keep answers exam-focused and concise"*).
- **FR-4.2 (Must):** Instruct the tutor to speak naturally using code-switching (native grammar + handout's technical terminology verbatim) rather than forcing awkward literal translations of technical terms.
- **FR-4.3 (Must):** Instruct the tutor to reference exact page numbers when citing material and avoid reading long equations symbol-by-symbol when they belong on the Virtual Whiteboard.

### 3.5 Virtual Whiteboard Side Panel (`FR-5`)
- **FR-5.1 (Must):** Provide a collapsible side panel dedicated to the **Virtual Whiteboard**, separate from raw voice transcripts.
- **FR-5.2 (Must):** Render structured whiteboard cards containing:
  - Card title/topic and source **page number link** (clicking jumps the PDF viewer to that page).
  - Clean Markdown formatting (concise bullet takeaways, definitions, comparison tables).
  - Rendered **LaTeX math** (inline and display blocks via KaTeX).
  - Proper mixed-direction (`dir="auto"`) rendering so Urdu/Arabic/RTL phrases and English/LTR math/code stay visually clean.
- **FR-5.3 (Must):** Provide a separate, collapsed-by-default **Raw Transcript** view/tab inside the panel for reference without cluttering the whiteboard.
- **FR-5.4 (Must):** Automatically persist all whiteboard cards and transcripts locally per PDF in IndexedDB.
- **FR-5.5 (Must):** Allow users to **pin**, **delete**, or **clear** individual/all whiteboard cards (preserving pinned items on "Clear unpinned").
- **FR-5.6 (Must):** Support one-click **Export to Markdown (`.md`)** of the PDF's Virtual Whiteboard notes.
- **FR-5.7 (Should):** Allow users to toggle the Whiteboard Scribe on/off independently (e.g., if they only want voice).
- **FR-5.8 (Must — Equation Source of Truth):** Because the tutor deliberately does not read equations aloud and PDF-extracted text mangles math, the Scribe shall receive the current page snapshot image whenever the turn involves math (math markers in the page text, transcript, or an equation-heavy page) so LaTeX cards are transcribed from what the student actually sees.

### 3.6 Cost & Context Guardrails (`FR-6`)
- **FR-6.1 (Must — Smart Image Dedupe):** Send a page snapshot image **only** when the user asks a question on a page whose image has not yet been sent in the current live session (or when the user manually clicks *"Re-send page image"*). Follow-up questions on the same page — including returning to a page visited earlier in the same session (p14 → p15 → p14) — reuse context without re-sending identical image payloads.
- **FR-6.1a (Must — Window Text Dedupe):** Page Window text shall likewise be sent only when the active page changes (or a new session starts), not on every turn, since prior turns are re-billed as session history.
- **FR-6.2 (Must — Idle Auto-Disconnect):** Automatically disconnect the live voice WebSocket and transition to `Sleeping` after a configurable period of inactivity (default: **90 seconds**, kept below the provider's own server-side idle close — 120 s for Gemini Live), displaying a non-intrusive notice. Next PTT press wakes and resumes seamlessly with prior context summary.
- **FR-6.3 (Must — Session Compaction / Soft Reset):** Track turn count and estimated active session context; when crossing a configurable threshold (default: **20 turns** or **~15 minutes** active, and always below the provider's maximum session duration), generate a concise rolling recap and open a fresh live session on the next idle gap to prevent runaway turn-by-turn history re-billing. Where the provider offers native context-window compression or session resumption, prefer it and keep the custom recap as the fallback / cross-session memory.
- **FR-6.4 (Must — Gated Cheap Scribe):** Invoke the Scribe model **only** after a turn completes with substantive content; skip trivial acknowledgements/small talk (e.g., short greetings, *"ok"*, *"got it"*).
- **FR-6.5 (Must — Local Usage Meter):** Display a compact, non-intrusive session meter tracking active user/tutor audio duration, turns, page images sent, Look-up calls, Scribe calls, and an *estimated* paid-tier cost (with a clear *"estimate only"* label). Token counts shall come from provider-reported usage metadata when available (which includes re-billed session history), falling back to duration-based estimates otherwise.
- **FR-6.6 (Should — Image Sizing Cap):** Downscale and JPEG-compress page snapshots to a readable maximum dimension (e.g., ~1280px–1568px long edge) so formulas remain crisp without wasting vision tokens.

### 3.7 Configuration, Modes & Key Management (`FR-7`)
- **FR-7.1 (Must):** Provide a Settings drawer allowing users to choose between **Mock/Demo Mode** (no API key required) and **Gemini Live Mode** (requires API key).
- **FR-7.2 (Must):** Store the user's API key strictly in local browser storage (`localStorage`), masked in the UI, with a one-click Clear Key button and zero transmission to any non-provider host.
- **FR-7.3 (Must):** Display a clear note regarding API key security (personal/local browser use) and free-tier data privacy (Google may review/use free-tier inputs for model improvement).
- **FR-7.4 (Should):** Provide configurable idle timeout, compaction turn limit, and image-sending policy (*Auto / Always / Text-only*).

---

## 4. Non-Functional Requirements

| ID | Category | Requirement |
| :--- | :--- | :--- |
| **NFR-1** | **Responsiveness** | PDF indexing and search must run off the main UI thread. UI interactions remain responsive while indexing a 400-page PDF. |
| **NFR-2** | **Search Speed** | Local Look-up search across a 500-page indexed PDF shall return ranked results in `< 50 ms` on typical laptop hardware. |
| **NFR-3** | **Barge-In Latency** | Stopping active audio playback upon pressing PTT shall complete in `< 100 ms` locally. |
| **NFR-4** | **Page Rendering** | Switching between already-visited/buffered PDF pages shall render in `< 300 ms`. |
| **NFR-5** | **Cost Efficiency** | Silent reading and Sleep mode shall consume **0 API tokens and 0 connected live seconds**. Paid-tier Scribe cost target is `< \$0.001` per whiteboard note. |
| **NFR-6** | **Privacy** | Full PDF binaries never leave the user's browser. Only active Window text, optional compressed current-page snapshot, Look-up snippets, and spoken audio are transmitted to the chosen AI provider. |
| **NFR-7** | **Reliability** | Network disconnects, WebSocket drops, API rate limits (`429`), and quota errors must surface clearly and never crash the app or erase whiteboard notes. |
| **NFR-8** | **Typography & RTL** | Mixed-script output (e.g., Urdu Nastaliq/Arabic script alongside English technical identifiers and LaTeX math) must remain legible without broken alignment or overlapping lines. |
| **NFR-9** | **Maintainability** | External AI provider APIs must be isolated behind TypeScript adapter interfaces so future BYOK multi-provider or freemium backend relay requires no UI rewrite. |
| **NFR-10** | **Accessibility** | Core study loop (turn pages, sleep toggle, hold/tap PTT, toggle whiteboard) must be operable via keyboard with visible focus states and high-contrast status indicators. |
| **NFR-11** | **Testability** | Session state machine, image/text dedupe, Scribe gating, BM25 search, and Markdown export must be pure/injectable logic covered by automated unit tests runnable without an API key or microphone. |

---

## 5. External Interface Requirements

### 5.1 User Interface Layout
- **Top Bar:** App title, open PDF button/filename, page navigator (`< 14 / 120 >`), Map/TOC toggle, compact Usage Meter pill, Sleep/Active toggle, Settings icon, Whiteboard collapse toggle.
- **Main Pane (Left/Center, ~60–70%):** Built-in PDF viewer + floating bottom-center PTT control bar (PTT button, live status badge, audio level indicator, *"Resend Page Image"* action, Look-up toast chip).
- **Side Pane (Right, ~30–40%, collapsible):** Virtual Whiteboard card stream + pinned filter + Export `.md` button + Clear button + collapsed **Transcript** tab.

### 5.2 Hardware Interfaces
- Microphone input via `navigator.mediaDevices.getUserMedia`.
- Speaker/headphone output via Web Audio API.

### 5.3 Software / API Interfaces
- **Gemini Live API (WebSocket):** Real-time bidirectional audio streaming, image input, text context injection, and function calling (`lookup_pages`, `get_page`). *(Model ID and endpoint parameters verified against current Google AI docs at integration time.)*
- **Gemini Flash-Lite API (REST):** Lightweight structured generation for the Virtual Whiteboard Scribe and session compaction summaries.
- **Browser Storage APIs:** IndexedDB (PDF index cache, Map, notes, transcripts, reading state) and `localStorage` (API key, settings).

---

## 6. Acceptance Criteria (V1 Release Gate)

1. **Large PDF Handling:** Loading a 300–400 page text + diagram PDF keeps UI interactive, completes local indexing, and restores near-instantly on browser refresh.
2. **Map + Window + Look-up:** Asking a question on page 40 that references a term defined on page 5 causes the tutor to invoke `lookup_pages` / `get_page`, retrieve page 5 content, answer accurately, and show the *"Checked p. 5"* indicator.
3. **Code-Switching Ear Test:** On real CS/Math and theory handout pages, asking mixed Urdu + English questions produces natural, intelligible Urdu + English spoken explanations without mangling core English technical terms.
4. **Push-to-Talk & Barge-In:** Holding/tapping `Space` starts listening; pressing it mid-answer cuts audio within 100 ms; flipping Sleep stops any active connection immediately (from any state). Speaking immediately after pressing PTT from `Sleeping` loses no words of the question.
5. **Smart Image Dedupe:** Asking 3 consecutive questions on the same page sends **1** page snapshot image and **1** Window text payload (unless manually re-sent); flipping to a visual page and asking sends **1** new image; navigating p14 → p15 → p14 within one session sends no second p14 image.
6. **Idle Auto-Sleep:** Leaving the app untouched past the idle timer automatically disconnects the session and sets status to `Sleeping`; next PTT resumes smoothly with prior context recap.
7. **Virtual Whiteboard Quality:** Substantive explanations produce clean, LaTeX-rendered, RTL/LTR-safe cards tagged with jumpable page links; equations on cards match the equations printed on the source page; trivial replies (*"okay"*, *"thanks"*) do **not** generate noisy cards; notes survive refresh and export cleanly to `.md`.
8. **Mock Mode Completeness:** Every UI flow (PDF load, indexing, PTT states, Whiteboard cards, export, usage meter) can be exercised with no API key configured; mock behavior may be canned/scripted rather than realistic.

---

## 7. V1.1 Deferred Backlog (Recorded for Future)
- Drag-box diagram / equation snipping on PDF pages.
- One-click study mode presets (*Quick Cram*, *Deep Intuition*, *Quiz Me*).
- Optional tool-call-based whiteboard note dropping directly from the Live model. *(Evaluate early — during Phase 0/4 — since it would put notes on screen at the moment the tutor says "see the whiteboard", rather than after the turn.)*
- Multi-PDF / subject workspace and cross-document search.
- Public launch polish: multi-provider BYOK setup wizard and optional stateless backend proxy minting short-lived ephemeral tokens for freemium mode.
