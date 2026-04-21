/**
 * Overlay.ts
 * Manages rendering of non-destructive red wavy underlines across active editing fields.
 * Interacts with DOM via Range.getClientRects() to avoid mutating React/Draft spans.
 */

export interface UnderlineIssue {
  original: string;
  corrected: string;
  // Node mapping
  node: Node;
  startOffset: number;
  endOffset: number;
  // Metadata
  reason?: string;
}

export class DhadOverlay {
  private overlayContainer: HTMLElement;
  private currentIssues: UnderlineIssue[] = [];
  
  // Expose a callback so App.ts can trigger the custom UI popup
  public onUnderlineClick?: (issue: UnderlineIssue, rect: DOMRect) => void;

  constructor() {
    this.overlayContainer = document.createElement('div');
    this.overlayContainer.id = 'dhad-overlay-root';
    this.overlayContainer.style.cssText = `
      position: absolute;
      top: 0; left: 0;
      width: 100%; height: 100%;
      pointer-events: none; /* Let clicks pass through except for lines */
      z-index: 999990;
      overflow: visible;
    `;
    
    document.body.appendChild(this.overlayContainer);

    // Watch for scroll/resize to reposition lines dynamically
    window.addEventListener('scroll', () => this.drawOverlays(), { passive: true, capture: true });
    window.addEventListener('resize', () => this.drawOverlays(), { passive: true });
  }

  /**
   * Sets issues and initiates drawing.
   */
  public setIssues(issues: UnderlineIssue[]) {
    this.currentIssues = issues;
    this.drawOverlays();
  }

  /**
   * Clears all drawn underlines and memory.
   */
  public clear() {
    this.currentIssues = [];
    this.overlayContainer.innerHTML = '';
  }

  /**
   * Draws the underlines over the correct DOM positions.
   * Recalculates dynamically based on client bounding rects.
   */
  private drawOverlays() {
    this.overlayContainer.innerHTML = '';

    for (const issue of this.currentIssues) {
      if (!this.isNodeConnected(issue.node)) continue;

      try {
        const range = document.createRange();
        // Fallback for edge cases where DOM mutated
        const maxLen = issue.node.textContent?.length || 0;
        const endOff = Math.min(issue.endOffset, maxLen);
        const startOff = Math.min(issue.startOffset, endOff);
        
        range.setStart(issue.node, startOff);
        range.setEnd(issue.node, endOff);

        const rects = range.getClientRects();
        
        for (let i = 0; i < rects.length; i++) {
          const rect = rects[i];
          // Skip empty rects
          if (rect.width === 0 || rect.height === 0) continue;

          this.drawSquigglyLine(rect, issue);
        }
      } catch (e) {
        // Node state changed or offsets invalid, gracefully ignore
        console.warn('[ض-DEBUG] Overlay Range failed mapping:', e);
      }
    }
  }

  private drawSquigglyLine(rect: DOMRect, issue: UnderlineIssue) {
    const line = document.createElement('div');
    
    // Position using page coordinates (scroll offset included)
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

    // Click handler for popup
    line.addEventListener('mousedown', (e) => {
      e.preventDefault(); // Stop focus stealing
      e.stopPropagation();
      if (this.onUnderlineClick) {
        // Map DOMRect to screen space for popup positioning
        const clickRect = new DOMRect(rect.left, rect.bottom, rect.width, rect.height);
        this.onUnderlineClick(issue, clickRect);
      }
    });

    this.overlayContainer.appendChild(line);
  }

  private isNodeConnected(node: Node): boolean {
    return !!(node.ownerDocument && node.ownerDocument.contains(node));
  }
}
