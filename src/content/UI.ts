export class DhadUI {
  private shadow: ShadowRoot;
  private container: HTMLDivElement;
  private header: HTMLDivElement;
  private contentPanel: HTMLDivElement;

  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private initialX = 0;
  private initialY = 0;

  constructor() {
    // Shadow DOM host — isolates all popup styles from the page's CSS
    const shadowHost = document.createElement('div');
    shadowHost.id = 'dhad-shadow-host';
    shadowHost.style.cssText = 'position: static; all: initial;';
    document.body.appendChild(shadowHost);
    this.shadow = shadowHost.attachShadow({ mode: 'open' });

    // Inject styles inside shadow — page CSS cannot reach here
    const style = document.createElement('style');
    style.textContent = this.getStyles();
    this.shadow.appendChild(style);

    this.container = document.createElement('div');
    this.container.className = 'dhad-popup';
    this.container.style.display = 'none';

    this.header = document.createElement('div');
    this.header.className = 'dhad-popup-header';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'تصحيح (ضاد) ✋';

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'header-settings-btn';
    settingsBtn.title = 'الإعدادات';
    settingsBtn.textContent = '⚙️';
    settingsBtn.addEventListener('mousedown', (e) => e.preventDefault());
    settingsBtn.addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });

    this.header.appendChild(titleSpan);
    this.header.appendChild(settingsBtn);

    this.contentPanel = document.createElement('div');
    this.contentPanel.className = 'dhad-popup-body';

    const footer = document.createElement('div');
    footer.className = 'dhad-popup-footer';
    footer.innerHTML = `
      <div class="footer-text" style="display:flex; flex-direction:column; gap:4px; text-align:right;">
        <span>&copy; 2026 ضاد (Dhad). تطوير محمود المهندس.</span>
        <a href="mailto:mohamedabdo1998@gmail.com?subject=الإبلاغ%20عن%20مشكلة%20في%20إضافة%20ضاد" style="color:#d32f2f; text-decoration:none; font-weight:bold;">🐞 الإبلاغ عن مشكلة</a>
      </div>
      <a class="footer-donate" href="https://www.paypal.com/paypalme/mohamedabdo1998" target="_blank" rel="noopener">☕ تبرع لدعم المشروع</a>
    `;

    this.container.appendChild(this.header);
    this.container.appendChild(this.contentPanel);
    this.container.appendChild(footer);
    this.shadow.appendChild(this.container);

    this.bindDragEvents();
  }

  private bindDragEvents() {
    this.header.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      const rect = this.container.getBoundingClientRect();
      this.initialX = window.scrollX + rect.left;
      this.initialY = window.scrollY + rect.top;
      e.preventDefault();
    });

    // mousemove/mouseup must be on document (outside shadow) for smooth drag
    document.addEventListener('mousemove', (e) => {
      if (this.isDragging) {
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        this.container.style.left = `${this.initialX + dx}px`;
        this.container.style.top = `${this.initialY + dy}px`;
      }
    }, true);

    document.addEventListener('mouseup', () => {
      this.isDragging = false;
    }, true);
  }

  public showLoading(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    this.container.style.display = 'block';
    this.container.style.top = `${window.scrollY + rect.top - 80}px`;
    this.container.style.left = `${window.scrollX + rect.left + (rect.width / 2) - 160}px`;
    this.contentPanel.innerHTML = '<div class="loading">جارٍ تحليل الفصحى... ⏳</div>';
  }

  public showErrors(data: any, onApplyCorrection: (replacement: string) => void, showCopyOnly = false, onRegenerate?: () => void, showReasons = true) {
    this.contentPanel.innerHTML = '';

    if (!data.corrected_text) {
      const successDiv = document.createElement('div');
      successDiv.className = 'success-msg';
      successDiv.textContent = 'النص سليم وخالٍ من الأخطاء ✅';
      this.contentPanel.appendChild(successDiv);

      setTimeout(() => {
        this.container.style.transition = 'opacity 0.4s ease';
        this.container.style.opacity = '0';
        setTimeout(() => {
          this.hide();
          this.container.style.opacity = '1';
          this.container.style.transition = '';
        }, 400);
      }, 2500);
      return;
    }

    if (data.is_error) {
      const errBox = document.createElement('div');
      errBox.className = 'err-box';
      const msgDiv = document.createElement('div');
      msgDiv.className = 'error-msg-critical';
      msgDiv.textContent = '❌ خطأ: ' + data.error_message;
      errBox.appendChild(msgDiv);
      this.contentPanel.appendChild(errBox);

      setTimeout(() => {
        this.hide();
      }, 4000);
      return;
    }

    const errBox = document.createElement('div');
    errBox.className = 'err-box';

    const correctedDiv = document.createElement('div');
    correctedDiv.className = 'corrected-text';
    correctedDiv.textContent = data.corrected_text;
    errBox.appendChild(correctedDiv);

    if (data.reasons?.length > 0 && showReasons) {
      const list = document.createElement('ul');
      list.className = 'reasons-list';
      data.reasons.forEach((r: string) => {
        const li = document.createElement('li');
        li.textContent = r;
        list.appendChild(li);
      });
      errBox.appendChild(list);
    }

    if (showCopyOnly) {
      const note = document.createElement('p');
      note.className = 'copy-note';
      note.textContent = '⚠️ Notion لا يدعم الحقن المباشر — انسخ النص وألصقه في المحرر.';
      errBox.appendChild(note);

      const copyBtn = document.createElement('button');
      copyBtn.className = 'btn btn-copy';
      copyBtn.textContent = 'نسخ النص المصحح 📋';
      copyBtn.addEventListener('mousedown', (e) => e.preventDefault());
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(data.corrected_text);
        copyBtn.textContent = 'تم النسخ ✅';
        setTimeout(() => this.hide(), 1500);
      });
      errBox.appendChild(copyBtn);
    } else {
      // ── Feedback Row (Like / Dislike / Regenerate) ──────────────────────
      const feedbackRow = document.createElement('div');
      feedbackRow.className = 'feedback-row';

      // Like button
      const likeBtn = document.createElement('button');
      likeBtn.className = 'btn-feedback btn-like';
      likeBtn.title = 'نتيجة ممتازة 👍';
      likeBtn.innerHTML = '👍';
      likeBtn.addEventListener('mousedown', (e) => e.preventDefault());
      likeBtn.addEventListener('click', () => {
        this.saveFeedback('like', data.corrected_text);
        likeBtn.classList.add('active');
        dislikeBtn.disabled = true;
        regenBtn.disabled = true;
      });

      // Dislike button
      const dislikeBtn = document.createElement('button');
      dislikeBtn.className = 'btn-feedback btn-dislike';
      dislikeBtn.title = 'نتيجة سيئة 👎';
      dislikeBtn.innerHTML = '👎';
      dislikeBtn.addEventListener('mousedown', (e) => e.preventDefault());
      dislikeBtn.addEventListener('click', () => {
        this.saveFeedback('dislike', data.corrected_text);
        dislikeBtn.classList.add('active');
        likeBtn.disabled = true;
      });

      // Regenerate button
      const regenBtn = document.createElement('button');
      regenBtn.className = 'btn-feedback btn-regen';
      regenBtn.title = 'إعادة التصحيح 🔄';
      regenBtn.innerHTML = '🔄';
      regenBtn.addEventListener('mousedown', (e) => e.preventDefault());
      regenBtn.addEventListener('click', () => {
        if (onRegenerate) {
          regenBtn.innerHTML = '⏳';
          regenBtn.disabled = true;
          onRegenerate();
        }
      });

      feedbackRow.appendChild(likeBtn);
      feedbackRow.appendChild(dislikeBtn);
      feedbackRow.appendChild(regenBtn);
      errBox.appendChild(feedbackRow);

      // ── Apply / Ignore Buttons ───────────────────────────────────────────
      const btnGroup = document.createElement('div');
      btnGroup.className = 'btn-group';

      const applyBtn = document.createElement('button');
      applyBtn.className = 'btn btn-apply';
      applyBtn.textContent = 'تطبيق التصحيح';
      applyBtn.addEventListener('mousedown', (e) => e.preventDefault());
      applyBtn.addEventListener('click', () => {
        onApplyCorrection(data.corrected_text);
        this.hide();
      });

      const ignoreBtn = document.createElement('button');
      ignoreBtn.className = 'btn btn-ignore';
      ignoreBtn.textContent = 'تجاهل';
      ignoreBtn.addEventListener('click', () => this.hide());

      btnGroup.appendChild(applyBtn);
      btnGroup.appendChild(ignoreBtn);
      errBox.appendChild(btnGroup);
    }

    this.contentPanel.appendChild(errBox);
  }

  public hide() {
    this.container.style.display = 'none';
  }

  private saveFeedback(type: 'like' | 'dislike', correctedText: string) {
    const key = `dhad_feedback_${Date.now()}`;
    chrome.storage.local.set({
      [key]: { type, correctedText, ts: new Date().toISOString() }
    });
    console.log(`[ض-DEBUG] Feedback saved: ${type}`);
  }

  /**
   * Google Docs: shown after Apply copies text to clipboard.
   * Instructs user to press Ctrl+V to paste into the doc.
   */
  public showDocsPasteToast() {
    this.container.style.display = 'block';
    this.contentPanel.innerHTML = '';

    const toast = document.createElement('div');
    toast.className = 'docs-toast';
    toast.innerHTML = `
      <div class="toast-icon">✅</div>
      <div class="toast-msg">تم نسخ النص المصحح — اضغط <kbd>Ctrl+V</kbd> في المحرر للصقه</div>
    `;
    this.contentPanel.appendChild(toast);

    setTimeout(() => {
      this.container.style.transition = 'opacity 0.4s ease';
      this.container.style.opacity = '0';
      setTimeout(() => {
        this.hide();
        this.container.style.opacity = '1';
        this.container.style.transition = '';
      }, 400);
    }, 3000);
  }

  /** All popup styles live inside Shadow DOM — immune to page CSS resets. */
  private getStyles(): string {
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
        content: 'التقييم:';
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
}
