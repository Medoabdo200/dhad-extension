import { isBlockElement, findEditableAncestor, EDITABLE_SELECTOR } from './Utils';

export class TypistTracker {
  private activeElement: HTMLElement | null = null;
  private lastPolledActive: HTMLElement | null = null;
  private debounceTimer: any = null;
  private liveDebounceTimer: any = null;
  private pollTimer: any = null;
  private onFocusCallback: (el: HTMLElement) => void;
  private onChangeCallback: (text: string, fullText: string, el: HTMLElement, context: any) => void;
  private onLiveCheckCallback: (text: string, el: HTMLElement) => void;
  private observer: MutationObserver | null = null;
  private trackedFields = new WeakSet<HTMLElement>();

  constructor(
    onFocus: (el: HTMLElement) => void,
    onChange: (text: string, fullText: string, el: HTMLElement, context: any) => void,
    onLiveCheck: (text: string, el: HTMLElement) => void
  ) {
    this.onFocusCallback = onFocus;
    this.onChangeCallback = onChange;
    this.onLiveCheckCallback = onLiveCheck;
  }

  public bindEvents() {
    // 1. Scan all fields already on the page
    this.scanExistingFields();

    // 2. MutationObserver — catch dynamically added fields (React, Next.js, SPA modals)
    this.observer = new MutationObserver(() => {
      setTimeout(() => {
        document.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR)
          .forEach((el) => this.attachFieldListeners(el));
      }, 300);
    });
    this.observer.observe(document.documentElement, { childList: true, subtree: true });

    // 3. Capture-phase focusin — universal fallback
    document.addEventListener('focusin', (e) => {
      const editable = this.resolveEditable(e.target as HTMLElement);
      if (editable) {
        this.attachFieldListeners(editable); // ensure listener is attached before we handle
        this.handleFocus(editable);
      }
    }, true);

    document.addEventListener('focusout', (e) => this.handleBlur(e.target as HTMLElement), true);

    // 4. Active-element polling — THE universal catch-all.
    //    Handles: LinkedIn (focus before our listener), ChatGPT (already focused), Google Docs.
    //    Runs every 500ms. Cost: negligible (just a DOM read + WeakSet check).
    this.pollTimer = setInterval(() => this.pollActiveElement(), 500);

    // Google Docs: its editor is a canvas wrapper, not a real input.
    // We watch mouseup on it so the badge can appear after text selection.
    this.attachGoogleDocsListener();
  }

  private attachGoogleDocsListener() {
    if (!document.querySelector('.kix-appview-editor')) return;
    const tryAttach = () => {
      const editor = document.querySelector('.kix-appview-editor') as HTMLElement | null;
      if (!editor) return;
      editor.addEventListener('mouseup', () => {
        // Use a sentinel synthetic element so badge.show() has a target
        const sentinel = (document.querySelector('.kix-appview-editor') as HTMLElement);
        if (this.activeElement !== sentinel) {
          this.activeElement = sentinel;
        }
        this.onFocusCallback(sentinel);
      }, { passive: true });
    };
    // Docs may not be mounted yet — wait up to 3s
    tryAttach();
    setTimeout(tryAttach, 1000);
    setTimeout(tryAttach, 3000);
  }

  /**
   * Polls document.activeElement every 500ms.
   * Catches cases where focus fires before our listener is attached,
   * or where the platform doesn't fire native focus events at all.
   */
  private pollActiveElement() {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body || active === document.documentElement) return;
    if (active === this.lastPolledActive) return;

    const editable = this.resolveEditable(active);
    if (!editable) return;

    this.lastPolledActive = active;
    this.attachFieldListeners(editable);

    // Only show badge if this is a NEW element (prevents flickering)
    if (this.activeElement !== editable) {
      this.activeElement = editable;
      this.onFocusCallback(editable);
    }
  }

  private scanExistingFields() {
    document.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR)
      .forEach((el) => this.attachFieldListeners(el));
  }

  private attachFieldListeners(el: HTMLElement) {
    if (this.trackedFields.has(el)) return;
    this.trackedFields.add(el);

    el.addEventListener('focus', () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);

    el.addEventListener('click', () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);

    el.addEventListener('input', () => {
      this.activeElement = el;
      clearTimeout(this.debounceTimer);
      clearTimeout(this.liveDebounceTimer);
      // Fast badge reveal (1.5s)
      this.debounceTimer = setTimeout(() => this.triggerAnalysis(), 1500);
      // Slow heavy overlay check (2.5s)
      this.liveDebounceTimer = setTimeout(() => this.triggerLiveAnalysis(el), 2500);
    }, true);

    el.addEventListener('paste', () => {
      this.activeElement = el;
      clearTimeout(this.debounceTimer);
      clearTimeout(this.liveDebounceTimer);
      this.debounceTimer = setTimeout(() => this.triggerAnalysis(), 800);
      this.liveDebounceTimer = setTimeout(() => this.triggerLiveAnalysis(el), 2500);
    }, true);

    // mouseup — triggers badge after user finishes drawing a text selection
    el.addEventListener('mouseup', () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);

    // If this field is ALREADY focused when we attach (race condition fix)
    if (document.activeElement === el && this.activeElement !== el) {
      this.activeElement = el;
      this.onFocusCallback(el);
    }
  }

  private isEditable(el: HTMLElement): boolean {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT' && ['text', 'search'].includes((el as HTMLInputElement).type)) return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute('role') === 'textbox') return true;
    if (el.getAttribute('aria-multiline') === 'true') return true;
    if (el.getAttribute('data-lexical-editor') === 'true') return true;
    if (el.classList?.contains('ql-editor')) return true;
    if (el.classList?.contains('ProseMirror')) return true;
    if (el.classList?.contains('msg-form__contenteditable')) return true;
    if (el.hasAttribute('data-placeholder')) return true;
    return false;
  }

  private handleFocus(element: HTMLElement) {
    const editable = this.resolveEditable(element);
    if (editable) {
      this.activeElement = editable;
      this.onFocusCallback(editable);
    }
  }

  private handleBlur(element: HTMLElement) {
    setTimeout(() => {
      if (this.activeElement === element) this.activeElement = null;
    }, 200);
  }

  private resolveEditable(el: HTMLElement): HTMLElement | null {
    if (this.isEditable(el)) return el;
    return findEditableAncestor(el);
  }

  public forceExtractText() {
    this.triggerAnalysis();
  }

  private triggerAnalysis() {
    if (!this.activeElement) return;
    let chunk = '';
    let fullText = '';
    let context: any = null;
    const el = this.activeElement;

    if (document.querySelector('.kix-appview-editor')) {
      const textNodes = document.querySelectorAll('.kix-paragraphrenderer, .kix-lineview-text-block, .kix-wordhtmlgenerator-word-node');
      if (textNodes.length > 0) {
        fullText = Array.from(textNodes).map(p => (p as HTMLElement).innerText || p.textContent || '').join('\n');
      } else {
        const editor = document.querySelector('.kix-appview-editor');
        fullText = editor ? ((editor as HTMLElement).innerText || editor.textContent || '') : '';
      }
      chunk = fullText;
      context = { type: 'google-docs' };
    } else if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search'].includes((el as HTMLInputElement).type))) {
      const input = el as HTMLInputElement;
      fullText = input.value || '';
      const cursor = input.selectionStart || 0;
      let startIdx = fullText.lastIndexOf('\n', cursor - 1);
      startIdx = startIdx === -1 ? 0 : startIdx + 1;
      let endIdx = fullText.indexOf('\n', cursor);
      endIdx = endIdx === -1 ? fullText.length : endIdx;
      chunk = fullText.substring(startIdx, endIdx);
      context = { type: 'textarea', startIdx, endIdx };
    } else {
      fullText = el.innerText || el.textContent || '';
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.anchorNode) {
        let node: Node | null = sel.anchorNode;
        while (node && !isBlockElement(node) && node !== document.body) {
          node = node.parentNode;
        }
        if (node && node !== document.body && node !== el) {
          chunk = (node as HTMLElement).innerText || (node as HTMLElement).textContent || '';
          context = { type: 'contenteditable_block' };
        } else {
          chunk = fullText;
          context = { type: 'contenteditable_flat' };
        }
      } else {
        chunk = fullText;
        context = { type: 'contenteditable_flat' };
      }
    }

    if (chunk.length > 5000) chunk = chunk.slice(0, 5000);
    if (chunk.trim().length > 2) {
      this.onChangeCallback(chunk, fullText, el, context);
    }
  }

  private triggerLiveAnalysis(el: HTMLElement) {
    if (!this.activeElement || this.activeElement !== el) return;
    
    // For live underlines, we test the full visible value of the active element
    let fullText = '';
    if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search'].includes((el as HTMLInputElement).type))) {
      fullText = (el as HTMLInputElement).value || '';
    } else {
      fullText = el.innerText || el.textContent || '';
    }

    if (fullText.trim().length > 2) {
      this.onLiveCheckCallback(fullText, el);
    }
  }
}
