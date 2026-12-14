// Run with: node --test src/library/language.test.ts  (Node strips the types)
import test from 'node:test';
import assert from 'node:assert';
import { detectLanguage } from './language.ts';

const song = (title: string, artistName = 'Unknown Artist', albumTitle = 'Unknown Album', fileName?: string) => ({ title, artistName, albumTitle, fileName });

test('Devanagari: Nepali and Hindi words decide, a tie leans Nepali', () => {
  assert.strictEqual(detectLanguage(song('तिम्रो माया')), 'nepali');
  assert.strictEqual(detectLanguage(song('तेरी मेरी कहानी है')), 'hindi');
  assert.strictEqual(detectLanguage(song('सुनको गहना')), 'nepali');
});

test('romanized words and known artists', () => {
  assert.strictEqual(detectLanguage(song('Timro Mayale')), 'nepali');
  assert.strictEqual(detectLanguage(song('Tum Hi Ho', 'Arijit Singh')), 'hindi');
  assert.strictEqual(detectLanguage(song('Gajalu', 'Sajjan Raj Vaidya')), 'nepali');
  assert.strictEqual(detectLanguage(song('Kesariya', 'Unknown Artist', 'Bollywood Hits')), 'hindi');
});

test('other Latin titles are English; other scripts get no folder', () => {
  assert.strictEqual(detectLanguage(song('Earrings', 'Malcolm Todd')), 'english');
  assert.strictEqual(detectLanguage(song('Main Title', 'Hans Zimmer')), 'english', '"main" alone must not mean Hindi');
  assert.strictEqual(detectLanguage(song('Good Night', 'King')), 'english');
  assert.strictEqual(detectLanguage(song('hope', 'dai', 'うみねこのなく頃に')), 'english');
  assert.strictEqual(detectLanguage(song('夜に駆ける', 'YOASOBI')), null);
});
