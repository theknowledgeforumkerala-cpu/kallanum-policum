import { describe, it, expect } from 'vitest';
import { convertManglishToMalayalam, getMalayalamSuggestions } from '@/lib/i18n/manglish';

describe('Manglish to Malayalam Converter', () => {
  it('converts standard character names accurately', () => {
    expect(convertManglishToMalayalam('Raja')).toBe('രാജാവ്');
    expect(convertManglishToMalayalam('Rajni')).toBe('രാജ്ഞി');
    expect(convertManglishToMalayalam('Manthri')).toBe('മന്ത്രി');
    expect(convertManglishToMalayalam('Sainikan')).toBe('സൈനികൻ');
    expect(convertManglishToMalayalam('Police')).toBe('പോലീസ്');
    expect(convertManglishToMalayalam('Kallan')).toBe('കള്ളൻ');
  });

  it('transliterates custom Manglish words into Malayalam script', () => {
    const out = convertManglishToMalayalam('kaka');
    expect(out).toMatch(/[\u0D00-\u0D7F]+/);
  });

  it('returns ranked Malayalam suggestions', () => {
    const suggestions = getMalayalamSuggestions('raj');
    expect(suggestions).toContain('രാജാവ്');
    expect(suggestions).toContain('രാജ്ഞി');
  });
});
