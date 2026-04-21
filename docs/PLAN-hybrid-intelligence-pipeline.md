# PLAN-hybrid-intelligence-pipeline

## الهدف
تحويل ضاد من استخدام Llama-70B على كل طلب إلى نظام Hybrid ذكي يوفّر 70-80% من الكوتا دون تراجع في الجودة، مع بناء مباشر فوق الكود الموجود.

## الهيكل المعماري (Architecture)

```
[User Text]
     │
     ▼
┌─────────────────────────────┐
│  Tier 0: Local Rule Engine   │  ← Dictionary.ts (موجود) + Regex Rules (جديد)
│  • Spelling: ة/هـ، همزات    │    O(1) — صفر API calls
│  • Simple grammar rules      │
└────────────┬────────────────┘
             │ لو ما اكتفى
             ▼
┌─────────────────────────────┐
│  Tier 1: Complexity Scorer  │  ← ComplexityScorer.ts (جديد)
│  • Word count                │    يقرر: 8B أو 70B
│  • Tashkeel requested?       │
│  • Sentence count            │
│  • Ambiguity markers         │
└────────────┬────────────────┘
       ┌─────┴─────┐
       ▼           ▼
   [Simple]    [Complex]
     8B          70B
  gemma2-9b  llama-3.3-70b
  (فوري)    (تشكيل/معقد)
```

## ملفات التعديل

### [NEW] `src/content/ComplexityScorer.ts`
يحسب درجة تعقيد النص (0–100) ليقرر الـ Tier المناسب.

**معادلة التسجيل:**
```
score = 0
if words > 30: +20
if tashkeel_requested && tashkeel != 'none': +40
if sentences > 3: +15
if has_ambiguous_patterns (e.g., يَعلم/يُعلم): +25
```

**القرار:**
- score < 40 → `gemma2-9b-it` (Groq, مجاني أيضاً)
- score >= 40 → `llama-3.3-70b-versatile`

### [MODIFY] `src/background.ts`
- إضافة `selectModel(text, options)` يستدعي الـ Scorer ويختار الموديل
- تمرير الموديل المحدد لـ `checkGrammar()`
- تسجيل `model_used` في الـ response للتشخيص

### [NEW] `src/content/ComplexityScorer.ts`
كلاس مستقل يُستدعى من Background.

### [MODIFY] `src/content/App.ts`
- تمرير `tashkeelDensity` و `correctionLevel` كمعامل اختيار الموديل

## Tier 0 — إضافات لـ Dictionary.ts
توسيع القاموس بـ 500 حالة (الحالية 40 فقط):
- أنماط همزة الوصل والقطع
- أخطاء الجمع المنتهي بـ ون/ين
- أخطاء المثنى

## معدلات Groq المجانية المستهدفة
| الموديل | RPM | RPD |
|---------|-----|-----|
| llama-3.3-70b-versatile | 30 | 1000 |
| gemma2-9b-it | 30 | 14,400 |

## الفوائد المتوقعة
| الحالة | قبل | بعد |
|--------|-----|-----|
| تصحيح إملائي بسيط | 70B = 1 RPD | محلي = 0 RPD |
| تصحيح نحوي متوسط | 70B = 1 RPD | 8B = خارج لحساب 70B |
| تشكيل كامل | 70B = 1 RPD | 70B = 1 RPD |
| **إجمالي** | **100% من 70B** | **~20% من 70B** |

## خطوات التنفيذ
1. `[ ]` بناء `ComplexityScorer.ts` بمعادلة التسجيل
2. `[ ]` تعديل `background.ts` لاستخدام `selectModel()`
3. `[ ]` توسيع `Dictionary.ts` من 40 إلى 500 حالة
4. `[ ]` اختبار: جملة بسيطة → يذهب لـ 8B / جملة بتشكيل → يذهب لـ 70B
5. `[ ]` تسجيل `[ض-DEBUG] model: gemma|llama` في الـ Console للتحقق

## Verification
- فحص الـ Console: `[ض-DEBUG] model: gemma2-9b-it` للنصوص البسيطة
- فحص الـ Console: `[ض-DEBUG] model: llama-3.3-70b-versatile` للتشكيل الكامل
- مقارنة جودة النتائج بين الموديلين
- مراقبة `quota_remaining` بعد 10 طلبات مقارنةً بالنظام القديم
