import { describe, it, expect } from 'vitest';
import { LocalDictionary, localPreCheck } from '../src/content/Dictionary';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const datasetPath = resolve(__dirname, './golden_dataset.json');
const dataset: any[] = JSON.parse(readFileSync(datasetPath, 'utf8'));

describe('Tier 0 Local Dictionary', () => {

  it('Ensures no cyclic or conflicting rules exist', () => {
    const keys = Array.from(LocalDictionary.keys());
    const values = Array.from(LocalDictionary.values());
    
    let cyclicCount = 0;
    
    for (const key of keys) {
      const correction = LocalDictionary.get(key);
      if (correction && LocalDictionary.has(correction) && LocalDictionary.get(correction) !== correction) {
        console.error(`[Cyclic Rules Detected] ${key} -> ${correction} -> ${LocalDictionary.get(correction)}`);
        cyclicCount++;
      }
    }
    
    expect(cyclicCount).toBe(0);
  });

  it('Detects expected simple errors from the dataset via localPreCheck', () => {
    // Filter out simple items we expect to be caught locally
    const simpleItems = dataset.filter(i => i.expected_route === 'tier_0_local');
    
    simpleItems.forEach(item => {
      const issues = localPreCheck(item.input);
      // We expect at least one issue detected in local items
      expect(issues.length).toBeGreaterThan(0);
      
      const caughtWords = issues.map(i => i.original);
      console.log(`[Tier 0 Hit] Input: "${item.input}" | Caught: ${caughtWords.join(', ')}`);
    });
  });

});
