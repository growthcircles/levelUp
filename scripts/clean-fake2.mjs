import fs from 'fs';
const p = 'src/lib/services/fake-repo.ts';
const lines = fs.readFileSync(p, 'utf8').split('\r\n');
const out = [];
let i = 0;
while (i < lines.length) {
  if (lines[i].includes('async getWrongAnswersByConfidence')) {
    // copy until we hit the closing '  }' of this method (line trimmed === '  }')
    out.push(lines[i]);
    i++;
    // copy lines until we see a line that is exactly '  }' (the method closing)
    while (i < lines.length) {
      out.push(lines[i]);
      if (lines[i].trim() === '}') {
        // this is the method closing line; keep it and stop
        break;
      }
      i++;
    }
    i++; // skip past that closing line
    // skip until the next line that starts a new method like '  async saveAttempt'
    while (i < lines.length && !lines[i].trim().startsWith('async saveAttempt')) {
      i++;
    }
  } else {
    out.push(lines[i]);
    i++;
  }
}
fs.writeFileSync(p, out.join('\r\n'));
console.log('cleaned');
