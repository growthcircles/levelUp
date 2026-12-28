import fs from 'fs';
const p = 'src/lib/services/ports.ts';
let c = fs.readFileSync(p, 'utf8');
const startMarker = '  getAnsweredItems(';
const endMarker = '  saveAttempt(args: {';
const si = c.indexOf(startMarker);
const ei = c.indexOf(endMarker);
if (si === -1 || ei === -1) throw new Error('markers missing');
const before = c.slice(0, si);
const after = c.slice(ei);
const middle = `  getAnsweredItems(
    DailyChallengeId: string,
  ): Promise<Record<string, { correct: boolean; confidence: Confidence }>>;

  /**
   * Question ids the learner has answered wrongly, ordered by confidence
   * ("certain" first, then "fairly_sure", then "not_sure"). Only the top 2 are taken
   * per DailyChallenge as repeats; the rest remain available for future days.
   * This ensures a higher proportion of new questions (6) and that repeats are
   * deliberately revisits from high-confidence mistakes.
   */
  getWrongAnswersByConfidence(learnerId: string): Promise<string[]>;

`;
c = before + middle + after;
fs.writeFileSync(p, c);
console.log('rewrote ports region');
