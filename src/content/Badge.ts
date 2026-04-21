export class DhadBadge {
  private badge: HTMLDivElement;
  private activeElement: HTMLElement | null = null;
  private onClickCallback: () => void;

  // Drag state
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private initialLeft = 0;
  private initialTop = 0;
  private userMoved = false;
  private manuallyPositioned = false;

  // Position trackers
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private parentScrollListeners: Array<{ el: EventTarget; fn: () => void }> = [];

  constructor(onClick: () => void) {
    this.onClickCallback = onClick;
    this.badge = document.createElement('div');
    this.badge.className = 'dhad-badge';
    this.badge.style.backgroundImage = `url('${chrome.runtime.getURL('icon128.png')}')`;
    this.badge.style.display = 'none';

    // Append to <html> root — avoids any body-level stacking context traps
    document.documentElement.appendChild(this.badge);

    this.injectStyles();
    this.bindDragEvents();
  }

  private bindDragEvents() {
    this.badge.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.userMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      // For position:fixed, current left/top are viewport-relative
      this.initialLeft = parseFloat(this.badge.style.left) || 0;
      this.initialTop = parseFloat(this.badge.style.top) || 0;
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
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

    document.addEventListener('mouseup', () => {
      if (this.isDragging) {
        this.isDragging = false;
        setTimeout(() => { this.userMoved = false; }, 50);
      }
    }, true);

    this.badge.addEventListener('click', (e) => {
      if (this.userMoved) { e.preventDefault(); return; }
      this.onClickCallback();
    });
  }

  public show(element: HTMLElement) {
    const isNewElement = this.activeElement !== element;
    if (isNewElement) {
      this.manuallyPositioned = false;
      this.detachPositionTrackers();
      this.attachPositionTrackers(element);
    }
    this.activeElement = element;
    this.badge.style.display = 'flex';
    // Defer position update to ensure layout is complete (critical for React modals)
    requestAnimationFrame(() => this.updatePosition());
  }

  public hide() {
    this.badge.style.display = 'none';
  }

  private attachPositionTrackers(element: HTMLElement) {
    // 1. ResizeObserver — field changed size
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.manuallyPositioned) this.updatePosition();
    });
    this.resizeObserver.observe(element);

    // 2. IntersectionObserver — field scrolled out of viewport
    this.intersectionObserver = new IntersectionObserver((entries) => {
      const visible = entries[0]?.isIntersecting ?? true;
      if (this.activeElement) {
        this.badge.style.display = visible ? 'flex' : 'none';
      }
      if (visible && !this.manuallyPositioned) this.updatePosition();
    }, { threshold: 0.1 });
    this.intersectionObserver.observe(element);

    // 3. Full ancestor scroll chain — any parent scroll repositions badge
    let el: HTMLElement | null = element.parentElement;
    while (el) {
      const scrollEl = el;
      const fn = () => { if (!this.manuallyPositioned) this.updatePosition(); };
      scrollEl.addEventListener('scroll', fn, { passive: true });
      this.parentScrollListeners.push({ el: scrollEl, fn });
      el = el.parentElement;
    }

    // 4. Window scroll and resize
    const onScroll = () => { if (!this.manuallyPositioned) this.updatePosition(); };
    const onResize = () => { this.manuallyPositioned = false; this.updatePosition(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    this.parentScrollListeners.push({ el: window, fn: onScroll });
    this.parentScrollListeners.push({ el: window, fn: onResize });
  }

  private detachPositionTrackers() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    for (const { el, fn } of this.parentScrollListeners) {
      (el as EventTarget).removeEventListener('scroll', fn);
      (el as EventTarget).removeEventListener('resize', fn);
    }
    this.parentScrollListeners = [];
  }

  /**
   * position:fixed — always relative to viewport, immune to ancestor transforms.
   * No scrollX/scrollY offsets needed.
   */
  private updatePosition() {
    if (!this.activeElement || this.manuallyPositioned) return;
    const rect = this.activeElement.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      // Element not laid out yet — retry next frame
      requestAnimationFrame(() => this.updatePosition());
      return;
    }
    this.badge.style.top = `${rect.bottom - 38}px`;
    this.badge.style.left = `${rect.right - 38}px`;
  }

  private injectStyles() {
    if (document.getElementById('dhad-badge-style')) return;
    const style = document.createElement('style');
    style.id = 'dhad-badge-style';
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
}
