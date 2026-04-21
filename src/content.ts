import { DhadApp } from './content/App';

// Guard: skip non-document iframes (ads, tracking pixels, etc.)
// A real document frame always has a <body> element.
if (document.body) {
  new DhadApp();
}
