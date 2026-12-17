const ROLE_DICTIONARY: Record<string, string> = {
  raja: 'രാജാവ്',
  rajavu: 'രാജാവ്',
  king: 'രാജാവ്',
  rajni: 'രാജ്ഞി',
  rani: 'രാജ്ഞി',
  queen: 'രാജ്ഞി',
  manthri: 'മന്ത്രി',
  mantri: 'മന്ത്രി',
  minister: 'മന്ത്രി',
  sainikan: 'സൈനികൻ',
  soldier: 'സൈനികൻ',
  police: 'പോലീസ്',
  kallan: 'കള്ളൻ',
  thief: 'കള്ളൻ',
  chor: 'കള്ളൻ',
  jasoos: 'ജാസൂസ്',
  spy: 'ജാസൂസ്',
  rajakumaran: 'രാജകുമാരൻ',
  prince: 'രാജകുമാരൻ',
  rajakumari: 'രാജകുമാരി',
  princess: 'രാജകുമാരി',
  kavalakaran: 'കാവൽക്കാരൻ',
  watchman: 'കാവൽക്കാരൻ',
  senapathi: 'സേനാപതി',
  commander: 'സേനാപതി',
  adhyapakan: 'അധ്യാപകൻ',
  teacher: 'അധ്യാപകൻ',
  vyapari: 'വ്യാപാരി',
  merchant: 'വ്യാപാരി',
  karshakan: 'കർഷകൻ',
  farmer: 'കർഷകൻ',
  vaidyan: 'വൈദ്യൻ',
  kavi: 'കവി',
};

const CONSONANTS: [string, string][] = [
  ['ksh', 'ക്ഷ'],
  ['chh', 'ഛ'],
  ['thh', 'ഠ'],
  ['dhh', 'ഢ'],
  ['zh', 'ഴ'],
  ['sh', 'ശ'],
  ['ch', 'ച'],
  ['th', 'ത'],
  ['dh', 'ധ'],
  ['bh', 'ഭ'],
  ['ph', 'ഫ'],
  ['kh', 'ഖ'],
  ['gh', 'ഘ'],
  ['jh', 'ഝ'],
  ['ng', 'ങ'],
  ['nj', 'ഞ'],
  ['nd', 'ണ്ട'],
  ['k', 'ക'],
  ['g', 'ഗ'],
  ['j', 'ജ'],
  ['t', 'ട'],
  ['d', 'ഡ'],
  ['n', 'ന'],
  ['p', 'പ'],
  ['b', 'ബ'],
  ['m', 'മ'],
  ['y', 'യ'],
  ['r', 'ര'],
  ['l', 'ല'],
  ['v', 'വ'],
  ['w', 'വ'],
  ['s', 'സ'],
  ['h', 'ഹ'],
];

const VOWEL_SIGNS: [string, string][] = [
  ['aa', 'ാ'],
  ['ee', 'ീ'],
  ['ii', 'ീ'],
  ['oo', 'ൂ'],
  ['uu', 'ൂ'],
  ['ai', 'ൈ'],
  ['au', 'ൗ'],
  ['a', ''],
  ['i', 'ി'],
  ['u', 'ു'],
  ['e', 'െ'],
  ['o', 'ൊ'],
];

const INDEPENDENT_VOWELS: [string, string][] = [
  ['aa', 'ആ'],
  ['ee', 'ഈ'],
  ['ii', 'ഈ'],
  ['oo', 'ഊ'],
  ['uu', 'ഊ'],
  ['ai', 'ഐ'],
  ['au', 'ഔ'],
  ['a', 'അ'],
  ['i', 'ഇ'],
  ['u', 'ഉ'],
  ['e', 'എ'],
  ['o', 'ഒ'],
];

export function convertManglishToMalayalam(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const exact = ROLE_DICTIONARY[trimmed.toLowerCase()];
  if (exact) return exact;

  return trimmed
    .split(/\s+/)
    .map((word) => {
      const dictHit = ROLE_DICTIONARY[word.toLowerCase()];
      if (dictHit) return dictHit;
      return transliterateWord(word.toLowerCase());
    })
    .join(' ');
}

function transliterateWord(word: string): string {
  let result = '';
  let i = 0;

  while (i < word.length) {
    const slice = word.slice(i);

    const cons = CONSONANTS.find(([latin]) => slice.startsWith(latin));
    if (cons) {
      result += cons[1];
      i += cons[0].length;
      const after = word.slice(i);
      const vowel = VOWEL_SIGNS.find(([v]) => after.startsWith(v));
      if (vowel) {
        result += vowel[1];
        i += vowel[0].length;
      } else if (i < word.length) {
        result += '്';
      }
      continue;
    }

    const indep = INDEPENDENT_VOWELS.find(([v]) => slice.startsWith(v));
    if (indep) {
      result += indep[1];
      i += indep[0].length;
      continue;
    }

    result += word[i];
    i += 1;
  }

  return result;
}

export function getMalayalamSuggestions(input: string): string[] {
  const query = input.trim().toLowerCase();
  if (!query) return [];

  const matches = Object.entries(ROLE_DICTIONARY)
    .filter(([key]) => key.includes(query))
    .map(([, ml]) => ml);

  const transliterated = convertManglishToMalayalam(query);
  const all = transliterated ? [transliterated, ...matches] : matches;
  return Array.from(new Set(all)).slice(0, 5);
}
