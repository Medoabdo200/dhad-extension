/**
 * options.ts
 * Manages the Dhad extension settings page. Reads/writes to chrome.storage.sync.
 */

declare const chrome: any;

export interface DhadOptions {
  extensionEnabled: boolean;
  correctionLevel: 'strict' | 'normal' | 'light';
  tashkeelDensity: 'none' | 'endings' | 'partial' | 'full';
  showReasons: boolean;
  badgePositionMemory: boolean;
  liveUnderline: boolean;
  groqApiKey: string;
}

const DEFAULT_OPTIONS: DhadOptions = {
  extensionEnabled: true,
  correctionLevel: 'normal',
  tashkeelDensity: 'none',
  showReasons: true,
  badgePositionMemory: true,
  liveUnderline: false,
  groqApiKey: ''
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const extensionEnabledEl  = el<HTMLInputElement>('extensionEnabled');
const showReasonsEl        = el<HTMLInputElement>('showReasons');
const badgeMemoryEl        = el<HTMLInputElement>('badgePositionMemory');
const liveUnderlineEl      = el<HTMLInputElement>('liveUnderline');
const groqApiKeyEl         = el<HTMLInputElement>('groqApiKey');
const correctionCard       = el('correctionCard');
const liveCard             = el('liveCard');
const badgeCard            = el('badgeCard');
const saveBtn              = el<HTMLButtonElement>('saveBtn');
const resetBtn             = el<HTMLButtonElement>('resetBtn');
const saveStatus           = el('saveStatus');

// ── Helpers ───────────────────────────────────────────────────────────────────
function getRadioValue(name: string): string {
  const checked = document.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null;
  return checked?.value ?? '';
}

function setRadioValue(name: string, value: string) {
  const target = document.querySelector(`input[name="${name}"][value="${value}"]`) as HTMLInputElement | null;
  if (target) target.checked = true;
}

function applyMasterState(enabled: boolean) {
  [correctionCard, liveCard, badgeCard].forEach(card => {
    card.classList.toggle('disabled-overlay', !enabled);
  });
}

function flashSaved() {
  saveStatus.classList.add('visible');
  setTimeout(() => saveStatus.classList.remove('visible'), 2500);
}

// ── Load settings ─────────────────────────────────────────────────────────────
function loadOptions() {
  chrome.storage.sync.get({ options: DEFAULT_OPTIONS }, (data: any) => {
    const opts: DhadOptions = { ...DEFAULT_OPTIONS, ...data.options };

    extensionEnabledEl.checked  = opts.extensionEnabled;
    showReasonsEl.checked        = opts.showReasons;
    badgeMemoryEl.checked        = opts.badgePositionMemory;
    liveUnderlineEl.checked      = opts.liveUnderline;
    groqApiKeyEl.value           = opts.groqApiKey;

    setRadioValue('correctionLevel',  opts.correctionLevel);
    setRadioValue('tashkeelDensity',  opts.tashkeelDensity);

    applyMasterState(opts.extensionEnabled);
  });
}

// ── Gather current UI state ───────────────────────────────────────────────────
function gatherOptions(): DhadOptions {
  return {
    extensionEnabled:    extensionEnabledEl.checked,
    correctionLevel:     (getRadioValue('correctionLevel') || 'normal') as DhadOptions['correctionLevel'],
    tashkeelDensity:     (getRadioValue('tashkeelDensity') || 'none') as DhadOptions['tashkeelDensity'],
    showReasons:         showReasonsEl.checked,
    badgePositionMemory: badgeMemoryEl.checked,
    liveUnderline:       liveUnderlineEl.checked,
    groqApiKey:          groqApiKeyEl.value.trim()
  };
}

// ── Save ──────────────────────────────────────────────────────────────────────
function saveOptions() {
  const opts = gatherOptions();
  chrome.storage.sync.set({ options: opts }, () => {
    flashSaved();
  });
}

// ── Reset ─────────────────────────────────────────────────────────────────────
function resetOptions() {
  if (!confirm('هل تريد إعادة جميع الإعدادات إلى الوضع الافتراضي؟')) return;
  chrome.storage.sync.set({ options: DEFAULT_OPTIONS }, () => {
    loadOptions();
    flashSaved();
  });
}

// ── Wire events ───────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadOptions();

  extensionEnabledEl.addEventListener('change', () => {
    applyMasterState(extensionEnabledEl.checked);
  });

  saveBtn.addEventListener('click', saveOptions);
  resetBtn.addEventListener('click', resetOptions);
});
