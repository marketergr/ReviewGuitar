// Parse a long-form narration script (youtube/scripts/*.md) into chapters + narration.
// Conventions (same as the scripts in youtube-strategy-log):
//   ## SECTION            -> HOOK / THE NEVER-BUY LIST / THE 10 BEST / RECAP + CHECKLIST / CTA ...
//   ### Number five: ...  -> one list entry (becomes a YouTube chapter)
//   [B-roll: ...]         -> visual direction for the following narration (never voiced)
//   [Card...] [music sting] [pause]  -> production notes (never voiced)
//   [VERIFY ...]          -> unresolved fact-check marker. Blocks recording until removed.
// Everything after DESCRIPTION / FACT-CHECK / ALTERNATES is not narration.
const fs = require('fs');

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const STOP = /^(DESCRIPTION|FACT-CHECK|ALTERNATES)/i;

function cleanHeading(h) {
  return h.replace(/\s*\(\d+:\d+\s*[–-]\s*\d+:\d+\)\s*$/, '').trim();
}

function parseScript(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  const lines = raw.split('\n');
  const title = (lines.find(l => l.startsWith('# ')) || '# Untitled').slice(2).trim();
  const sections = [];
  const verify = [];
  let listKind = null;      // 'never' | 'best' | null
  let cur = null;
  let broll = null;
  let stopped = false;
  let para = [];

  const flush = () => {
    if (!para.length || !cur) { para = []; return; }
    const text = para.join(' ').replace(/\s+/g, ' ').trim();
    para = [];
    if (!text) return;
    const markers = [...text.matchAll(/\[VERIFY[^\]]*\]/g)].map(m => m[0]);
    markers.forEach(m => verify.push({ chapter: cur.chapter, marker: m }));
    const spoken = text.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
    if (spoken) cur.paragraphs.push({ text: spoken, raw: text, broll, markers });
  };

  for (const line of lines) {
    const L = line.trim();
    if (stopped) break;
    if (L.startsWith('## ')) {
      flush();
      const h = cleanHeading(L.slice(3));
      if (STOP.test(h)) { stopped = true; break; }
      if (/NEVER-BUY|10 WORST|WORST|SKIP LIST|OVERPRICED/i.test(h) && !/RECAP/i.test(h)) { listKind = 'never'; cur = null; continue; }
      if (/WORTH-YOUR-MONEY|WORTH YOUR MONEY|WORTH-EVERY-PENNY|WORTH EVERY PENNY|10 BEST|BEST LIST|WORTH IT|STEAL LIST/i.test(h) && !/RECAP/i.test(h)) { listKind = 'best'; cur = null; continue; }
      listKind = null;
      let chapter = h;
      let kind = 'other';
      if (/^HOOK/i.test(h)) { chapter = 'Intro'; kind = 'hook'; }
      else if (/^RECAP/i.test(h)) { chapter = 'Recap + checklist'; kind = 'recap'; }
      else if (/^CTA/i.test(h)) { kind = 'cta'; chapter = sections.length ? sections[sections.length - 1].chapter : 'Outro'; }
      if (kind === 'cta' && sections.length) { cur = sections[sections.length - 1]; continue; }
      cur = { chapter, kind, rank: null, paragraphs: [] };
      sections.push(cur);
      broll = null;
      continue;
    }
    if (L.startsWith('### ')) {
      flush();
      const h = cleanHeading(L.slice(4));
      const m = h.match(/^Number\s+([\w-]+):\s*(?:the\s+)?(.+)$/i);
      let rank = null, name = h;
      if (m) { rank = NUM[m[1].toLowerCase()] || parseInt(m[1], 10) || null; name = m[2].replace(/^the\s+/i, ''); }
      const label = listKind === 'never' ? `Never buy #${rank}: ${name}` : listKind === 'best' ? `Worth it #${rank}: ${name}` : name;
      cur = { chapter: label, kind: listKind || 'entry', rank, name, paragraphs: [] };
      sections.push(cur);
      broll = null;
      continue;
    }
    if (!cur) continue;
    if (!L) { flush(); continue; }
    if (/^\[B-roll:/i.test(L)) { flush(); broll = L.replace(/^\[B-roll:\s*/i, '').replace(/\]$/, '').trim(); continue; }
    if (/^\[(Card|music sting|pause|Card\/end-screen)/i.test(L)) { flush(); continue; }
    if (/^(>|\*\*Target length|\*\*Before recording)/.test(L)) continue;
    para.push(L);
  }
  flush();
  const words = sections.reduce((a, s) => a + s.paragraphs.reduce((b, p) => b + p.text.split(/\s+/).length, 0), 0);
  return { title, sections: sections.filter(s => s.paragraphs.length), verify, words };
}

module.exports = { parseScript };
