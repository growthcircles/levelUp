import fs from 'fs';
const p = 'src/lib/services/fake-repo.ts';
let c = fs.readFileSync(p, 'utf8');

// Remove orphaned leftover after getWrongAnswersByConfidence method
// Pattern: after the closing brace of that method, there is leftover
// "seen.add(id);\n      out.push(id);\n    }\n  }\n\n\n\n  async saveAttempt"
const marker = '  async saveAttempt(args: {';
const idx = c.indexOf(marker);
if (idx !== -1) {
  // Find the previous '  }' that ends getWrongAnswersByConfidence
  const before = c.slice(0, idx);
  const endMethodIdx = before.lastIndexOf('  }\n');
  if (endMethodIdx !== -1) {
    // Keep everything up to endMethodIdx + 2 (include the \n after })
    const cleaned = before.slice(0, endMethodIdx + 2) + c.slice(idx);
    fs.writeFileSync(p, cleaned);
    console.log('cleaned fake-repo');
  }
} else {
  console.log('marker not found');
}
