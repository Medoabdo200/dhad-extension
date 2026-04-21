/** Block-level HTML tag names used across Tracker and App. */
export const BLOCK_TAGS = ['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'ARTICLE', 'SECTION'];

/**
 * Universal selector for all editable fields.
 * Covers: textarea, input, contenteditable, LinkedIn role=textbox, ChatGPT, Notion.
 */
export const EDITABLE_SELECTOR = [
  'textarea',
  'input[type="text"]',
  'input[type="search"]',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[role="textbox"]',
  '[aria-multiline="true"]',
  '[data-lexical-editor="true"]',   // LinkedIn's Lexical editor
  '.ql-editor',                      // Quill (LinkedIn older posts)
  '.ProseMirror',                    // ProseMirror (Notion, linear, etc.)
  '.msg-form__contenteditable',      // LinkedIn messages
  '[data-placeholder]'               // Generic rich text fallback
].join(', ');


/** Platform identifiers for platform-specific injection strategies. */
export type Platform = 'linkedin' | 'notion' | 'google-docs' | 'generic';

/**
 * Detects the current platform by hostname.
 * Used by App.ts to select the correct Apply strategy.
 */
export function detectPlatform(): Platform {
  const host = window.location.hostname;
  if (host.includes('linkedin.com')) return 'linkedin';
  if (host.includes('notion.so') || host.includes('notion.site')) return 'notion';
  if (host.includes('docs.google.com')) return 'google-docs';
  return 'generic';
}

/**
 * Returns true if the node is a block-level element, a contenteditable root, or the document.
 */
export function isBlockElement(node: Node): boolean {
  if (node.nodeType === Node.DOCUMENT_NODE) return true;
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as HTMLElement;
  if (el.getAttribute('contenteditable') === 'true') return true;
  return BLOCK_TAGS.includes(el.tagName);
}

/**
 * Returns true if the text contains at least one Arabic Unicode character.
 * Used as a pre-check to skip Groq API calls for non-Arabic content.
 */
export function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/**
 * Walks up the DOM from a given element to find the closest editable ancestor.
 * Needed for LinkedIn's React Modal where the focused element is a wrapper, not the editable.
 */
export function findEditableAncestor(el: HTMLElement, maxDepth = 5): HTMLElement | null {
  let node: HTMLElement | null = el;
  let depth = 0;
  while (node && depth < maxDepth) {
    if (node.tagName === 'TEXTAREA') return node;
    if (node.tagName === 'INPUT' && (node as HTMLInputElement).type === 'text') return node;
    if (node.isContentEditable) return node;
    node = node.parentElement;
    depth++;
  }
  return null;
}
