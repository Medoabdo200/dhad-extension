// src/options.ts
var DEFAULT_OPTIONS = {
  extensionEnabled: true,
  correctionLevel: "normal",
  tashkeelDensity: "none",
  showReasons: true,
  badgePositionMemory: true,
  liveUnderline: false,
  groqApiKey: ""
};
var el = (id) => document.getElementById(id);
var extensionEnabledEl = el("extensionEnabled");
var showReasonsEl = el("showReasons");
var badgeMemoryEl = el("badgePositionMemory");
var liveUnderlineEl = el("liveUnderline");
var groqApiKeyEl = el("groqApiKey");
var correctionCard = el("correctionCard");
var liveCard = el("liveCard");
var badgeCard = el("badgeCard");
var saveBtn = el("saveBtn");
var resetBtn = el("resetBtn");
var saveStatus = el("saveStatus");
function getRadioValue(name) {
  const checked = document.querySelector(`input[name="${name}"]:checked`);
  return checked?.value ?? "";
}
function setRadioValue(name, value) {
  const target = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (target) target.checked = true;
}
function applyMasterState(enabled) {
  [correctionCard, liveCard, badgeCard].forEach((card) => {
    card.classList.toggle("disabled-overlay", !enabled);
  });
}
function flashSaved() {
  saveStatus.classList.add("visible");
  setTimeout(() => saveStatus.classList.remove("visible"), 2500);
}
function loadOptions() {
  chrome.storage.sync.get({ options: DEFAULT_OPTIONS }, (data) => {
    const opts = { ...DEFAULT_OPTIONS, ...data.options };
    extensionEnabledEl.checked = opts.extensionEnabled;
    showReasonsEl.checked = opts.showReasons;
    badgeMemoryEl.checked = opts.badgePositionMemory;
    liveUnderlineEl.checked = opts.liveUnderline;
    groqApiKeyEl.value = opts.groqApiKey;
    setRadioValue("correctionLevel", opts.correctionLevel);
    setRadioValue("tashkeelDensity", opts.tashkeelDensity);
    applyMasterState(opts.extensionEnabled);
  });
}
function gatherOptions() {
  return {
    extensionEnabled: extensionEnabledEl.checked,
    correctionLevel: getRadioValue("correctionLevel") || "normal",
    tashkeelDensity: getRadioValue("tashkeelDensity") || "none",
    showReasons: showReasonsEl.checked,
    badgePositionMemory: badgeMemoryEl.checked,
    liveUnderline: liveUnderlineEl.checked,
    groqApiKey: groqApiKeyEl.value.trim()
  };
}
function saveOptions() {
  const opts = gatherOptions();
  chrome.storage.sync.set({ options: opts }, () => {
    flashSaved();
  });
}
function resetOptions() {
  if (!confirm("\u0647\u0644 \u062A\u0631\u064A\u062F \u0625\u0639\u0627\u062F\u0629 \u062C\u0645\u064A\u0639 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u0648\u0636\u0639 \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u061F")) return;
  chrome.storage.sync.set({ options: DEFAULT_OPTIONS }, () => {
    loadOptions();
    flashSaved();
  });
}
document.addEventListener("DOMContentLoaded", () => {
  loadOptions();
  extensionEnabledEl.addEventListener("change", () => {
    applyMasterState(extensionEnabledEl.checked);
  });
  saveBtn.addEventListener("click", saveOptions);
  resetBtn.addEventListener("click", resetOptions);
});
