# 0.9.1 chat overflow and dictation validation

The user reported that the prompt disappeared during staged native work and scrolling could not reach it. In installed 0.9, a synthetic history with three eight-stage cards reproduced a composer bottom at **1432 px** in a **791 px** viewport. Workflow cards were outside `.messages`, which was the only scrolling area. Nonshrinking cards exhausted the parent column; root `overflow:hidden` prevented ordinary page recovery. Automatic `scrollIntoView` could additionally move hidden ancestors.

The fix uses one constrained chat scroll pane for model content/messages/activity/reviews and a nonshrinking composer outside it. Cards flow normally. Autoscroll affects that pane only and respects engineers reviewing earlier content. Short viewport styles compact the composer.

| Check | Result/scope |
| --- | --- |
| TypeScript and build | Passed; 107 tests across 24 files |
| Overflow fixture | Three eight-stage cards, long messages, busy stage activity and retained draft. Composer/Stop completely visible at 1100×720, 800×600, 520×600, and 1100×720 with 150%/200% zoom. Main pane had positive scroll area; app shell did not scroll |
| Reading and interaction | Earlier scroll position retained after message updates; expanded commands and final Continue remained reachable; model-focus/conversation switching retained the draft; busy Enter did not send |
| Voice button UI | Real renderer/preload with mocked launch handler confirmed prompt focus, retained text, helper routing and friendly shortcut fallback. No AI prompt or CAD write was dispatched |
| Voice service | Fixed helper/arguments, hidden execution, timeout, invalid handles, unsupported platform, lost focus, simultaneous/repeated click rejection and helper errors passed |
| Windows helper | Actual PowerShell/C# compile and native INPUT ABI size validation passed with `-ValidateOnly`; no keys or microphone recording were started |
| Retained desktop flows | Stage approval/Continue/changes, keyboard/IME/activity, and workbench/table/XLSX/ZIP/question fixtures passed |

`scripts/smoke-chat-overflow.mjs` supports source or `CAD_COPILOT_PACKAGED_EXE` and isolated test data. Synthetic screenshots/reports stay ignored under `artifacts/`. The prior native stage qualification is retained; this patch does not change CAD modelling.

The **Dictate** button delegates to Windows voice typing. It does not expose a Web Speech API implementation or a provider audio endpoint, and it does not claim to observe a listening state. Windows controls microphone access, internet, installed input language and online speech recognition. Spoken-audio accuracy was not live qualified or recorded during testing. [Microsoft documents these prerequisites and controls](https://support.microsoft.com/en-us/accessibility/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc); the helper follows the [SendInput API](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput).


Final packaged and installed `smoke-chat-overflow.mjs` runs passed all five size/zoom cases, draft/focus/read-position checks and mocked voice-launch/failure routing. Packaged stage review, keyboard/IME/activity and native helper ABI checks also passed. Installed 0.9.1 startup passed with minimal PATH and saved Codex/SOLIDWORKS readiness.

The NSIS upgrade exited zero. Installed executable, app archive and voice helper matched the final unpacked/source hashes. All six project conversations, plans/workflows, consent, prior native operation records and preferences were preserved. Five payloads remained byte-for-byte identical; the restored Test_04 target migrated its session/thread metadata and appended one cancelled read-only viewport operation when the startup test closed. No existing operation was modified and no modelling write was added. The preservation verifier admits appended read-only startup records only with explicit `--allow-startup-reads`; its default remains strict.

Installer SHA-256: `47246E06AD199CDA4001B6C1DC99D0402FC6697808B2F7C854F7494D5AF151DC`.
