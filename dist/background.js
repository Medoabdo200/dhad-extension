// src/background.ts
var _global = typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : void 0;
if (!_global.chrome) {
  _global.chrome = { runtime: { onMessage: { addListener: () => {
  } } } };
}
function needsHighPrecision(text, tashkeelDensity) {
  const isTashkeelRequested = tashkeelDensity !== "none";
  const wordCount = text.trim().split(/\s+/).length;
  const ambiguousRegex = /(?:^|\s)(يعلم|تعلم|نستكشف|يفهم|تفهم|علم|عمل|فهم|ذهب|كتب)(?=\s|$|[.,؟،!])/g;
  const hasAmbiguousWords = ambiguousRegex.test(text);
  const hasNoPunctuation = text.length > 80 && !/[.،؟!;:_\\n]/.test(text);
  return isTashkeelRequested || hasAmbiguousWords || hasNoPunctuation || wordCount > 40;
}
function getModelForText(text, tashkeelDensity) {
  return needsHighPrecision(text, tashkeelDensity) ? "llama-3.3-70b-versatile" : "llama-3.1-8b-instant";
}
function cleanStringForComparison(str) {
  return str.replace(/[^\u0621-\u064A0-9a-zA-Z]/g, "").trim();
}
function isReasonableOutput(original, corrected) {
  if (!corrected) return false;
  const origLen = original.length;
  const corrLen = corrected.length;
  if (corrLen < origLen * 0.5) return false;
  if (corrLen > origLen * 2) return false;
  return true;
}
function buildPrompt(level, tashkeel) {
  const levelInstructions = {
    strict: "\u0623\u0639\u0650\u062F \u0643\u062A\u0627\u0628\u0629 \u0627\u0644\u0646\u0635 \u0628\u0627\u0644\u0643\u0627\u0645\u0644 \u0628\u0641\u0635\u062D\u0649 \u0631\u0635\u064A\u0646\u0629 \u0627\u062D\u062A\u0631\u0627\u0641\u064A\u0629. \u0635\u062D\u0650\u0651\u062D \u0643\u0644 \u062E\u0637\u0623 \u0646\u062D\u0648\u064A \u0648\u0625\u0645\u0644\u0627\u0626\u064A \u0648\u0623\u0633\u0644\u0648\u0628\u064A \u0628\u0644\u0627 \u062A\u0633\u0627\u0647\u0644. \u0627\u0633\u062A\u0628\u062F\u0644 \u0623\u064A \u0645\u0635\u0637\u0644\u062D \u0631\u0643\u064A\u0643 \u0628\u0645\u0635\u0637\u0644\u062D \u0641\u0635\u064A\u062D \u062F\u0642\u064A\u0642.",
    normal: "\u0635\u062D\u0650\u0651\u062D \u0627\u0644\u0623\u062E\u0637\u0627\u0621 \u0627\u0644\u0646\u062D\u0648\u064A\u0629 \u0648\u0627\u0644\u0625\u0645\u0644\u0627\u0626\u064A\u0629 \u0627\u0644\u0648\u0627\u0636\u062D\u0629 \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0639\u0644\u0649 \u0623\u0633\u0644\u0648\u0628 \u0627\u0644\u0643\u0627\u062A\u0628. \u0644\u0627 \u062A\u064F\u0628\u0627\u0644\u063A \u0641\u064A \u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0635\u064A\u0627\u063A\u0629.",
    light: "\u0635\u062D\u0650\u0651\u062D \u0627\u0644\u0623\u062E\u0637\u0627\u0621 \u0627\u0644\u0625\u0645\u0644\u0627\u0626\u064A\u0629 \u0627\u0644\u0648\u0627\u0636\u062D\u0629 \u0641\u0642\u0637 (\u0645\u062B\u0644 \u0627\u0644\u0647\u0645\u0632\u0627\u062A \u0648\u0627\u0644\u062A\u0627\u0621 \u0627\u0644\u0645\u0631\u0628\u0648\u0637\u0629) \u062F\u0648\u0646 \u0627\u0644\u0645\u0633\u0627\u0633 \u0628\u0627\u0644\u0623\u0633\u0644\u0648\u0628 \u0623\u0648 \u0627\u0644\u0635\u064A\u0627\u063A\u0629."
  };
  const tashkeelInstructions = {
    none: "\u0644\u0627 \u062A\u0636\u0639 \u0623\u064A \u062D\u0631\u0643\u0627\u062A \u062A\u0634\u0643\u064A\u0644 \u0639\u0644\u0649 \u0627\u0644\u062D\u0631\u0648\u0641 \u0641\u064A \u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0635\u062D\u062D.",
    endings: "\u0636\u064E\u0639 \u0627\u0644\u062D\u0631\u0643\u0627\u062A \u0639\u0644\u0649 \u0622\u062E\u0631 \u0643\u0644 \u0643\u0644\u0645\u0629 \u0641\u0642\u0637 (\u0625\u0639\u0631\u0627\u0628 \u0627\u0644\u0643\u0644\u0645\u0629) \u062F\u0648\u0646 \u062A\u0634\u0643\u064A\u0644 \u0628\u0642\u064A\u0629 \u0627\u0644\u062D\u0631\u0648\u0641.",
    partial: "\u0636\u064E\u0639 \u062D\u0631\u0643\u0627\u062A \u062A\u0634\u0643\u064A\u0644 \u0639\u0644\u0649 \u0627\u0644\u0645\u0648\u0627\u0636\u0639 \u0627\u0644\u062A\u064A \u0642\u062F \u064A\u0644\u062A\u0628\u0633 \u0646\u0637\u0642\u0647\u0627.",
    full: "\u0636\u064E\u0639 \u062D\u0631\u0643\u0627\u062A \u062A\u0634\u0643\u064A\u0644 \u0643\u0627\u0645\u0644\u0629 \u0639\u0644\u0649 \u062C\u0645\u064A\u0639 \u062D\u0631\u0648\u0641 \u0643\u0644 \u0643\u0644\u0645\u0629."
  };
  return `You are an elite Modern Standard Arabic (\u0627\u0644\u0641\u0635\u062D\u0649) proofreader.

CORRECTION LEVEL: ${levelInstructions[level] || levelInstructions.normal}

TASHKEEL (tashkeel_density="${tashkeel}"): ${tashkeelInstructions[tashkeel] || tashkeelInstructions.none}
Add diacritics according to the density level while keeping Modern Standard Arabic grammar perfect.

Analyze the given text and output ONLY a strictly formatted JSON object.

JSON FORMAT:
{
  "corrected_text": "The full text completely rewritten and corrected",
  "reasons": ["brief reason 1", "brief reason 2"]
}

EXAMPLE:
User: "\u0627\u062D\u0646\u0627 \u0644\u0627\u0632\u0645 \u0646\u062E\u0644\u0635 \u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u062F\u0647 \u0628\u0633\u0631\u0639\u0647"
Output:
{
  "corrected_text": "\u064A\u062C\u0628 \u0639\u0644\u064A\u0646\u0627 \u0625\u0646\u0647\u0627\u0621 \u0647\u0630\u0627 \u0627\u0644\u0645\u0648\u0636\u0648\u0639 \u0628\u0633\u0631\u0639\u0629.",
  "reasons": ["\u062A\u062D\u0648\u064A\u0644 \u0627\u0644\u0636\u0645\u064A\u0631 \u0627\u0644\u0639\u0627\u0645\u064A (\u0627\u062D\u0646\u0627) \u0625\u0644\u0649 \u0636\u0645\u064A\u0631 \u0641\u0635\u064A\u062D.", "\u0627\u0633\u062A\u0628\u062F\u0627\u0644 (\u0644\u0627\u0632\u0645) \u0628\u0640 (\u064A\u062C\u0628)."]
}

IMPORTANT: Return ONLY the JSON object. No Markdown, no text outside the JSON.`;
}
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === "check_grammar") {
    const { text, correctionLevel = "normal", tashkeelDensity = "none" } = request;
    const modelName = getModelForText(text, tashkeelDensity);
    console.log(`[\u0636-DEBUG] Model Selected: ${modelName} | Precision: ${needsHighPrecision(text, tashkeelDensity) ? "High" : "Normal"}`);
    const prompt = buildPrompt(correctionLevel, tashkeelDensity);
    checkGrammar(text, prompt, modelName).then((result) => sendResponse({ success: true, corrected: result })).catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  }
});
async function checkGrammar(text, systemPrompt, modelName) {
  const options = await new Promise((resolve) => {
    chrome.storage.sync.get(["options"], (res) => resolve(res.options || {}));
  });
  const activeApiKey = options.groqApiKey;
  if (!activeApiKey) {
    throw new Error("\u0644\u0645 \u064A\u062A\u0645 \u062A\u0639\u064A\u064A\u0646 \u0645\u0641\u062A\u0627\u062D Groq API. \u064A\u0631\u062C\u0649 \u0625\u0636\u0627\u0641\u062A\u0647 \u0645\u0646 \u0635\u0641\u062D\u0629 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A.");
  }
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${activeApiKey}`
    },
    body: JSON.stringify({
      model: modelName,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text }
      ],
      temperature: 0.1,
      max_tokens: 2e3
    })
  });
  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || "Error communicating with Groq");
  }
  const data = await response.json();
  const rawContent = data.choices[0]?.message?.content?.trim() || '{"corrected_text":""}';
  let parsed;
  try {
    parsed = JSON.parse(rawContent.replace(/\`\`\`json/g, "").replace(/\`\`\`/g, ""));
  } catch (e) {
    throw new Error("Failed to parse AI response");
  }
  if (!isReasonableOutput(text, parsed.corrected_text)) {
    console.warn("[\u0636-DEBUG] Model hallucinated unrealistic sizes. Falling back.");
    parsed.corrected_text = text;
    parsed.reasons = ["\u062A\u0645 \u062A\u062C\u0627\u0647\u0644 \u0627\u0644\u062A\u0635\u062D\u064A\u062D \u0644\u0648\u062C\u0648\u062F \u062A\u063A\u064A\u064A\u0631\u0627\u062A \u063A\u064A\u0631 \u0645\u0646\u0637\u0642\u064A\u0629"];
  }
  if (cleanStringForComparison(text) === cleanStringForComparison(parsed.corrected_text)) {
    parsed.corrected_text = text;
    parsed.reasons = [];
  }
  parsed.quota_remaining = parseInt(response.headers.get("x-ratelimit-remaining-requests") || "1000", 10);
  parsed.model_used = modelName;
  return parsed;
}
export {
  getModelForText,
  needsHighPrecision
};
