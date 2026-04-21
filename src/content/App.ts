import { TypistTracker } from './Tracker';
import { DhadUI } from './UI';
import { DhadBadge } from './Badge';
import { BLOCK_TAGS, isArabicText, detectPlatform, Platform } from './Utils';
import { DhadOverlay, UnderlineIssue } from './Overlay';
import { localPreCheck } from './Dictionary';

export class DhadApp {
  private tracker: TypistTracker;
  private ui: DhadUI;
  private badge: DhadBadge;
  private activeElement: HTMLElement | null = null;
  private currentText: string = '';
  private currentContext: any = null;
  private isProcessing = false;
  private analysisCache = new Map<string, any>();
  private platform: Platform = detectPlatform();
  
  // Live Underline Feature
  private overlay: DhadOverlay;
  private liveUnderlineEnabled = false;
  private liveQuotaGuard = 1000;

  // User options (synced from Options page)
  private opts = {
    extensionEnabled: true,
    correctionLevel: 'normal' as 'strict' | 'normal' | 'light',
    tashkeelDensity: 'none' as 'none' | 'endings' | 'partial' | 'full',
    showReasons: true,
    badgePositionMemory: true,
    liveUnderline: false
  };

  constructor() {
    this.ui = new DhadUI();
    this.badge = new DhadBadge(() => this.onBadgeClick());

    this.overlay = new DhadOverlay();
    
    // Wire overlay click to UI popup
    this.overlay.onUnderlineClick = (issue, rect) => {
      // Simulate badge behavior via popup anchored to the underline
      this.ui.showErrors({ corrected_text: issue.corrected, reasons: [issue.reason || 'خطأ إملائي شائع'] }, (replacement) => {
        this.applyCorrection(replacement);
        this.overlay.clear();
      }, this.platform === 'notion', rect);
    };

    this.tracker = new TypistTracker(
      // onFocus — show badge immediately
      (el) => {
        this.activeElement = el;
        if (this.opts.extensionEnabled) {
          this.badge.show(el);
        } else {
          this.badge.hide();
        }
      },
      // onChange — debounced text store (1.5s after typing)
      (text, _fullText, el, ctx) => {
        if (this.currentText !== text) {
          this.analysisCache.delete(this.currentText);
          this.overlay.clear();
        }
        this.activeElement = el;
        this.currentText = text;
        this.currentContext = ctx;
      },
      // onLiveCheck — heavy debounced (2.5s) for live underlines
      (text, el) => this.handleLiveCheck(text, el)
    );

    this.tracker.bindEvents();
    this.bindGlobalKeys();
    this.loadOptions();
  }

  private loadOptions() {
    const defaults = {
      extensionEnabled: true,
      correctionLevel: 'normal',
      tashkeelDensity: 'none',
      showReasons: true,
      badgePositionMemory: true,
      liveUnderline: false
    };
    chrome.storage.sync.get({ options: defaults }, (data: any) => {
      Object.assign(this.opts, data.options);
      this.liveUnderlineEnabled = this.opts.liveUnderline;

      // Apply disabled state immediately on load — avoids flash on page refresh
      if (!this.opts.extensionEnabled) {
        this.badge.hide();
      }
    });
    chrome.storage.onChanged.addListener((changes: any, area: string) => {
      if (area === 'sync' && changes.options) {
        Object.assign(this.opts, changes.options.newValue);
        this.liveUnderlineEnabled = this.opts.liveUnderline;
        if (!this.opts.liveUnderline) this.overlay.clear();

        // React immediately to toggle — no need to wait for next focus event
        if (!this.opts.extensionEnabled) {
          this.badge.hide();
          this.ui.hide();
        } else if (this.activeElement) {
          this.badge.show(this.activeElement);
        }
      }
    });
  }

  private handleLiveCheck(fullText: string, activeEl: HTMLElement) {
    if (!this.liveUnderlineEnabled || this.liveQuotaGuard < 100) return;
    
    // 1. FAST LOCAL CHECK (O(1) dictionary, no network)
    const localIssues = localPreCheck(fullText);
    
    // In V1, we only highlight if there's a local match to save AI quota!
    // We can map the text offsets to DOM nodes safely.
    if (localIssues.length > 0) {
      const domIssues: UnderlineIssue[] = [];
      const walker = document.createTreeWalker(activeEl, NodeFilter.SHOW_TEXT, null);
      let currentNode = walker.nextNode();
      let currentOffset = 0;
      
      while (currentNode) {
        const nodeText = currentNode.nodeValue || '';
        const nodeLen = nodeText.length;
        
        for (const issue of localIssues) {
          // If the issue starts within this text node
          if (issue.index >= currentOffset && issue.index < currentOffset + nodeLen) {
            domIssues.push({
              original: issue.original,
              corrected: issue.corrected,
              node: currentNode,
              startOffset: issue.index - currentOffset,
              endOffset: (issue.index - currentOffset) + issue.original.length,
              reason: 'تصحيح إملائي تلقائي (محلي)'
            });
          }
        }
        
        currentOffset += nodeLen;
        currentNode = walker.nextNode();
      }
      
      if (domIssues.length > 0) {
        this.overlay.setIssues(domIssues);
      }
    }
    
    // 2. We skip Groq background call for live underlines in Phase 1 
    // to strictly preserve the "Do not break current batch mode" rule 
    // and save massive quota. Full AI correction remains on the manual Badge Click.
  }

  private bindGlobalKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.ui.hide();
    }, true);
  }

  /**
   * Badge click — THE entry point.
   *
   * Priority order for text capture:
   *   1. window.getSelection() — user highlighted specific text (works everywhere)
   *   2. currentText from tracker debounce — populated from typing/paste events
   *   3. Direct DOM read — fallback for pre-existing text in static fields
   *
   * Google Docs special: uses Clipboard API to capture real selected text.
   */
  private onBadgeClick() {
    console.log('[ض-DEBUG] onBadgeClick fired | activeElement:', this.activeElement?.tagName, this.activeElement?.className?.slice?.(0,60));
    console.log('[ض-DEBUG] platform:', this.platform, '| currentText length:', this.currentText.length, '| isProcessing:', this.isProcessing);

    if (!this.activeElement) {
      console.warn('[ض-DEBUG] ❌ activeElement is NULL — badge has no target');
      return;
    }

    // Master kill-switch from Options page
    if (!this.opts.extensionEnabled) {
      console.warn('[ض-DEBUG] Extension is disabled in options.');
      return;
    }

    // Always reset stuck processing state
    this.isProcessing = false;
    this.ui.hide();

    if (this.platform === 'google-docs') {
      console.log('[ض-DEBUG] ➡ routing to handleGoogleDocsBadgeClick');
      this.handleGoogleDocsBadgeClick();
      return;
    }

    // Priority 1: User highlighted text
    const sel = window.getSelection();
    const selectedText = sel && sel.rangeCount > 0 ? sel.toString().trim() : '';

    if (selectedText && isArabicText(selectedText)) {
      this.currentText = selectedText;
      this.currentContext = { type: 'selection', range: sel!.getRangeAt(0).cloneRange() };
      this.triggerAnalysis();
      return;
    }

    // Priority 2: Debounced text from typing
    if (this.currentText.trim()) {
      this.triggerAnalysis();
      return;
    }

    // Priority 3: Direct DOM read for pre-existing text
    const el = this.activeElement;
    let text = '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      text = (el as HTMLInputElement).value || '';
      this.currentContext = { type: 'textarea', startIdx: 0, endIdx: text.length };
    } else {
      text = el.innerText || el.textContent || '';
      this.currentContext = { type: 'contenteditable_flat' };
    }
    this.currentText = text.trim();
    this.triggerAnalysis();
  }

  /**
   * Google Docs: reads text DIRECTLY from the DOM paragraphs (.kix-paragraphrenderer).
   * Never reads from clipboard — clipboard may contain stale corrected text from prior Apply.
   */
  /**
   * Google Docs: The ONLY safe way to read text without grabbing menus/UI noise
   * is to read the user's active selection via the clipboard.
   */
  private handleGoogleDocsBadgeClick() {
    const docEditor = document.querySelector('.kix-appview-editor') as HTMLElement | null;
    if (!docEditor) return;

    // Must focus the editor for Docs to know what's selected
    docEditor.focus?.();

    // 1. Force Docs to push its canvas selection to the actual browser clipboard
    document.execCommand('copy');

    // 2. Read what was just copied
    setTimeout(async () => {
      try {
        const text = await navigator.clipboard.readText();
        console.log('[ض-DEBUG] Clipboard read length:', text.length);

        const cleanText = text.trim();
        if (!cleanText || !isArabicText(cleanText)) {
          console.warn('[ض-DEBUG] ❌ Clipboard text is empty or not Arabic');
          this.ui.hide();
          return;
        }

        this.currentText = cleanText;
        this.currentContext = { type: 'google-docs-selection' };
        console.log('[ض-DEBUG] ✅ Selection captured, triggering analysis');
        this.triggerAnalysis();
      } catch (err) {
        console.error('[ض-DEBUG] ❌ Clipboard read failed (needs permission):', err);
        // We will fail silently here instead of scanning the whole page incorrectly
        this.ui.hide();
      }
    }, 150);
  }

  private triggerAnalysis() {
    console.log('[ض-DEBUG] triggerAnalysis | isProcessing:', this.isProcessing, '| activeElement:', !!this.activeElement);
    if (this.isProcessing || !this.activeElement) {
      console.warn('[ض-DEBUG] ❌ triggerAnalysis aborted | isProcessing:', this.isProcessing, '| no activeElement:', !this.activeElement);
      return;
    }
    const textToCheck = this.currentText.trim();
    console.log('[ض-DEBUG] textToCheck length:', textToCheck.length, '| isArabic:', isArabicText(textToCheck));
    if (!textToCheck) {
      console.warn('[ض-DEBUG] ❌ textToCheck is empty');
      return;
    }

    if (!isArabicText(textToCheck)) {
      this.ui.hide();
      return;
    }

    // Cache hit — show immediately without API call
    if (this.analysisCache.has(textToCheck)) {
      this.ui.showLoading(this.activeElement);
      const cached = this.analysisCache.get(textToCheck);
      const corrected = cached.corrected_text?.trim();
      if (!corrected || textToCheck === corrected) {
        this.ui.showErrors({}, this.applyCorrection.bind(this));
      } else {
        const isCopyOnly = this.platform === 'notion';
        this.ui.showErrors(cached, this.applyCorrection.bind(this), isCopyOnly, () => this.regenerate(), this.opts.showReasons);
      }
      return;
    }

    this.isProcessing = true;
    this.ui.showLoading(this.activeElement);

    // Safety timeout: if service worker dies and callback never fires, unblock after 12s
    const safetyTimer = setTimeout(() => {
      if (this.isProcessing) {
        this.isProcessing = false;
        this.ui.hide();
      }
    }, 12000);

    try {
      chrome.runtime.sendMessage(
        {
          action: 'check_grammar',
          text: textToCheck,
          correctionLevel: this.opts.correctionLevel,
          tashkeelDensity: this.opts.tashkeelDensity
        },
        (response: any) => {
        clearTimeout(safetyTimer);
        this.isProcessing = false;
        if (chrome.runtime.lastError) { 
          console.error('[ض-DEBUG] Runtime error:', chrome.runtime.lastError.message);
          this.ui.showErrors({ is_error: true, error_message: 'حدث خطأ في الاتصال، تأكد من الإعدادات.' }, () => {});
          return; 
        }

        if (response && response.success && response.corrected) {
          if (response.corrected.quota_remaining) {
            this.liveQuotaGuard = response.corrected.quota_remaining;
          }
          this.analysisCache.set(textToCheck, response.corrected);
          const corrected = response.corrected.corrected_text?.trim();
          if (!corrected || textToCheck === corrected) {
            this.ui.showErrors({}, this.applyCorrection.bind(this));
          } else {
            const isCopyOnly = this.platform === 'notion';
            this.ui.showErrors(response.corrected, this.applyCorrection.bind(this), isCopyOnly, () => this.regenerate(), this.opts.showReasons);
          }
        } else {
          const errMsg = response?.error || 'حدث خطأ غير معروف.';
          this.ui.showErrors({ is_error: true, error_message: errMsg }, () => {});
        }
      });
    } catch {
      clearTimeout(safetyTimer);
      this.isProcessing = false;
      this.ui.hide();
    }
  }

  /** Busts the cache for the current text and re-triggers a fresh AI call. */
  private regenerate() {
    this.analysisCache.delete(this.currentText.trim());
    this.triggerAnalysis();
  }

  /**
   * Platform-aware Apply:
   * - textarea           → value splice at selection indices
   * - selection (range)  → Range replaceContents (works in ChatGPT, FB, Telegram)
   * - google-docs-sel    → clipboard write + Ctrl+V simulation (Docs handles replace)
   * - google-docs-full   → clipboard copy-only UI (user presses Ctrl+V manually)
   * - notion             → clipboard copy-only UI
   * - contenteditable    → insertText via execCommand
   */
  private applyCorrection(replacementText: string) {
    if (!this.activeElement || !this.currentContext) return;
    const originalChunk = this.currentText.trim();
    const ctx = this.currentContext;

    // ── TEXTAREA ────────────────────────────────────────────────────────────────
    if (ctx.type === 'textarea') {
      const el = this.activeElement as HTMLInputElement;
      const val = el.value;
      el.value = val.substring(0, ctx.startIdx) + replacementText + val.substring(ctx.endIdx);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      this.afterApply(originalChunk);
      return;
    }

    // ── USER SELECTION (Range-based) ─────────────────────────────────────────
    if (ctx.type === 'selection' && ctx.range) {
      try {
        ctx.range.deleteContents();
        ctx.range.insertNode(document.createTextNode(replacementText));
        const sel = window.getSelection();
        sel?.removeAllRanges();
        this.afterApply(originalChunk);
        return;
      } catch {
        // Fall through to generic insertText
      }
    }

    // ── GOOGLE DOCS — Clipboard Write + Smart Auto-Paste Fallback ─────────────
    if (ctx.type === 'google-docs-selection' || ctx.type === 'google-docs-full') {
      // 1. Always write the corrected text to the real clipboard first
      navigator.clipboard.writeText(replacementText).then(() => {
        let pasteSuccess = false;

        // 2. Try to auto-paste into the hidden iframe Docs uses for events
        const iframe = document.querySelector('.docs-texteventtarget-iframe') as HTMLIFrameElement | null;
        if (iframe && iframe.contentWindow && iframe.contentDocument) {
          iframe.contentWindow.focus();
          // execCommand returns true if successful, false if blocked by browser security
          pasteSuccess = iframe.contentDocument.execCommand('paste');
        }

        // 3. Fallback attempt: try on main document
        if (!pasteSuccess) {
          const editor = document.querySelector('.kix-appview-editor') as HTMLElement | null;
          if (editor) editor.focus();
          pasteSuccess = document.execCommand('paste');
        }

        // 4. If Google/Chrome blocked auto-paste, show the user the Ctrl+V toast
        if (!pasteSuccess) {
          console.warn('[ض-DEBUG] Auto-paste blocked by browser security. Falling back to Ctrl+V toast.');
          this.ui.showDocsPasteToast();
        } else {
          console.log('[ض-DEBUG] Auto-paste succeeded!');
        }

        this.afterApply(originalChunk);
      }).catch(err => {
        console.error('[ض-DEBUG] Clipboard write failed:', err);
        this.afterApply(originalChunk);
      });

      return;
    }

    // ── NOTION / GOOGLE DOCS (full page) — Copy button in UI ─────────────────
    if (ctx.type === 'google-docs-full' || this.platform === 'notion') return;

    // ── GENERIC CONTENTEDITABLE (ChatGPT, FB, Telegram, Gemini) ─────────────
    if (this.activeElement.isContentEditable) {
      const targetBlock = this.findBlockByText(this.activeElement, originalChunk);
      if (targetBlock) {
        const range = document.createRange();
        range.selectNodeContents(targetBlock);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand('insertText', false, replacementText);
      } else {
        this.activeElement.focus();
        document.execCommand('selectAll', false, undefined);
        document.execCommand('insertText', false, replacementText);
      }
      this.afterApply(originalChunk);
    }
  }

  private afterApply(originalChunk: string) {
    this.analysisCache.delete(originalChunk);
    this.currentText = '';
    this.currentContext = null;
  }

  private findBlockByText(editor: HTMLElement, targetText: string): HTMLElement | null {
    const walk = (node: HTMLElement): HTMLElement | null => {
      const nodeText = (node.innerText || node.textContent || '').trim();
      if (nodeText === targetText && BLOCK_TAGS.includes(node.tagName)) return node;
      for (const child of Array.from(node.children)) {
        const found = walk(child as HTMLElement);
        if (found) return found;
      }
      return null;
    };
    return walk(editor);
  }
}
