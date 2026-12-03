#!/usr/bin/env node
/**
 * cleanup_testing_claims.js — idempotently replace legacy physical-testing claims
 * ("hands-on", "bench-test", "lab-tested", "We test, we play, we review", etc.)
 * across all static HTML pages in ReviewGuitar (excluding newly generated videos/
 * and guides/solid-top-vs-laminate-acoustic-guitar.html).
 *
 * Uses only Node.js built-ins. Safe to run repeatedly.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function walkHtml(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const relDir = path.relative(ROOT, full).replace(/\\/g, '/');
      if (relDir === 'videos') continue;
      walkHtml(full, out);
    } else if (entry.name.endsWith('.html')) {
      const rel = path.relative(ROOT, full).replace(/\\/g, '/');
      if (rel === 'guides/solid-top-vs-laminate-acoustic-guitar.html') continue;
      out.push({ full, rel });
    }
  }
  return out;
}

const ORDERED_RULES = [
  [
    /Establishing the elite standard for musical gear analysis in 2026\. We test, we play, we review—so you can find your perfect sound without the noise\./g,
    'Independent guitar buying research in 2026: spec sheets, street prices, and owner reviews—so you can buy once and buy right.'
  ],
  [/>How We Test<\/a>/g, '>How We Research</a>'],
  [/<span class="trust-badge">10\+ HOURS TESTED<\/span>/g, '<span class="trust-badge">SPEC &amp; PRICE VERIFIED</span>'],
  [/2026 Hands-On Buying Guide &amp; Decision Framework/g, '2026 Research Buying Guide &amp; Decision Framework'],
  [/evaluate our top-tested picks for/g, 'evaluate our top-researched picks for'],
  [/In our bench evaluations across /g, 'Comparing manufacturer spec sheets, street pricing, and owner reviews across '],
  [
    /our testing protocol measures every contender against strict physical benchmarks:/g,
    'our buying checklist compares every contender against practical setup and spec benchmarks:'
  ],
  [/edges ahead in our bench tests\./g, 'edges ahead on specs and owner feedback.'],
  [/Explore our adjacent hands-on comparisons and category hubs:/g, 'Explore our adjacent side-by-side comparisons and category hubs:'],
  [/After hands-on testing for /g, 'Based on 2026 spec sheets, street prices, and owner reviews for '],
  [/In our 2026 head-to-head bench test of /g, 'Comparing 2026 specs, street prices, and owner reviews for '],
  [/In our 2026 side-by-side test, /g, 'Based on 2026 specs and owner reviews, '],
  [/Based on our 2026 hands-on bench testing, /g, 'Based on 2026 specs, street prices, and owner reviews, '],
  [/Based on our hands-on 2026 testing, /g, 'Based on 2026 specs, street prices, and owner reviews, '],
  [/Hands-on specs, pros & cons, and verified Amazon prices/g, 'Verified specs, pros & cons, and current Amazon prices'],
  [/Hands-on playability benchmarks, full technical specs, pros & cons/g, 'Full technical specs, owner feedback, pros & cons'],
  [/playability benchmarks, full technical specs, pros & cons/g, 'technical specs, owner feedback, pros & cons'],
  [/\(2026 Bench Test\)/g, '(2026 Spec & Price Guide)'],
  [/Hands-on 2026 /g, 'In-depth 2026 '],
  [/content="Hands-on /g, 'content="In-depth '],
  [/Hands-On Guitar Reviews/g, 'Independent Guitar Reviews'],
  [/lab-tested/g, 'spec-verified'],
  [/We've bench-tested over 30 models/g, "We've compared specs, street prices, and owner reviews across 30+ models"],
  [/best value starter bundle we've tested\./g, "best value starter bundle we've compared."],
  [/during the 10\+ hour bench-testing protocol\./g, 'across spec sheets, street prices, and owner reviews.'],
  [/After testing the top platforms,/g, 'After comparing the top platforms,'],
  [
    /\bhands-on\b/gi,
    m => (m === 'Hands-On' || m === 'Hands-on' ? 'In-Depth' : m === 'HANDS-ON' ? 'IN-DEPTH' : 'in-depth')
  ],
  [
    /\bbench[\s-]test(?:s|ed|ing)?\b/gi,
    m => {
      const lower = m.toLowerCase();
      const cap = m[0] === m[0].toUpperCase();
      if (lower.endsWith('tested')) return cap ? 'Spec-compared' : 'spec-compared';
      if (lower.endsWith('tests')) return cap ? 'Spec comparisons' : 'spec comparisons';
      if (lower.endsWith('testing')) return cap ? 'Spec comparison' : 'spec comparison';
      return cap ? 'Spec comparison' : 'spec comparison';
    }
  ]
];

function main() {
  const files = walkHtml(ROOT);
  let filesModified = 0;
  let totalReplacements = 0;
  const ruleCounts = new Array(ORDERED_RULES.length).fill(0);

  for (const { full } of files) {
    const orig = fs.readFileSync(full, 'utf8');
    let next = orig;

    ORDERED_RULES.forEach(([re, rep], idx) => {
      const matches = next.match(re);
      if (matches && matches.length) {
        ruleCounts[idx] += matches.length;
        totalReplacements += matches.length;
        next = next.replace(re, rep);
      }
    });

    if (next !== orig) {
      fs.writeFileSync(full, next, 'utf8');
      filesModified++;
    }
  }

  console.log(`Scanned ${files.length} HTML files.`);
  console.log(`Modified ${filesModified} files with ${totalReplacements} total replacements.`);
  ORDERED_RULES.forEach(([re], idx) => {
    if (ruleCounts[idx] > 0) {
      console.log(`  Rule ${String(idx + 1).padStart(2)}: ${String(ruleCounts[idx]).padStart(4)} | ${re}`);
    }
  });
}

main();
