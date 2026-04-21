// @ts-nocheck
const _global = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this);
if (!(_global as any).chrome) {
  (_global as any).chrome = { runtime: { onMessage: { addListener: () => {} } } };
}
declare const chrome: any;
// No default keys are bundled. The user MUST provide their own key in the options page.
export function needsHighPrecision(text: string, tashkeelDensity: string): boolean {
  const isTashkeelRequested = tashkeelDensity !== 'none';
  const wordCount = text.trim().split(/\s+/).length;
  
  // 1. Ambiguous Arabic patterns that typically require deep context
  const ambiguousRegex = /(?:^|\s)(يعلم|تعلم|نستكشف|يفهم|تفهم|علم|عمل|فهم|ذهب|كتب)(?=\s|$|[.,؟،!])/g;
  const hasAmbiguousWords = ambiguousRegex.test(text);

  // 2. Long block without any punctuation (Requires deep semantic parsing)
  const hasNoPunctuation = text.length > 80 && !/[.،؟!;:_\\n]/.test(text);

  // High precision needed if: Tashkeel requested, highly ambiguous, long w/o punctuation, or very long text (>40 words)
  return isTashkeelRequested || hasAmbiguousWords || hasNoPunctuation || wordCount > 40;
}

export function getModelForText(text: string, tashkeelDensity: string): string {
  return needsHighPrecision(text, tashkeelDensity) 
    ? 'llama-3.3-70b-versatile' 
    : 'llama-3.1-8b-instant';
}

function cleanStringForComparison(str: string): string {
  // Strip all non-Arabic letters/numbers to check for structural changes only
  return str.replace(/[^\u0621-\u064A0-9a-zA-Z]/g, '').trim(); 
}

function isReasonableOutput(original: string, corrected: string): boolean {
  if (!corrected) return false;
  
  const origLen = original.length;
  const corrLen = corrected.length;
  
  // Model hallucinated empty string or deleted >50% of the text
  if (corrLen < origLen * 0.5) return false;
  
  // Model hallucinates completely by appending rules/explanations (> 2X length)
  if (corrLen > origLen * 2) return false;

  return true; 
}

function buildPrompt(level: string, tashkeel: string): string {
  const levelInstructions: Record<string, string> = {
    strict:  'أعِد كتابة النص بالكامل بفصحى رصينة احترافية. صحِّح كل خطأ نحوي وإملائي وأسلوبي بلا تساهل. استبدل أي مصطلح ركيك بمصطلح فصيح دقيق.',
    normal:  'صحِّح الأخطاء النحوية والإملائية الواضحة مع الحفاظ على أسلوب الكاتب. لا تُبالغ في تغيير الصياغة.',
    light:   'صحِّح الأخطاء الإملائية الواضحة فقط (مثل الهمزات والتاء المربوطة) دون المساس بالأسلوب أو الصياغة.'
  };

  const tashkeelInstructions: Record<string, string> = {
    none:     'لا تضع أي حركات تشكيل على الحروف في النص المصحح.',
    endings:  'ضَع الحركات على آخر كل كلمة فقط (إعراب الكلمة) دون تشكيل بقية الحروف.',
    partial:  'ضَع حركات تشكيل على المواضع التي قد يلتبس نطقها.',
    full:     'ضَع حركات تشكيل كاملة على جميع حروف كل كلمة.'
  };

  return `You are an elite Modern Standard Arabic (الفصحى) proofreader.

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
User: "احنا لازم نخلص الموضوع ده بسرعه"
Output:
{
  "corrected_text": "يجب علينا إنهاء هذا الموضوع بسرعة.",
  "reasons": ["تحويل الضمير العامي (احنا) إلى ضمير فصيح.", "استبدال (لازم) بـ (يجب)."]
}

IMPORTANT: Return ONLY the JSON object. No Markdown, no text outside the JSON.`;
}

chrome.runtime.onMessage.addListener((request: any, _sender: any, sendResponse: any) => {
  if (request.action === 'check_grammar') {
    const { text, correctionLevel = 'normal', tashkeelDensity = 'none' } = request;
    const modelName = getModelForText(text, tashkeelDensity);
    
    console.log(`[ض-DEBUG] Model Selected: ${modelName} | Precision: ${needsHighPrecision(text, tashkeelDensity) ? 'High' : 'Normal'}`);

    const prompt = buildPrompt(correctionLevel, tashkeelDensity);
    checkGrammar(text, prompt, modelName)
      .then(result => sendResponse({ success: true, corrected: result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

async function checkGrammar(text: string, systemPrompt: string, modelName: string): Promise<any> {
  const options = await new Promise<any>((resolve) => {
    chrome.storage.sync.get(['options'], (res: any) => resolve(res.options || {}));
  });

  const activeApiKey = options.groqApiKey;

  if (!activeApiKey) {
    throw new Error('لم يتم تعيين مفتاح Groq API. يرجى إضافته من صفحة الإعدادات.');
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${activeApiKey}`
    },
    body: JSON.stringify({
      model: modelName,
      response_format: { type: "json_object" },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text }
      ],
      temperature: 0.1,
      max_tokens: 2000,
    })
  });

  if (!response.ok) {
    const err = await response.json();
    throw new Error(err.error?.message || 'Error communicating with Groq');
  }

  const data = await response.json();
  const rawContent = data.choices[0]?.message?.content?.trim() || '{"corrected_text":""}';
  let parsed;
  try {
    parsed = JSON.parse(rawContent.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, ''));
  } catch (e) {
    throw new Error('Failed to parse AI response');
  }

  // 1. Safety Net Fallback
  if (!isReasonableOutput(text, parsed.corrected_text)) {
    console.warn('[ض-DEBUG] Model hallucinated unrealistic sizes. Falling back.');
    parsed.corrected_text = text;
    parsed.reasons = ['تم تجاهل التصحيح لوجود تغييرات غير منطقية'];
  }

  // 2. Overcorrection Guard
  if (cleanStringForComparison(text) === cleanStringForComparison(parsed.corrected_text)) {
    parsed.corrected_text = text;
    parsed.reasons = [];
  }

  parsed.quota_remaining = parseInt(response.headers.get('x-ratelimit-remaining-requests') || '1000', 10);
  parsed.model_used = modelName;
  return parsed;
}

