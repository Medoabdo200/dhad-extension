# ضاد (Dhad) — Arabic Proofreading Chrome Extension

> **بديل Grammarly للغة العربية الفصحى | Free, Zero-Cost, AI-Powered**

---

## 🧠 ما هو ضاد؟

**ضاد** إضافة كروم مجانية تقوم بمراجعة وتصحيح النصوص العربية لغوياً وإملائياً في الوقت الفعلي، مشابهةً لتجربة Grammarly ولكن مبنيةً على نماذج لغوية ضخمة (LLMs) عبر منصة [Groq](https://groq.com) المجانية ونموذج `llama-3.3-70b-versatile`.

**التركيز:** الفصحى الحديثة (Modern Standard Arabic / MSA) حصرياً — لا لهجات.

---

## ✨ المميزات

| الميزة | الوصف |
|---|---|
| 🟢 **أيقونة ذكية** | تظهر تلقائياً عند الكتابة، قابلة للسحب في أي مكان |
| ✍️ **تصحيح لغوي كامل** | تعيد كتابة الفقرة كاملةً بفصحى سليمة |
| 🔬 **أسباب مفصّلة** | قائمة بأسباب التعديلات اللغوية |
| 📦 **تخزين مؤقت ذكي** | لا يتصل بـ Groq مرتين لنفس النص — صفر استنزاف |
| 🔒 **حقن مضمون** | يعمل مع محررات React/Draft.js/ProseMirror دون خسارة بيانات |
| ⚡ **نظام ذكاء هجين** | التبديل تلقائياً بين `Gemma-9B` للسرعة وتوفير الكوتا، و `Llama-70B` للتدقيق المعقد |
| 🔤 **تشكيل حسب الطلب** | يمكنك اختيار مستوى التشكيل (كامل، جزئي، أواخر الكلمات، بدون) |
| 🔴 **تدقيق حي (Live Underline)** | رصد الأخطاء الشائعة محلياً وبسرعة فائقة O(1) ووضع خط أحمر تحتها دون API |
| ⚙️ **إعدادات متكاملة** | صفحة مخصصة للتحكم الدقيق في كافة مزايا الإضافة |
| 🌐 **توافق شامل** | Google Keep، Gemini، X، LinkedIn، Noton، Google Docs |
| 🔑 **مجاني تماماً** | يعتمد على Groq Free Tier — لا رسوم |

---

## 🏗️ المعمارية (Architecture)

```
chrome-extension/
├── src/
│   ├── background.ts          ← Service Worker: Groq API calls
│   ├── content.ts             ← Entry point: instantiates DhadApp
│   ├── manifest.json          ← Extension manifest (MV3)
│   └── content/
│       ├── App.ts             ← Orchestrator: wires Tracker → AI → UI
│       ├── Tracker.ts         ← DOM listener: detects typing, isolates blocks
│       ├── Badge.ts           ← Floating (ض) icon: draggable trigger
│       ├── UI.ts              ← Popup panel: shows results, apply/ignore
│       ├── Overlay.ts         ← (Reserved: future live underline overlay)
│       └── Utils.ts           ← Shared: BLOCK_TAGS, isBlockElement, isArabicText
├── dist/                      ← Compiled output (load this in Chrome)
├── build.js                   ← esbuild config
└── dev_log.md                 ← Engineering journal
```

### تدفق البيانات (Data Flow)

```
[User Types] → Tracker (debounce 1.5s) → Badge.show()
     ↓
[User Clicks Badge] → App.triggerAnalysis()
     ↓
[isArabicText()?] → NO → skip (zero API call)
     ↓ YES
[Cache hit?] → YES → show instantly
[Background.ts Complexity Scorer] 
     │── [Score < 40] ──→ Groq API → gemma2-9b-it 
     └── [Score >= 40] ─→ Groq API → llama-3.3-70b-versatile
     ↓
[Parsed JSON] → { corrected_text, reasons }
     ↓
[UI.showErrors()] → User sees popup
     ↓
[Click Apply] → findBlockByText() → Range.selectNodeContents()
     → execCommand('insertText') → ONLY target block replaced
```

---

## 🚀 التثبيت (Installation)

### المتطلبات
- Node.js 18+
- حساب مجاني على [console.groq.com](https://console.groq.com) للحصول على API Key

### الخطوات

```bash
# 1. استنسخ المستودع
git clone https://github.com/Medoabdo200/anna-agent.git
cd anna-agent/dhad

# 2. ثبّت الاعتماديات
npm install

# 3. أنشئ ملف البيئة
cp .env.example .env
# ثم ضع مفاتيح Groq في GROQ_API_KEYS

# 4. ابنِ المشروع
node build.js

# 5. حمّل الإضافة
# افتح chrome://extensions → وضع المطور → تحميل غير مضغوط → اختر مجلد /dist
```

---

## 🔑 الأذونات المطلوبة (Required Permissions)

عند تثبيت الإضافة، سيطلب المتصفح الأذونات التالية تلقائياً:

| الإذن | السبب |
|---|---|
| `activeTab` | قراءة محتوى الصفحة الحالية |
| `storage` | حفظ الإعدادات محلياً |
| `clipboardWrite` | كتابة النص المصحح في الحافظة — مطلوب لدعم Notion وGoogle Docs |
| `host_permissions: *://*/*` | العمل على جميع المواقع |

> [!NOTE]
> إذن `clipboardWrite` لا يمنح الإضافة صلاحية *قراءة* ما في حافظتك — فقط *الكتابة* إليها عند الطلب (عند الضغط على "تطبيق" في Notion).

---

## 🌐 توافق المنصات (Cross-Site Compatibility)

| المنصة | الدعم | آلية الحقن |
|---|---|---|
| Google Keep | ✅ كامل | `findBlockByText` + `Range.selectNodeContents` |
| Gemini | ✅ كامل | `findBlockByText` + `Range.selectNodeContents` |
| X (Twitter) | ✅ كامل | Draft.js Focus Preservation Lock |
| **LinkedIn** | ✅ كامل | MutationObserver Modal Detection + ancestor walk |
| **Notion** | ✅ كامل | Clipboard API + Paste Simulation |
| **Google Docs** | ✅ كامل | Clipboard Read + iframe ClipboardEvent Auto-Paste Injection |


```env
GROQ_API_KEYS=gsk_xxxx,gsk_yyyy   # مفتاح واحد أو أكثر مفصولة بفاصلة
```

---

## 📐 قرارات هندسية مهمة

### 1. لماذا Full-Text Correction وليس Inline Underlines؟
تتطلب الخطوط التحتية الحية حساب إحداثيات كل كلمة في DOM بدقة متناهية — وهذا يتعارض مع هندسة المواقع المختلفة. اخترنا عرض النص الكامل المصحح في popup واحد لأنه أكثر موثوقية وأسرع.

### 2. لماذا Block-Level Injection وليس selectAll؟
كان `selectAll + insertText` يستدعي إعادة رسم كامل المحرر بواسطة ProseMirror/Draft.js، مما يمحو الفقرات الأخرى. الحل: `findBlockByText()` يبحث في شجرة DOM عن الفقرة المحددة بالنص، يحدد محتواها فقط، ويستبدله دون المساس بالباقي.

### 3. لماذا نظام الذكاء الهجين (Hybrid Intelligence)؟
تخصيص `llama-3.3-70b-versatile` القوي والثقيل حصرياً للمشاكل العميقة ومهمات التشكيل. بينما تتكفل قواعد القواميس المحلية O(1) بالأخطاء الإملائية الشائعة، ويتولى الموديل السريع والمجاني `gemma2-9b-it` تصحيح الجمل القصيرة. هذا يوفر 80% من الكوتا اليومية.

---

## 🔮 خارطة الطريق (Roadmap)

- [x] **Live Underline Overlay** — خطوط تحت الأخطاء مباشرةً في المستند (التدقيق الحي المحلي)
- [x] **Options Page** — لوحة إعدادات للمستخدم (مستوى التدقيق، درجة الرسمية، وكثافة التشكيل)
- [x] **نظام ذكاء هجين** — تقسيم الكوتا على موديلات ذكية بناءً على درجة التعقيد.
- [ ] **Chrome Web Store** — نشر رسمي

---

## 📄 الترخيص

MIT License — استخدم الكود بحرية مع الإشارة للمصدر.


## التحديث (V2.1)
- **نظام الحماية من الهلوسة (Safety Guard):** منع التعديلات غير المنطقية.
- **إعدادات API للإنتاج:** خيار في صفحة الإعدادات لاستخدام مفتاح Groq الخاص بالمستخدم.
- دعم المطورين بواسطة قائمة التبرعات الخاصة.
