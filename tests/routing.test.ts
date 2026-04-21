import { describe, it, expect } from 'vitest';
import { getModelForText } from '../src/background';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Read the golden dataset
const datasetPath = resolve(__dirname, './golden_dataset.json');
const dataset: any[] = JSON.parse(readFileSync(datasetPath, 'utf8'));

describe('Hybrid Intelligence Routing Engine', () => {

  it('should route items accurately without hitting API', () => {
    let correctRoutes = 0;
    
    dataset.forEach((item) => {
      // For legacy golden set updating expected models to llama-8b where gemma was used
      const expectedModel = item.expected_model === 'gemma2-9b-it' ? 'llama-3.1-8b-instant' : item.expected_model;
      const model = getModelForText(item.input, item.tashkeel_density);
      
      const isRouteAccurate = model === expectedModel;
      
      if (isRouteAccurate) correctRoutes++;
      
      // We log mismatches instead of hard failing so we can tune the scorer
      if (!isRouteAccurate) {
        console.warn(`[Routing Mismatch] ID: ${item.id} | Scorer chose: ${model} | Expected: ${item.expected_model}`);
      }
    });

    // We expect the router to be at least 90% accurate mapping rules to expected routes
    const accuracy = (correctRoutes / dataset.length) * 100;
    expect(accuracy).toBeGreaterThanOrEqual(90);
  });

});
