/** Song language for the Folders "Languages" group. Offline word lists only: no network, no AI model. */
export type SongLanguage = 'nepali' | 'english' | 'hindi';

export const LANGUAGES: Array<{ id: SongLanguage; label: string }> = [
  { id: 'nepali', label: 'Nepali' },
  { id: 'english', label: 'English' },
  { id: 'hindi', label: 'Hindi' },
];

// Words that are common in one language and rare in the other. Both Devanagari and romanized spellings.
const NEPALI_WORDS = new Set([
  'छ', 'छु', 'छौ', 'छन्', 'मेरो', 'तिम्रो', 'तिमी', 'हजुर', 'भयो', 'हुन्छ', 'सँग', 'लाई', 'पनि', 'नेपाल', 'नेपाली', 'गीत', 'माया', 'मन', 'रे',
  'timro', 'timi', 'timilai', 'mero', 'malai', 'hajur', 'cha', 'chha', 'chhu', 'chu', 'chau', 'chhau', 'bhayo', 'huncha', 'hunchha', 'sanga',
  'pani', 'garchu', 'parchha', 'parcha', 'nepal', 'nepali', 'geet', 'lok', 'dohori', 'deuda', 'kathmandu', 'pokhara', 'himal',
  'mayalu', 'kina', 'hamro', 'tyo'
]);
const HINDI_WORDS = new Set([
  'है', 'हैं', 'मैं', 'मेरा', 'मेरी', 'तेरा', 'तेरी', 'तुम', 'तुम्हें', 'हम', 'दिल', 'क्या', 'नहीं', 'था', 'थी', 'से', 'प्यार', 'सनम', 'इश्क', 'ज़िंदगी', 'जिंदगी',
  'tum', 'tumhe', 'tumse', 'tera', 'teri', 'tere', 'mera', 'meri', 'hai', 'hain', 'dil', 'kya', 'nahi', 'nahin', 'pyaar',
  'pyar', 'ishq', 'sanam', 'mohabbat', 'zindagi', 'yaara', 'yaar', 'jaana', 'jaan', 'bollywood', 'hindi', 'aankhein', 'saath', 'kahin',
  'raabta', 'tujhe', 'mujhe', 'humko', 'tumko', 'dilbar', 'sajna', 'mahi', 'kabhi',
]);
// Well-known artists, matched as whole phrases.
const NEPALI_ARTISTS = [
  'narayan gopal', 'sajjan raj vaidya', 'bartika eam rai', 'sushant kc', 'swoopna suman', 'bipul chettri', '1974 ad', 'nepathya',
  'albatross', 'yabesh thapa', 'kali prasad baskota', 'pramod kharel', 'raju lama', 'mongolian heart', 'sugam pokharel',
  'neetesh jung kunwar', 'vten', 'yama buddha', 'trishna gurung', 'ani choying', 'deepak bajracharya', 'anju panta', 'melina rai',
  'rajesh payal rai', 'arthur gunn', 'samir shrestha', 'tribal rain', 'kutumba', 'mukti and revival', 'axix band',
];
const HINDI_ARTISTS = [
  'arijit singh', 'atif aslam', 'shreya ghoshal', 'neha kakkar', 'badshah', 'pritam', 'lata mangeshkar', 'kishore kumar', 'sonu nigam',
  'kumar sanu', 'udit narayan', 'a.r. rahman', 'ar rahman', 'jubin nautiyal', 'shaan', 'vishal mishra', 'darshan raval', 'armaan malik',
  'shankar mahadevan', 'mohit chauhan', 'sunidhi chauhan', 'asha bhosle', 'mohammed rafi', 'mukesh', 'sachet tandon', 'b praak',
  'diljit dosanjh', 'anuv jain', 'prateek kuhad', 'sachin-jigar', 'vishal-shekhar', 'shankar-ehsaan-loy',
];

const DEVANAGARI = /[ऀ-ॿ]/;
const LATIN = /[a-z]/i;

export interface LanguageInput {
  title: string;
  artistName: string;
  albumTitle: string;
  fileName?: string;
}

/** Best guess, or null when the text is in another script (Japanese, Korean…) so no language folder fits. */
export function detectLanguage(t: LanguageInput): SongLanguage | null {
  const text = `${t.title} ${t.artistName} ${t.albumTitle} ${t.fileName ?? ''}`.toLowerCase();
  const words = text.split(/[^\p{L}\p{M}0-9]+/u).filter(Boolean);
  let nepali = 0;
  let hindi = 0;
  for (const w of words) {
    if (NEPALI_WORDS.has(w)) nepali++;
    if (HINDI_WORDS.has(w)) hindi++;
  }
  const phrase = ` ${words.join(' ')} `;
  for (const a of NEPALI_ARTISTS) if (phrase.includes(` ${a} `)) nepali += 3;
  for (const a of HINDI_ARTISTS) if (phrase.includes(` ${a} `)) hindi += 3;
  if (nepali > hindi) return 'nepali';
  if (hindi > nepali) return 'hindi';
  // A tie in Devanagari script leans Nepali; the user corrects it from the song menu.
  if (DEVANAGARI.test(text)) return 'nepali';
  // Only the title decides English: a Japanese album with an English-looking title still counts by its title.
  if (LATIN.test(t.title) && !/[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(t.title)) return 'english';
  return null;
}
