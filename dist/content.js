// src/content/Utils.ts
var BLOCK_TAGS = ["DIV", "P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "ARTICLE", "SECTION"];
var EDITABLE_SELECTOR = [
  "textarea",
  'input[type="text"]',
  'input[type="search"]',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[role="textbox"]',
  '[aria-multiline="true"]',
  '[data-lexical-editor="true"]',
  // LinkedIn's Lexical editor
  ".ql-editor",
  // Quill (LinkedIn older posts)
  ".ProseMirror",
  // ProseMirror (Notion, linear, etc.)
  ".msg-form__contenteditable",
  // LinkedIn messages
  "[data-placeholder]"
  // Generic rich text fallback
].join(", ");
function detectPlatform() {
  const host = window.location.hostname;
  if (host.includes("linkedin.com")) return "linkedin";
  if (host.includes("notion.so") || host.includes("notion.site")) return "notion";
  if (host.includes("docs.google.com")) return "google-docs";
  return "generic";
}
function isBlockElement(node) {
  if (node.nodeType === Node.DOCUMENT_NODE) return true;
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node;
  if (el.getAttribute("contenteditable") === "true") return true;
  return BLOCK_TAGS.includes(el.tagName);
}
function isArabicText(text) {
  return /[\u0600-\u06FF]/.test(text);
}
function findEditableAncestor(el, maxDepth = 5) {
  let node = el;
  let depth = 0;
  while (node && depth < maxDepth) {
    if (node.tagName === "TEXTAREA") return node;
    if (node.tagName === "INPUT" && node.type === "text") return node;
    if (node.isContentEditable) return node;
    node = node.parentElement;
    depth++;
  }
  return null;
}

// src/content/Tracker.ts
var TypistTracker = class {
  activeElement = null;
  lastPolledActive = null;
  debounceTimer = null;
  liveDebounceTimer = null;
  pollTimer = null;
  onFocusCallback;
  onChangeCallback;
  onLiveCheckCallback;
  observer = null;
  trackedFields = /* @__PURE__ */ new WeakSet();
  constructor(onFocus, onChange, onLiveCheck) {
    this.onFocusCallback = onFocus;
    this.onChangeCallback = onChange;
    this.onLiveCheckCallback = onLiveCheck;
  }
  bindEvents() {
    this.scanExistingFields();
    this.observer = new MutationObserver(() => {
      setTimeout(() => {
        document.querySelectorAll(EDITABLE_SELECTOR).forEach((el) => this.attachFieldListeners(el));
      }, 300);
    });
    this.observer.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("focusin", (e) => {
      const editable = this.resolveEditable(e.target);
      if (editable) {
        this.attachFieldListeners(editable);
        this.handleFocus(editable);
      }
    }, true);
    document.addEventListener("focusout", (e) => this.handleBlur(e.target), true);
    this.pollTimer = setInterval(() => this.pollActiveElement(), 500);
    this.attachGoogleDocsListener();
  }
  attachGoogleDocsListener() {
    if (!document.querySelector(".kix-appview-editor")) return;
    const tryAttach = () => {
      const editor = document.querySelector(".kix-appview-editor");
      if (!editor) return;
      editor.addEventListener("mouseup", () => {
        const sentinel = document.querySelector(".kix-appview-editor");
        if (this.activeElement !== sentinel) {
          this.activeElement = sentinel;
        }
        this.onFocusCallback(sentinel);
      }, { passive: true });
    };
    tryAttach();
    setTimeout(tryAttach, 1e3);
    setTimeout(tryAttach, 3e3);
  }
  /**
   * Polls document.activeElement every 500ms.
   * Catches cases where focus fires before our listener is attached,
   * or where the platform doesn't fire native focus events at all.
   */
  pollActiveElement() {
    const active = document.activeElement;
    if (!active || active === document.body || active === document.documentElement) return;
    if (active === this.lastPolledActive) return;
    const editable = this.resolveEditable(active);
    if (!editable) return;
    this.lastPolledActive = active;
    this.attachFieldListeners(editable);
    if (this.activeElement !== editable) {
      this.activeElement = editable;
      this.onFocusCallback(editable);
    }
  }
  scanExistingFields() {
    document.querySelectorAll(EDITABLE_SELECTOR).forEach((el) => this.attachFieldListeners(el));
  }
  attachFieldListeners(el) {
    if (this.trackedFields.has(el)) return;
    this.trackedFields.add(el);
    el.addEventListener("focus", () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);
    el.addEventListener("click", () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);
    el.addEventListener("input", () => {
      this.activeElement = el;
      clearTimeout(this.debounceTimer);
      clearTimeout(this.liveDebounceTimer);
      this.debounceTimer = setTimeout(() => this.triggerAnalysis(), 1500);
      this.liveDebounceTimer = setTimeout(() => this.triggerLiveAnalysis(el), 2500);
    }, true);
    el.addEventListener("paste", () => {
      this.activeElement = el;
      clearTimeout(this.debounceTimer);
      clearTimeout(this.liveDebounceTimer);
      this.debounceTimer = setTimeout(() => this.triggerAnalysis(), 800);
      this.liveDebounceTimer = setTimeout(() => this.triggerLiveAnalysis(el), 2500);
    }, true);
    el.addEventListener("mouseup", () => {
      this.activeElement = el;
      this.onFocusCallback(el);
    }, true);
    if (document.activeElement === el && this.activeElement !== el) {
      this.activeElement = el;
      this.onFocusCallback(el);
    }
  }
  isEditable(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT" && ["text", "search"].includes(el.type)) return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute("role") === "textbox") return true;
    if (el.getAttribute("aria-multiline") === "true") return true;
    if (el.getAttribute("data-lexical-editor") === "true") return true;
    if (el.classList?.contains("ql-editor")) return true;
    if (el.classList?.contains("ProseMirror")) return true;
    if (el.classList?.contains("msg-form__contenteditable")) return true;
    if (el.hasAttribute("data-placeholder")) return true;
    return false;
  }
  handleFocus(element) {
    const editable = this.resolveEditable(element);
    if (editable) {
      this.activeElement = editable;
      this.onFocusCallback(editable);
    }
  }
  handleBlur(element) {
    setTimeout(() => {
      if (this.activeElement === element) this.activeElement = null;
    }, 200);
  }
  resolveEditable(el) {
    if (this.isEditable(el)) return el;
    return findEditableAncestor(el);
  }
  forceExtractText() {
    this.triggerAnalysis();
  }
  triggerAnalysis() {
    if (!this.activeElement) return;
    let chunk = "";
    let fullText = "";
    let context = null;
    const el = this.activeElement;
    if (document.querySelector(".kix-appview-editor")) {
      const textNodes = document.querySelectorAll(".kix-paragraphrenderer, .kix-lineview-text-block, .kix-wordhtmlgenerator-word-node");
      if (textNodes.length > 0) {
        fullText = Array.from(textNodes).map((p) => p.innerText || p.textContent || "").join("\n");
      } else {
        const editor = document.querySelector(".kix-appview-editor");
        fullText = editor ? editor.innerText || editor.textContent || "" : "";
      }
      chunk = fullText;
      context = { type: "google-docs" };
    } else if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" && ["text", "search"].includes(el.type)) {
      const input = el;
      fullText = input.value || "";
      const cursor = input.selectionStart || 0;
      let startIdx = fullText.lastIndexOf("\n", cursor - 1);
      startIdx = startIdx === -1 ? 0 : startIdx + 1;
      let endIdx = fullText.indexOf("\n", cursor);
      endIdx = endIdx === -1 ? fullText.length : endIdx;
      chunk = fullText.substring(startIdx, endIdx);
      context = { type: "textarea", startIdx, endIdx };
    } else {
      fullText = el.innerText || el.textContent || "";
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.anchorNode) {
        let node = sel.anchorNode;
        while (node && !isBlockElement(node) && node !== document.body) {
          node = node.parentNode;
        }
        if (node && node !== document.body && node !== el) {
          chunk = node.innerText || node.textContent || "";
          context = { type: "contenteditable_block" };
        } else {
          chunk = fullText;
          context = { type: "contenteditable_flat" };
        }
      } else {
        chunk = fullText;
        context = { type: "contenteditable_flat" };
      }
    }
    if (chunk.length > 5e3) chunk = chunk.slice(0, 5e3);
    if (chunk.trim().length > 2) {
      this.onChangeCallback(chunk, fullText, el, context);
    }
  }
  triggerLiveAnalysis(el) {
    if (!this.activeElement || this.activeElement !== el) return;
    let fullText = "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" && ["text", "search"].includes(el.type)) {
      fullText = el.value || "";
    } else {
      fullText = el.innerText || el.textContent || "";
    }
    if (fullText.trim().length > 2) {
      this.onLiveCheckCallback(fullText, el);
    }
  }
};

// src/content/UI.ts
var DhadUI = class {
  shadow;
  container;
  header;
  contentPanel;
  isDragging = false;
  dragStartX = 0;
  dragStartY = 0;
  initialX = 0;
  initialY = 0;
  constructor() {
    const shadowHost = document.createElement("div");
    shadowHost.id = "dhad-shadow-host";
    shadowHost.style.cssText = "position: static; all: initial;";
    document.body.appendChild(shadowHost);
    this.shadow = shadowHost.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = this.getStyles();
    this.shadow.appendChild(style);
    this.container = document.createElement("div");
    this.container.className = "dhad-popup";
    this.container.style.display = "none";
    this.header = document.createElement("div");
    this.header.className = "dhad-popup-header";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "\u062A\u0635\u062D\u064A\u062D (\u0636\u0627\u062F) \u270B";
    const settingsBtn = document.createElement("button");
    settingsBtn.className = "header-settings-btn";
    settingsBtn.title = "\u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A";
    settingsBtn.textContent = "\u2699\uFE0F";
    settingsBtn.addEventListener("mousedown", (e) => e.preventDefault());
    settingsBtn.addEventListener("click", () => {
      chrome.runtime.openOptionsPage();
    });
    this.header.appendChild(titleSpan);
    this.header.appendChild(settingsBtn);
    this.contentPanel = document.createElement("div");
    this.contentPanel.className = "dhad-popup-body";
    const footer = document.createElement("div");
    footer.className = "dhad-popup-footer";
    footer.innerHTML = `
      <div class="footer-text" style="display:flex; flex-direction:column; gap:4px; text-align:right;">
        <span>&copy; 2026 \u0636\u0627\u062F (Dhad). \u062A\u0637\u0648\u064A\u0631 \u0645\u062D\u0645\u0648\u062F \u0627\u0644\u0645\u0647\u0646\u062F\u0633.</span>
        <a href="mailto:mohamedabdo1998@gmail.com?subject=\u0627\u0644\u0625\u0628\u0644\u0627\u063A%20\u0639\u0646%20\u0645\u0634\u0643\u0644\u0629%20\u0641\u064A%20\u0625\u0636\u0627\u0641\u0629%20\u0636\u0627\u062F" style="color:#d32f2f; text-decoration:none; font-weight:bold;">\u{1F41E} \u0627\u0644\u0625\u0628\u0644\u0627\u063A \u0639\u0646 \u0645\u0634\u0643\u0644\u0629</a>
      </div>
      <a class="footer-donate" href="https://www.paypal.com/paypalme/mohamedabdo1998" target="_blank" rel="noopener">\u2615 \u062A\u0628\u0631\u0639 \u0644\u062F\u0639\u0645 \u0627\u0644\u0645\u0634\u0631\u0648\u0639</a>
    `;
    this.container.appendChild(this.header);
    this.container.appendChild(this.contentPanel);
    this.container.appendChild(footer);
    this.shadow.appendChild(this.container);
    this.bindDragEvents();
  }
  bindDragEvents() {
    this.header.addEventListener("mousedown", (e) => {
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      const rect = this.container.getBoundingClientRect();
      this.initialX = window.scrollX + rect.left;
      this.initialY = window.scrollY + rect.top;
      e.preventDefault();
    });
    document.addEventListener("mousemove", (e) => {
      if (this.isDragging) {
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        this.container.style.left = `${this.initialX + dx}px`;
        this.container.style.top = `${this.initialY + dy}px`;
      }
    }, true);
    document.addEventListener("mouseup", () => {
      this.isDragging = false;
    }, true);
  }
  showLoading(element) {
    const rect = element.getBoundingClientRect();
    this.container.style.display = "block";
    this.container.style.top = `${window.scrollY + rect.top - 80}px`;
    this.container.style.left = `${window.scrollX + rect.left + rect.width / 2 - 160}px`;
    this.contentPanel.innerHTML = '<div class="loading">\u062C\u0627\u0631\u064D \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0641\u0635\u062D\u0649... \u23F3</div>';
  }
  showErrors(data, onApplyCorrection, showCopyOnly = false, onRegenerate, showReasons = true) {
    this.contentPanel.innerHTML = "";
    if (!data.corrected_text) {
      const successDiv = document.createElement("div");
      successDiv.className = "success-msg";
      successDiv.textContent = "\u0627\u0644\u0646\u0635 \u0633\u0644\u064A\u0645 \u0648\u062E\u0627\u0644\u064D \u0645\u0646 \u0627\u0644\u0623\u062E\u0637\u0627\u0621 \u2705";
      this.contentPanel.appendChild(successDiv);
      setTimeout(() => {
        this.container.style.transition = "opacity 0.4s ease";
        this.container.style.opacity = "0";
        setTimeout(() => {
          this.hide();
          this.container.style.opacity = "1";
          this.container.style.transition = "";
        }, 400);
      }, 2500);
      return;
    }
    if (data.is_error) {
      const errBox2 = document.createElement("div");
      errBox2.className = "err-box";
      const msgDiv = document.createElement("div");
      msgDiv.className = "error-msg-critical";
      msgDiv.textContent = "\u274C \u062E\u0637\u0623: " + data.error_message;
      errBox2.appendChild(msgDiv);
      this.contentPanel.appendChild(errBox2);
      setTimeout(() => {
        this.hide();
      }, 4e3);
      return;
    }
    const errBox = document.createElement("div");
    errBox.className = "err-box";
    const correctedDiv = document.createElement("div");
    correctedDiv.className = "corrected-text";
    correctedDiv.textContent = data.corrected_text;
    errBox.appendChild(correctedDiv);
    if (data.reasons?.length > 0 && showReasons) {
      const list = document.createElement("ul");
      list.className = "reasons-list";
      data.reasons.forEach((r) => {
        const li = document.createElement("li");
        li.textContent = r;
        list.appendChild(li);
      });
      errBox.appendChild(list);
    }
    if (showCopyOnly) {
      const note = document.createElement("p");
      note.className = "copy-note";
      note.textContent = "\u26A0\uFE0F Notion \u0644\u0627 \u064A\u062F\u0639\u0645 \u0627\u0644\u062D\u0642\u0646 \u0627\u0644\u0645\u0628\u0627\u0634\u0631 \u2014 \u0627\u0646\u0633\u062E \u0627\u0644\u0646\u0635 \u0648\u0623\u0644\u0635\u0642\u0647 \u0641\u064A \u0627\u0644\u0645\u062D\u0631\u0631.";
      errBox.appendChild(note);
      const copyBtn = document.createElement("button");
      copyBtn.className = "btn btn-copy";
      copyBtn.textContent = "\u0646\u0633\u062E \u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0635\u062D\u062D \u{1F4CB}";
      copyBtn.addEventListener("mousedown", (e) => e.preventDefault());
      copyBtn.addEventListener("click", () => {
        navigator.clipboard.writeText(data.corrected_text);
        copyBtn.textContent = "\u062A\u0645 \u0627\u0644\u0646\u0633\u062E \u2705";
        setTimeout(() => this.hide(), 1500);
      });
      errBox.appendChild(copyBtn);
    } else {
      const feedbackRow = document.createElement("div");
      feedbackRow.className = "feedback-row";
      const likeBtn = document.createElement("button");
      likeBtn.className = "btn-feedback btn-like";
      likeBtn.title = "\u0646\u062A\u064A\u062C\u0629 \u0645\u0645\u062A\u0627\u0632\u0629 \u{1F44D}";
      likeBtn.innerHTML = "\u{1F44D}";
      likeBtn.addEventListener("mousedown", (e) => e.preventDefault());
      likeBtn.addEventListener("click", () => {
        this.saveFeedback("like", data.corrected_text);
        likeBtn.classList.add("active");
        dislikeBtn.disabled = true;
        regenBtn.disabled = true;
      });
      const dislikeBtn = document.createElement("button");
      dislikeBtn.className = "btn-feedback btn-dislike";
      dislikeBtn.title = "\u0646\u062A\u064A\u062C\u0629 \u0633\u064A\u0626\u0629 \u{1F44E}";
      dislikeBtn.innerHTML = "\u{1F44E}";
      dislikeBtn.addEventListener("mousedown", (e) => e.preventDefault());
      dislikeBtn.addEventListener("click", () => {
        this.saveFeedback("dislike", data.corrected_text);
        dislikeBtn.classList.add("active");
        likeBtn.disabled = true;
      });
      const regenBtn = document.createElement("button");
      regenBtn.className = "btn-feedback btn-regen";
      regenBtn.title = "\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u0635\u062D\u064A\u062D \u{1F504}";
      regenBtn.innerHTML = "\u{1F504}";
      regenBtn.addEventListener("mousedown", (e) => e.preventDefault());
      regenBtn.addEventListener("click", () => {
        if (onRegenerate) {
          regenBtn.innerHTML = "\u23F3";
          regenBtn.disabled = true;
          onRegenerate();
        }
      });
      feedbackRow.appendChild(likeBtn);
      feedbackRow.appendChild(dislikeBtn);
      feedbackRow.appendChild(regenBtn);
      errBox.appendChild(feedbackRow);
      const btnGroup = document.createElement("div");
      btnGroup.className = "btn-group";
      const applyBtn = document.createElement("button");
      applyBtn.className = "btn btn-apply";
      applyBtn.textContent = "\u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u062A\u0635\u062D\u064A\u062D";
      applyBtn.addEventListener("mousedown", (e) => e.preventDefault());
      applyBtn.addEventListener("click", () => {
        onApplyCorrection(data.corrected_text);
        this.hide();
      });
      const ignoreBtn = document.createElement("button");
      ignoreBtn.className = "btn btn-ignore";
      ignoreBtn.textContent = "\u062A\u062C\u0627\u0647\u0644";
      ignoreBtn.addEventListener("click", () => this.hide());
      btnGroup.appendChild(applyBtn);
      btnGroup.appendChild(ignoreBtn);
      errBox.appendChild(btnGroup);
    }
    this.contentPanel.appendChild(errBox);
  }
  hide() {
    this.container.style.display = "none";
  }
  saveFeedback(type, correctedText) {
    const key = `dhad_feedback_${Date.now()}`;
    chrome.storage.local.set({
      [key]: { type, correctedText, ts: (/* @__PURE__ */ new Date()).toISOString() }
    });
    console.log(`[\u0636-DEBUG] Feedback saved: ${type}`);
  }
  /**
   * Google Docs: shown after Apply copies text to clipboard.
   * Instructs user to press Ctrl+V to paste into the doc.
   */
  showDocsPasteToast() {
    this.container.style.display = "block";
    this.contentPanel.innerHTML = "";
    const toast = document.createElement("div");
    toast.className = "docs-toast";
    toast.innerHTML = `
      <div class="toast-icon">\u2705</div>
      <div class="toast-msg">\u062A\u0645 \u0646\u0633\u062E \u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0635\u062D\u062D \u2014 \u0627\u0636\u063A\u0637 <kbd>Ctrl+V</kbd> \u0641\u064A \u0627\u0644\u0645\u062D\u0631\u0631 \u0644\u0644\u0635\u0642\u0647</div>
    `;
    this.contentPanel.appendChild(toast);
    setTimeout(() => {
      this.container.style.transition = "opacity 0.4s ease";
      this.container.style.opacity = "0";
      setTimeout(() => {
        this.hide();
        this.container.style.opacity = "1";
        this.container.style.transition = "";
      }, 400);
    }, 3e3);
  }
  /** All popup styles live inside Shadow DOM — immune to page CSS resets. */
  getStyles() {
    return `
      :host { all: initial; }

      .dhad-popup {
        position: fixed;
        z-index: 2147483647;
        min-width: 320px;
        max-width: 460px;
        background: #ffffff;
        box-shadow: 0 10px 40px rgba(0,0,0,0.18);
        border-radius: 12px;
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 14px;
        border: 1px solid #e0e0e0;
        direction: rtl;
        overflow: hidden;
        color: #333;
      }
      .dhad-popup-header {
        background: #00897b;
        color: white;
        padding: 10px 15px;
        font-size: 14px;
        font-weight: bold;
        cursor: grab;
        user-select: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .dhad-popup-header:active { cursor: grabbing; }
      .header-settings-btn {
        background: rgba(255,255,255,0.15);
        border: none;
        border-radius: 6px;
        color: white;
        font-size: 14px;
        cursor: pointer;
        padding: 3px 7px;
        line-height: 1;
        transition: background 0.15s;
      }
      .header-settings-btn:hover { background: rgba(255,255,255,0.3); }
      .dhad-popup-body {
        max-height: 380px;
        overflow-y: auto;
      }
      .dhad-popup-footer {
        background: #f9f9f9;
        border-top: 1px solid #eee;
        padding: 8px 15px;
        text-align: center;
        font-size: 11px;
        color: #888;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .footer-donate {
        color: #00897b;
        font-weight: bold;
        text-decoration: none;
        transition: color 0.15s;
      }
      .footer-donate:hover {
        color: #004d40;
      }
      .loading {
        padding: 12px;
        text-align: center;
        color: #555;
      }
      .success-msg {
        padding: 14px;
        color: #2e7d32;
        text-align: center;
        font-weight: bold;
      }
      .error-msg-critical {
        color: #d32f2f;
        font-weight: bold;
        text-align: center;
        margin-bottom: 12px;
        font-size: 14px;
        line-height: 1.5;
      }
      .err-box { padding: 15px; }
      .corrected-text {
        color: #2e7d32;
        font-weight: bold;
        margin-bottom: 12px;
        font-size: 15px;
        line-height: 1.7;
      }
      .reasons-list {
        font-size: 11px;
        color: #666;
        margin: 8px 0;
        padding-right: 16px;
      }
      .copy-note {
        font-size: 11px;
        color: #999;
        margin: 8px 0;
      }
      .btn-group { display: flex; gap: 10px; margin-top: 10px; }
      .btn {
        border: none;
        border-radius: 6px;
        padding: 10px;
        cursor: pointer;
        font-size: 14px;
        font-family: inherit;
        font-weight: bold;
      }
      .btn-apply { flex: 1; background: #00897b; color: white; }
      .btn-apply:hover { background: #00796b; }
      .btn-ignore { background: #f5f5f5; color: #333; border: 1px solid #ccc; padding: 10px 15px; font-weight: normal; }
      .btn-copy { width: 100%; background: #1a73e8; color: white; margin-top: 8px; }

      .feedback-row {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 10px 0 4px 0;
        padding: 6px 8px;
        background: #f9f9f9;
        border-radius: 8px;
        border: 1px solid #eee;
      }
      .feedback-row::before {
        content: '\u0627\u0644\u062A\u0642\u064A\u064A\u0645:';
        font-size: 11px;
        color: #999;
        margin-left: auto;
        white-space: nowrap;
      }
      .btn-feedback {
        background: none;
        border: 1px solid transparent;
        border-radius: 6px;
        padding: 4px 8px;
        font-size: 16px;
        cursor: pointer;
        transition: background 0.15s, transform 0.1s;
        line-height: 1;
      }
      .btn-feedback:hover { background: #f0f0f0; transform: scale(1.15); }
      .btn-feedback:disabled { opacity: 0.4; cursor: default; transform: none; }
      .btn-feedback.active { background: #e8f5e9; border-color: #a5d6a7; }
      .btn-like.active { background: #e8f5e9; }
      .btn-dislike.active { background: #fce4ec; border-color: #f48fb1; }
      .btn-regen { margin-right: auto; font-size: 14px; color: #555; border: 1px solid #ddd; padding: 4px 10px; }
      .btn-regen:hover { background: #e3f2fd; border-color: #90caf9; }
      .btn-copy:hover { background: #1557b0; }
      .docs-toast {
        padding: 18px 15px;
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: center;
        flex-direction: column;
      }
      .toast-icon { font-size: 28px; }
      .toast-msg { color: #2e7d32; font-size: 14px; font-weight: bold; line-height: 1.6; }
      .toast-msg kbd {
        background: #f0f0f0;
        border: 1px solid #ccc;
        border-radius: 4px;
        padding: 2px 6px;
        font-family: monospace;
        font-size: 13px;
        color: #333;
      }
    `;
  }
};

// src/content/Badge.ts
var DhadBadge = class {
  badge;
  activeElement = null;
  onClickCallback;
  // Drag state
  isDragging = false;
  dragStartX = 0;
  dragStartY = 0;
  initialLeft = 0;
  initialTop = 0;
  userMoved = false;
  manuallyPositioned = false;
  // Position trackers
  resizeObserver = null;
  intersectionObserver = null;
  parentScrollListeners = [];
  constructor(onClick) {
    this.onClickCallback = onClick;
    this.badge = document.createElement("div");
    this.badge.className = "dhad-badge";
    this.badge.style.backgroundImage = `url('${chrome.runtime.getURL("icon128.png")}')`;
    this.badge.style.display = "none";
    document.documentElement.appendChild(this.badge);
    this.injectStyles();
    this.bindDragEvents();
  }
  bindDragEvents() {
    this.badge.addEventListener("mousedown", (e) => {
      this.isDragging = true;
      this.userMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.initialLeft = parseFloat(this.badge.style.left) || 0;
      this.initialTop = parseFloat(this.badge.style.top) || 0;
      e.preventDefault();
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        this.userMoved = true;
        this.manuallyPositioned = true;
      }
      this.badge.style.left = `${this.initialLeft + dx}px`;
      this.badge.style.top = `${this.initialTop + dy}px`;
    }, true);
    document.addEventListener("mouseup", () => {
      if (this.isDragging) {
        this.isDragging = false;
        setTimeout(() => {
          this.userMoved = false;
        }, 50);
      }
    }, true);
    this.badge.addEventListener("click", (e) => {
      if (this.userMoved) {
        e.preventDefault();
        return;
      }
      this.onClickCallback();
    });
  }
  show(element) {
    const isNewElement = this.activeElement !== element;
    if (isNewElement) {
      this.manuallyPositioned = false;
      this.detachPositionTrackers();
      this.attachPositionTrackers(element);
    }
    this.activeElement = element;
    this.badge.style.display = "flex";
    requestAnimationFrame(() => this.updatePosition());
  }
  hide() {
    this.badge.style.display = "none";
  }
  attachPositionTrackers(element) {
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.manuallyPositioned) this.updatePosition();
    });
    this.resizeObserver.observe(element);
    this.intersectionObserver = new IntersectionObserver((entries) => {
      const visible = entries[0]?.isIntersecting ?? true;
      if (this.activeElement) {
        this.badge.style.display = visible ? "flex" : "none";
      }
      if (visible && !this.manuallyPositioned) this.updatePosition();
    }, { threshold: 0.1 });
    this.intersectionObserver.observe(element);
    let el = element.parentElement;
    while (el) {
      const scrollEl = el;
      const fn = () => {
        if (!this.manuallyPositioned) this.updatePosition();
      };
      scrollEl.addEventListener("scroll", fn, { passive: true });
      this.parentScrollListeners.push({ el: scrollEl, fn });
      el = el.parentElement;
    }
    const onScroll = () => {
      if (!this.manuallyPositioned) this.updatePosition();
    };
    const onResize = () => {
      this.manuallyPositioned = false;
      this.updatePosition();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    this.parentScrollListeners.push({ el: window, fn: onScroll });
    this.parentScrollListeners.push({ el: window, fn: onResize });
  }
  detachPositionTrackers() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    for (const { el, fn } of this.parentScrollListeners) {
      el.removeEventListener("scroll", fn);
      el.removeEventListener("resize", fn);
    }
    this.parentScrollListeners = [];
  }
  /**
   * position:fixed — always relative to viewport, immune to ancestor transforms.
   * No scrollX/scrollY offsets needed.
   */
  updatePosition() {
    if (!this.activeElement || this.manuallyPositioned) return;
    const rect = this.activeElement.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      requestAnimationFrame(() => this.updatePosition());
      return;
    }
    this.badge.style.top = `${rect.bottom - 38}px`;
    this.badge.style.left = `${rect.right - 38}px`;
  }
  injectStyles() {
    if (document.getElementById("dhad-badge-style")) return;
    const style = document.createElement("style");
    style.id = "dhad-badge-style";
    style.textContent = `
      .dhad-badge {
        position: fixed !important;
        width: 32px;
        height: 32px;
        background-color: transparent;
        cursor: pointer;
        z-index: 2147483647 !important;
        display: none;
        align-items: center;
        justify-content: center;
        background-size: cover;
        background-repeat: no-repeat;
        background-position: center;
        border-radius: 50%;
        border: none;
        filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.25));
        pointer-events: auto;
      }
      .dhad-badge:hover {
        transform: scale(1.1);
        transition: transform 0.15s ease;
      }
    `;
    document.head.appendChild(style);
  }
};

// src/content/Overlay.ts
var DhadOverlay = class {
  overlayContainer;
  currentIssues = [];
  // Expose a callback so App.ts can trigger the custom UI popup
  onUnderlineClick;
  constructor() {
    this.overlayContainer = document.createElement("div");
    this.overlayContainer.id = "dhad-overlay-root";
    this.overlayContainer.style.cssText = `
      position: absolute;
      top: 0; left: 0;
      width: 100%; height: 100%;
      pointer-events: none; /* Let clicks pass through except for lines */
      z-index: 999990;
      overflow: visible;
    `;
    document.body.appendChild(this.overlayContainer);
    window.addEventListener("scroll", () => this.drawOverlays(), { passive: true, capture: true });
    window.addEventListener("resize", () => this.drawOverlays(), { passive: true });
  }
  /**
   * Sets issues and initiates drawing.
   */
  setIssues(issues) {
    this.currentIssues = issues;
    this.drawOverlays();
  }
  /**
   * Clears all drawn underlines and memory.
   */
  clear() {
    this.currentIssues = [];
    this.overlayContainer.innerHTML = "";
  }
  /**
   * Draws the underlines over the correct DOM positions.
   * Recalculates dynamically based on client bounding rects.
   */
  drawOverlays() {
    this.overlayContainer.innerHTML = "";
    for (const issue of this.currentIssues) {
      if (!this.isNodeConnected(issue.node)) continue;
      try {
        const range = document.createRange();
        const maxLen = issue.node.textContent?.length || 0;
        const endOff = Math.min(issue.endOffset, maxLen);
        const startOff = Math.min(issue.startOffset, endOff);
        range.setStart(issue.node, startOff);
        range.setEnd(issue.node, endOff);
        const rects = range.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          const rect = rects[i];
          if (rect.width === 0 || rect.height === 0) continue;
          this.drawSquigglyLine(rect, issue);
        }
      } catch (e) {
        console.warn("[\u0636-DEBUG] Overlay Range failed mapping:", e);
      }
    }
  }
  drawSquigglyLine(rect, issue) {
    const line = document.createElement("div");
    const pageY = rect.bottom + window.scrollY;
    const pageX = rect.left + window.scrollX;
    line.style.cssText = `
      position: absolute;
      top: ${pageY}px;
      left: ${pageX}px;
      width: ${rect.width}px;
      height: 3px;
      background: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="6" height="3" viewBox="0 0 6 3"><path d="M0 3 Q 1.5 0 3 1.5 T 6 3" fill="none" stroke="%23ff0000" stroke-width="1"/></svg>') repeat-x;
      pointer-events: auto; /* Catch clicks */
      cursor: pointer;
    `;
    line.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.onUnderlineClick) {
        const clickRect = new DOMRect(rect.left, rect.bottom, rect.width, rect.height);
        this.onUnderlineClick(issue, clickRect);
      }
    });
    this.overlayContainer.appendChild(line);
  }
  isNodeConnected(node) {
    return !!(node.ownerDocument && node.ownerDocument.contains(node));
  }
};

// src/content/Dictionary.ts
var LocalDictionary = /* @__PURE__ */ new Map([
  // Taa Marbuta vs Haa (ة vs ه)
  ["\u0645\u062F\u0631\u0633\u0647", "\u0645\u062F\u0631\u0633\u0629"],
  ["\u062C\u0627\u0645\u0639\u0647", "\u062C\u0627\u0645\u0639\u0629"],
  ["\u0633\u064A\u0627\u0631\u0647", "\u0633\u064A\u0627\u0631\u0629"],
  ["\u0637\u0627\u0648\u0644\u0647", "\u0637\u0627\u0648\u0644\u0629"],
  ["\u0645\u0639\u0644\u0645\u0647", "\u0645\u0639\u0644\u0645\u0629"],
  ["\u0645\u0647\u0646\u062F\u0633\u0647", "\u0645\u0647\u0646\u062F\u0633\u0629"],
  ["\u063A\u0631\u0641\u0647", "\u063A\u0631\u0641\u0629"],
  ["\u0631\u0633\u0627\u0644\u0647", "\u0631\u0633\u0627\u0644\u0629"],
  ["\u0635\u0648\u0631\u0647", "\u0635\u0648\u0631\u0629"],
  ["\u0634\u062C\u0631\u0647", "\u0634\u062C\u0631\u0629"],
  ["\u062F\u0648\u0644\u0647", "\u062F\u0648\u0644\u0629"],
  ["\u062D\u0643\u0648\u0645\u0647", "\u062D\u0643\u0648\u0645\u0629"],
  ["\u0648\u0632\u0627\u0631\u0647", "\u0648\u0632\u0627\u0631\u0629"],
  // Alef Maqsura vs Yaa (ى vs ي)
  ["\u0627\u0644\u064A", "\u0625\u0644\u0649"],
  ["\u062D\u062A\u064A", "\u062D\u062A\u0649"],
  ["\u0645\u062A\u064A", "\u0645\u062A\u0649"],
  ["\u064A\u062D\u064A", "\u064A\u062D\u064A\u0649"],
  ["\u0645\u0635\u0637\u0641\u064A", "\u0645\u0635\u0637\u0641\u0649"],
  ["\u0645\u0648\u0633\u064A", "\u0645\u0648\u0633\u0649"],
  ["\u0639\u064A\u0633\u064A", "\u0639\u064A\u0633\u0649"],
  ["\u0630\u0643\u0631\u064A", "\u0630\u0643\u0631\u0649"],
  ["\u0634\u0643\u0648\u064A", "\u0634\u0643\u0648\u0649"],
  ["\u062F\u0639\u0648\u064A", "\u062F\u0639\u0648\u0649"],
  ["\u0641\u062A\u0648\u064A", "\u0641\u062A\u0648\u0649"],
  ["\u0645\u0633\u062A\u0634\u0641\u064A", "\u0645\u0633\u062A\u0634\u0641\u0649"],
  // Hamza on Alef patterns (أ، إ، ا)
  ["\u0627\u062D\u0645\u062F", "\u0623\u062D\u0645\u062F"],
  ["\u0627\u0646", "\u0623\u0646"],
  ["\u0627\u0630\u0627", "\u0625\u0630\u0627"],
  ["\u0627\u0644\u0627\u0646", "\u0627\u0644\u0622\u0646"],
  ["\u0627\u0648\u0628\u0627\u0645\u0627", "\u0623\u0648\u0628\u0627\u0645\u0627"],
  ["\u0627\u0645\u0631\u064A\u0643\u0627", "\u0623\u0645\u0631\u064A\u0643\u0627"],
  ["\u0627\u0645", "\u0623\u0645"],
  ["\u0627\u0648", "\u0623\u0648"],
  ["\u0627\u0644\u064A", "\u0625\u0644\u0649"],
  ["\u0627\u0633\u062A\u0627\u0630", "\u0623\u0633\u062A\u0627\u0630"],
  ["\u0627\u0645\u0647", "\u0623\u0645\u0629"],
  ["\u0627\u0643\u0628\u0631", "\u0623\u0643\u0628\u0631"],
  ["\u0627\u0643\u062B\u0631", "\u0623\u0643\u062B\u0631"],
  ["\u0627\u062D\u0633\u0646", "\u0623\u062D\u0633\u0646"],
  ["\u0627\u062C\u0645\u0644", "\u0623\u062C\u0645\u0644"],
  ["\u0627\u0648\u0644", "\u0623\u0648\u0644"],
  ["\u0627\u0648\u0644\u0627", "\u0623\u0648\u0644\u0627\u064B"],
  ["\u0627\u062E", "\u0623\u062E"],
  ["\u0627\u062E\u0630", "\u0623\u062E\u0630"],
  ["\u0627\u0633\u0627\u0633", "\u0623\u0633\u0627\u0633"],
  // Ha vs Taa Marbuta (ه vs ة)
  ["\u062D\u064A\u0627\u0647", "\u062D\u064A\u0627\u0629"],
  ["\u0645\u064A\u0627\u0647", "\u0645\u064A\u0627\u0647"],
  ["\u0635\u0644\u0627\u0647", "\u0635\u0644\u0627\u0629"],
  ["\u0632\u0643\u0627\u0647", "\u0632\u0643\u0627\u0629"],
  ["\u0641\u062A\u0627\u0647", "\u0641\u062A\u0627\u0629"],
  ["\u0642\u0646\u0627\u0647", "\u0642\u0646\u0627\u0629"],
  ["\u0645\u0628\u0627\u0631\u0627\u0647", "\u0645\u0628\u0627\u0631\u0627\u0629"],
  ["\u0643\u0631\u0647", "\u0643\u0631\u0629"],
  ["\u0645\u062F\u0631\u0633\u0647", "\u0645\u062F\u0631\u0633\u0629"],
  ["\u062C\u0627\u0645\u0639\u0647", "\u062C\u0627\u0645\u0639\u0629"],
  ["\u0633\u064A\u0627\u0631\u0647", "\u0633\u064A\u0627\u0631\u0629"],
  ["\u0637\u0627\u0648\u0644\u0647", "\u0637\u0627\u0648\u0644\u0629"],
  ["\u0645\u0639\u0644\u0645\u0647", "\u0645\u0639\u0644\u0645\u0629"],
  ["\u0645\u0647\u0646\u062F\u0633\u0647", "\u0645\u0647\u0646\u062F\u0633\u0629"],
  ["\u063A\u0631\u0641\u0647", "\u063A\u0631\u0641\u0629"],
  ["\u0631\u0633\u0627\u0644\u0647", "\u0631\u0633\u0627\u0644\u0629"],
  ["\u0635\u0648\u0631\u0647", "\u0635\u0648\u0631\u0629"],
  ["\u0634\u062C\u0631\u0647", "\u0634\u062C\u0631\u0629"],
  ["\u062F\u0648\u0644\u0647", "\u062F\u0648\u0644\u0629"],
  ["\u062D\u0643\u0648\u0645\u0647", "\u062D\u0643\u0648\u0645\u0629"],
  ["\u0648\u0632\u0627\u0631\u0647", "\u0648\u0632\u0627\u0631\u0629"],
  ["\u0634\u0631\u0643\u0647", "\u0634\u0631\u0643\u0629"],
  ["\u0642\u0648\u0647", "\u0642\u0648\u0629"],
  ["\u0641\u062A\u0631\u0647", "\u0641\u062A\u0631\u0629"],
  ["\u0646\u0647\u0627\u064A\u0647", "\u0646\u0647\u0627\u064A\u0629"],
  // Common spelling errors
  ["\u0647\u0627\u0630\u0627", "\u0647\u0630\u0627"],
  ["\u0647\u0627\u0630\u0647", "\u0647\u0630\u0647"],
  ["\u0647\u0627\u0630\u0627\u0646", "\u0647\u0630\u0627\u0646"],
  ["\u0647\u0627\u0626\u0644\u0627\u0621", "\u0647\u0624\u0644\u0627\u0621"],
  ["\u0647\u0627\u0624\u0644\u0627\u0621", "\u0647\u0624\u0644\u0627\u0621"],
  ["\u0645\u0627\u0626\u0629", "\u0645\u0626\u0629"],
  ["\u0630\u0627\u0644\u0643", "\u0630\u0644\u0643"],
  ["\u0644\u0627\u0643\u0646", "\u0644\u0643\u0646"],
  ["\u0623\u0644\u0630\u064A", "\u0627\u0644\u0630\u064A"],
  ["\u0623\u0644\u062A\u064A", "\u0627\u0644\u062A\u064A"],
  ["\u0627\u0644\u0627\u0626\u0643", "\u0623\u0648\u0644\u0626\u0643"],
  ["\u0627\u0644\u0644\u0630\u064A", "\u0627\u0644\u0630\u064A"],
  ["\u0627\u0644\u0644\u062A\u064A", "\u0627\u0644\u062A\u064A"],
  [" \u0627\u0646\u0634\u0627\u0621 \u0627\u0644\u0644\u0647 ", " \u0625\u0646 \u0634\u0627\u0621 \u0627\u0644\u0644\u0647 "],
  // Tanween Errors
  ["\u0634\u0643\u0631\u0627", "\u0634\u0643\u0631\u0627\u064B"],
  ["\u0639\u0641\u0648\u0627", "\u0639\u0641\u0648\u0627\u064B"],
  ["\u062F\u0627\u0626\u0645\u0627", "\u062F\u0627\u0626\u0645\u0627\u064B"],
  ["\u062C\u062F\u0627", "\u062C\u062F\u0627\u064B"],
  ["\u0645\u0631\u062D\u0628\u0627", "\u0645\u0631\u062D\u0628\u0627\u064B"],
  ["\u0627\u0628\u062F\u0627", "\u0623\u0628\u062F\u0627\u064B"],
  ["\u0627\u064A\u0636\u0627", "\u0623\u064A\u0636\u0627\u064B"]
]);
function localPreCheck(text) {
  const issues = [];
  const regex = /([\u0621-\u064A]+)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const word = match[0];
    const correction = LocalDictionary.get(word);
    if (correction && word !== "\u0639\u0644\u0649") {
      issues.push({
        original: word,
        corrected: correction,
        index: match.index
      });
    }
  }
  return issues;
}

// src/content/App.ts
var DhadApp = class {
  tracker;
  ui;
  badge;
  activeElement = null;
  currentText = "";
  currentContext = null;
  isProcessing = false;
  analysisCache = /* @__PURE__ */ new Map();
  platform = detectPlatform();
  // Live Underline Feature
  overlay;
  liveUnderlineEnabled = false;
  liveQuotaGuard = 1e3;
  // User options (synced from Options page)
  opts = {
    extensionEnabled: true,
    correctionLevel: "normal",
    tashkeelDensity: "none",
    showReasons: true,
    badgePositionMemory: true,
    liveUnderline: false
  };
  constructor() {
    this.ui = new DhadUI();
    this.badge = new DhadBadge(() => this.onBadgeClick());
    this.overlay = new DhadOverlay();
    this.overlay.onUnderlineClick = (issue, rect) => {
      this.ui.showErrors({ corrected_text: issue.corrected, reasons: [issue.reason || "\u062E\u0637\u0623 \u0625\u0645\u0644\u0627\u0626\u064A \u0634\u0627\u0626\u0639"] }, (replacement) => {
        this.applyCorrection(replacement);
        this.overlay.clear();
      }, this.platform === "notion", rect);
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
  loadOptions() {
    const defaults = {
      extensionEnabled: true,
      correctionLevel: "normal",
      tashkeelDensity: "none",
      showReasons: true,
      badgePositionMemory: true,
      liveUnderline: false
    };
    chrome.storage.sync.get({ options: defaults }, (data) => {
      Object.assign(this.opts, data.options);
      this.liveUnderlineEnabled = this.opts.liveUnderline;
      if (!this.opts.extensionEnabled) {
        this.badge.hide();
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "sync" && changes.options) {
        Object.assign(this.opts, changes.options.newValue);
        this.liveUnderlineEnabled = this.opts.liveUnderline;
        if (!this.opts.liveUnderline) this.overlay.clear();
        if (!this.opts.extensionEnabled) {
          this.badge.hide();
          this.ui.hide();
        } else if (this.activeElement) {
          this.badge.show(this.activeElement);
        }
      }
    });
  }
  handleLiveCheck(fullText, activeEl) {
    if (!this.liveUnderlineEnabled || this.liveQuotaGuard < 100) return;
    const localIssues = localPreCheck(fullText);
    if (localIssues.length > 0) {
      const domIssues = [];
      const walker = document.createTreeWalker(activeEl, NodeFilter.SHOW_TEXT, null);
      let currentNode = walker.nextNode();
      let currentOffset = 0;
      while (currentNode) {
        const nodeText = currentNode.nodeValue || "";
        const nodeLen = nodeText.length;
        for (const issue of localIssues) {
          if (issue.index >= currentOffset && issue.index < currentOffset + nodeLen) {
            domIssues.push({
              original: issue.original,
              corrected: issue.corrected,
              node: currentNode,
              startOffset: issue.index - currentOffset,
              endOffset: issue.index - currentOffset + issue.original.length,
              reason: "\u062A\u0635\u062D\u064A\u062D \u0625\u0645\u0644\u0627\u0626\u064A \u062A\u0644\u0642\u0627\u0626\u064A (\u0645\u062D\u0644\u064A)"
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
  }
  bindGlobalKeys() {
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.ui.hide();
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
  onBadgeClick() {
    console.log("[\u0636-DEBUG] onBadgeClick fired | activeElement:", this.activeElement?.tagName, this.activeElement?.className?.slice?.(0, 60));
    console.log("[\u0636-DEBUG] platform:", this.platform, "| currentText length:", this.currentText.length, "| isProcessing:", this.isProcessing);
    if (!this.activeElement) {
      console.warn("[\u0636-DEBUG] \u274C activeElement is NULL \u2014 badge has no target");
      return;
    }
    if (!this.opts.extensionEnabled) {
      console.warn("[\u0636-DEBUG] Extension is disabled in options.");
      return;
    }
    this.isProcessing = false;
    this.ui.hide();
    if (this.platform === "google-docs") {
      console.log("[\u0636-DEBUG] \u27A1 routing to handleGoogleDocsBadgeClick");
      this.handleGoogleDocsBadgeClick();
      return;
    }
    const sel = window.getSelection();
    const selectedText = sel && sel.rangeCount > 0 ? sel.toString().trim() : "";
    if (selectedText && isArabicText(selectedText)) {
      this.currentText = selectedText;
      this.currentContext = { type: "selection", range: sel.getRangeAt(0).cloneRange() };
      this.triggerAnalysis();
      return;
    }
    if (this.currentText.trim()) {
      this.triggerAnalysis();
      return;
    }
    const el = this.activeElement;
    let text = "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      text = el.value || "";
      this.currentContext = { type: "textarea", startIdx: 0, endIdx: text.length };
    } else {
      text = el.innerText || el.textContent || "";
      this.currentContext = { type: "contenteditable_flat" };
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
  handleGoogleDocsBadgeClick() {
    const docEditor = document.querySelector(".kix-appview-editor");
    if (!docEditor) return;
    docEditor.focus?.();
    document.execCommand("copy");
    setTimeout(async () => {
      try {
        const text = await navigator.clipboard.readText();
        console.log("[\u0636-DEBUG] Clipboard read length:", text.length);
        const cleanText = text.trim();
        if (!cleanText || !isArabicText(cleanText)) {
          console.warn("[\u0636-DEBUG] \u274C Clipboard text is empty or not Arabic");
          this.ui.hide();
          return;
        }
        this.currentText = cleanText;
        this.currentContext = { type: "google-docs-selection" };
        console.log("[\u0636-DEBUG] \u2705 Selection captured, triggering analysis");
        this.triggerAnalysis();
      } catch (err) {
        console.error("[\u0636-DEBUG] \u274C Clipboard read failed (needs permission):", err);
        this.ui.hide();
      }
    }, 150);
  }
  triggerAnalysis() {
    console.log("[\u0636-DEBUG] triggerAnalysis | isProcessing:", this.isProcessing, "| activeElement:", !!this.activeElement);
    if (this.isProcessing || !this.activeElement) {
      console.warn("[\u0636-DEBUG] \u274C triggerAnalysis aborted | isProcessing:", this.isProcessing, "| no activeElement:", !this.activeElement);
      return;
    }
    const textToCheck = this.currentText.trim();
    console.log("[\u0636-DEBUG] textToCheck length:", textToCheck.length, "| isArabic:", isArabicText(textToCheck));
    if (!textToCheck) {
      console.warn("[\u0636-DEBUG] \u274C textToCheck is empty");
      return;
    }
    if (!isArabicText(textToCheck)) {
      this.ui.hide();
      return;
    }
    if (this.analysisCache.has(textToCheck)) {
      this.ui.showLoading(this.activeElement);
      const cached = this.analysisCache.get(textToCheck);
      const corrected = cached.corrected_text?.trim();
      if (!corrected || textToCheck === corrected) {
        this.ui.showErrors({}, this.applyCorrection.bind(this));
      } else {
        const isCopyOnly = this.platform === "notion";
        this.ui.showErrors(cached, this.applyCorrection.bind(this), isCopyOnly, () => this.regenerate(), this.opts.showReasons);
      }
      return;
    }
    this.isProcessing = true;
    this.ui.showLoading(this.activeElement);
    const safetyTimer = setTimeout(() => {
      if (this.isProcessing) {
        this.isProcessing = false;
        this.ui.hide();
      }
    }, 12e3);
    try {
      chrome.runtime.sendMessage(
        {
          action: "check_grammar",
          text: textToCheck,
          correctionLevel: this.opts.correctionLevel,
          tashkeelDensity: this.opts.tashkeelDensity
        },
        (response) => {
          clearTimeout(safetyTimer);
          this.isProcessing = false;
          if (chrome.runtime.lastError) {
            console.error("[\u0636-DEBUG] Runtime error:", chrome.runtime.lastError.message);
            this.ui.showErrors({ is_error: true, error_message: "\u062D\u062F\u062B \u062E\u0637\u0623 \u0641\u064A \u0627\u0644\u0627\u062A\u0635\u0627\u0644\u060C \u062A\u0623\u0643\u062F \u0645\u0646 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A." }, () => {
            });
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
              const isCopyOnly = this.platform === "notion";
              this.ui.showErrors(response.corrected, this.applyCorrection.bind(this), isCopyOnly, () => this.regenerate(), this.opts.showReasons);
            }
          } else {
            const errMsg = response?.error || "\u062D\u062F\u062B \u062E\u0637\u0623 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641.";
            this.ui.showErrors({ is_error: true, error_message: errMsg }, () => {
            });
          }
        }
      );
    } catch {
      clearTimeout(safetyTimer);
      this.isProcessing = false;
      this.ui.hide();
    }
  }
  /** Busts the cache for the current text and re-triggers a fresh AI call. */
  regenerate() {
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
  applyCorrection(replacementText) {
    if (!this.activeElement || !this.currentContext) return;
    const originalChunk = this.currentText.trim();
    const ctx = this.currentContext;
    if (ctx.type === "textarea") {
      const el = this.activeElement;
      const val = el.value;
      el.value = val.substring(0, ctx.startIdx) + replacementText + val.substring(ctx.endIdx);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      this.afterApply(originalChunk);
      return;
    }
    if (ctx.type === "selection" && ctx.range) {
      try {
        ctx.range.deleteContents();
        ctx.range.insertNode(document.createTextNode(replacementText));
        const sel = window.getSelection();
        sel?.removeAllRanges();
        this.afterApply(originalChunk);
        return;
      } catch {
      }
    }
    if (ctx.type === "google-docs-selection" || ctx.type === "google-docs-full") {
      navigator.clipboard.writeText(replacementText).then(() => {
        let pasteSuccess = false;
        const iframe = document.querySelector(".docs-texteventtarget-iframe");
        if (iframe && iframe.contentWindow && iframe.contentDocument) {
          iframe.contentWindow.focus();
          pasteSuccess = iframe.contentDocument.execCommand("paste");
        }
        if (!pasteSuccess) {
          const editor = document.querySelector(".kix-appview-editor");
          if (editor) editor.focus();
          pasteSuccess = document.execCommand("paste");
        }
        if (!pasteSuccess) {
          console.warn("[\u0636-DEBUG] Auto-paste blocked by browser security. Falling back to Ctrl+V toast.");
          this.ui.showDocsPasteToast();
        } else {
          console.log("[\u0636-DEBUG] Auto-paste succeeded!");
        }
        this.afterApply(originalChunk);
      }).catch((err) => {
        console.error("[\u0636-DEBUG] Clipboard write failed:", err);
        this.afterApply(originalChunk);
      });
      return;
    }
    if (ctx.type === "google-docs-full" || this.platform === "notion") return;
    if (this.activeElement.isContentEditable) {
      const targetBlock = this.findBlockByText(this.activeElement, originalChunk);
      if (targetBlock) {
        const range = document.createRange();
        range.selectNodeContents(targetBlock);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand("insertText", false, replacementText);
      } else {
        this.activeElement.focus();
        document.execCommand("selectAll", false, void 0);
        document.execCommand("insertText", false, replacementText);
      }
      this.afterApply(originalChunk);
    }
  }
  afterApply(originalChunk) {
    this.analysisCache.delete(originalChunk);
    this.currentText = "";
    this.currentContext = null;
  }
  findBlockByText(editor, targetText) {
    const walk = (node) => {
      const nodeText = (node.innerText || node.textContent || "").trim();
      if (nodeText === targetText && BLOCK_TAGS.includes(node.tagName)) return node;
      for (const child of Array.from(node.children)) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(editor);
  }
};

// src/content.ts
if (document.body) {
  new DhadApp();
}
