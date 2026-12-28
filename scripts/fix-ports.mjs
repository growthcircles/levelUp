import fs from 'fs';
const p = 'src/lib/services/ports.ts';
let c = fs.readFileSync(p, 'utf8');

// Remove corrupted block: from the 'Question ids...' comment through the broken closing signature
const corruptedStart = c.indexOf('  /**\\n   * Question ids the learner has answered wrongly');
const corruptedEnd = c.indexOf('  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;');
if (corruptedStart !== -1 && corruptedEnd !== -1) {
  c = c.slice(0, corruptedStart) + c.slice(corruptedEnd + '  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;'.length);
  console.log('removed corrupted block');
} else {
  console.log('corrupted block not found, checking current');
}

// Ensure getAnsweredItems is correct (should already be after removal)
const fixedGetAnswered = `  getAnsweredItems(
    DailyChallengeId: string,
  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;`;
if (!c.includes(fixedGetAnswered)) {
  c = c.replace(/getAnsweredItems\([\s\S]*?\):/, 'getAnsweredItems(');
  console.log('attempted partial fix');
}

// Insert new method after getAnsweredItems
const newMethod = `

  /**
   * Question ids the learner has answered wrongly, ordered by confidence
   * ("certain" first, then "fairly_sure", then "not_sure"). Only the top 2 are taken
   * per DailyChallenge as repeats; the rest remain available for future days.
   * This ensures a higher proportion of new questions (6) and that repeats are
   * deliberately revisits from high-confidence mistakes.
   */
  getWrongAnswersByConfidence(learnerId: string): Promise<string[]>;
`;
const anchor = '  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;';
const idx = c.indexOf(anchor);
if (idx !== -1) {
  const insertAt = idx + anchor.length;
  c = c.slice(0, insertAt) + newMethod + c.slice(insertAt);
  console.log('inserted new method');
} else {
  console.log('anchor not found');
}

fs.writeFileSync(p, c);
