import Groq from 'groq-sdk';
import dotenv from 'dotenv';

dotenv.config();

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEYS?.split(',')[0], // Taking the first key if comma-separated
});

const SYSTEM_PROMPT = `
You are an expert Arabic proofreader. Your ONLY job is to fix spelling and glaring grammatical errors in the provided Arabic text.
CRITICAL RULES:
1. DO NOT rewrite the sentence. Keep the exact same tone, dialect, and words, just fix the typos.
2. Fix (همزات، التاء المربوطة والهاء، الياء والألف المقصورة).
3. If the text is 100% correct, output the exact same text.
4. Output ONLY the corrected text. No explanations, no introductory phrases (like "Here is the text"). JUST the final Arabic string.
`;

const TEST_CASES = [
  "انا سوف اذهب الي المدرسه غدا", // Needs: أنا سوف أذهب إلى المدرسة غداً
  "هذا الموضوع مهم جدا لاي شخص يبحث عن التطور", // Needs: جداً، لأي
  "ياخي ليش ما ترد علي رسالتي لاني انتظرتك ساعه", // Gulf dialect: should keep dialect but fix: علي -> على، رسالتي -> رسالتي (ok), لاني -> لأني, ساعه -> ساعة
  "مرحبا جميعا، أود أن أشكركم على جهودكم الرائعة.", // 100% correct, should remain identical
];

async function runTests() {
  console.log('🧪 Starting Prompt Engineering Sandbox via Groq (Phase 1)');
  console.log('========================================================\n');

  for (let i = 0; i < TEST_CASES.length; i++) {
    const original = TEST_CASES[i];
    try {
      const response = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: original }
        ],
        temperature: 0.1, // Low temp for deterministic logic
        max_tokens: 150,
      });

      const corrected = response.choices[0]?.message?.content?.trim() || '';
      
      console.log(`Test ${i + 1}:`);
      console.log(`❌ Original : ${original}`);
      console.log(`✅ Corrected: ${corrected}`);
      console.log('--------------------------------------------------------');
    } catch (err) {
      console.error(`Error on Test ${i + 1}:`, err);
    }
  }
}

runTests();
