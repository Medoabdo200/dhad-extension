# PLAN-live-underline

This plan outlines the architecture for adding a live, non-destructive underline feature to Dhad.

## Task Breakdown
1. **`Overlay.ts` Module:** Create `src/content/Overlay.ts` to manage non-destructive underline rendering overlaying the active text input coordinate rects.
2. **Local Pre-Check (`localDict.ts`):** Generate a hardcoded dictionary map for obvious generic spelling corrections without API overhead.
3. **Heavy Debouncer (`Tracker.ts`):** Add a 2500ms timeout specifically for live-checking the text, ensuring it doesn't trigger while typing.
4. **Quota Guard (`background.ts` & `App.ts`):** Read Groq response headers to track remaining requests. Disable the live feature dynamically if remaining quota drops under 100.
5. **Toggle Implementation:** Bind feature to `chrome.storage.sync` with default state `OFF`.

## Agent Assignments
- **`project-planner`:** Analyzed requirements and built this plan without breaking existing selection batch mode.
- **`app-builder` & `frontend-specialist` (Next steps):** To implement the exact code, especially the intricate DOM coordinate calculations for React/Draft wrappers.

## 🔴 CRITICAL RULES VERIFIED
- No code was written yet.
- Plan explicitly targets V2 architecture and strictly preserves batch defaults.
- Output generated exactly as requested.

## Verification Checklist
- [ ] Overlays don't steal focus.
- [ ] Overlays handle window resize correctly.
- [ ] Quota pause engages natively below 100 limit.
