#!/usr/bin/env node
/**
 * script_to_scenes.js — turn a long-form narration script + video JSON + gear.json
 * into rich typed Editorial scenes.json for the Remotion pipeline.
 *
 *   node tools/script_to_scenes.js v01            # fact-checked script -> pipeline folder (video-<pipelineId>-<slug>)
 *   node tools/script_to_scenes.js v01 --draft    # unverified: write youtube/build/v01/scenes.draft.json + verify report only
 *   node tools/script_to_scenes.js v01 --force    # overwrite an existing scenes.json that already has generated audio
 *
 * Editorial v2 scene layouts emitted:
 *   - hero-broll     (full-bleed studio/I2V/stock visual + clean lower-third)
 *   - verdict-card   (product hero + rank badge + price + animated spec sheet)
 *   - spec-callout   ("WHAT TO CHECK" / "WHO IT'S FOR" / key insight card over B-roll)
 *   - swap-split     ("SKIP THIS -> BUY THIS INSTEAD" side-by-side comparison)
 *   - checklist-card (animated 4-point buyer's checklist + takeaway pattern)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, config, readJSON, loadGear } = require('./lib/site');
const { parseScript } = require('./lib/script');

const [, , vidArg, ...flags] = process.argv;
const DRAFT = flags.includes('--draft');
const FORCE = flags.includes('--force');
if (!vidArg) { console.log('Usage: node tools/script_to_scenes.js <video id, e.g. v01> [--draft] [--force]'); process.exit(0); }

const vfile = fs.readdirSync(path.join(ROOT, 'youtube', 'videos')).find(f => f.startsWith(vidArg + '-') || f === vidArg + '.json');
if (!vfile) { console.error(`No youtube/videos/${vidArg}-*.json`); process.exit(1); }
const video = readJSON(path.join('youtube', 'videos', vfile));
const gear = loadGear();
const parsed = parseScript(path.join(ROOT, video.script));

// ---------- scene splitting: ~18–45 spoken words per scene (≈7–18 s) ----------
const MIN = 18, MAX = 45;
const words = s => s.split(/\s+/).filter(Boolean).length;
function chunk(paragraphs) {
  const out = [];
  let buf = [], brl = null;
  const push = () => { if (buf.length) { out.push({ text: buf.join(' '), broll: brl }); buf = []; } };
  for (const p of paragraphs) {
    const sentences = p.text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [p.text];
    for (const s0 of sentences) {
      const s = s0.trim(); if (!s) continue;
      if (buf.length && words(buf.join(' ') + ' ' + s) > MAX) push();
      if (!buf.length) brl = p.broll;
      buf.push(s);
      if (words(buf.join(' ')) >= MIN && /[.!?]["')\]]*$/.test(s) && words(buf.join(' ')) >= 30) push();
    }
    if (words(buf.join(' ')) >= MIN) push();
  }
  push();
  for (let i = out.length - 1; i > 0; i--) if (words(out[i].text) < 10) { out[i - 1].text += ' ' + out[i].text; out.splice(i, 1); }
  return out;
}

// ---------- helpers: match section -> video entry + gear card ----------
const STYLE = 'photorealistic editorial documentary photography, soft studio lighting, shallow depth of field, clean dark background, no logos, no brand names, no text, 16:9';
const isElectric = video.instrument === 'electric' ||
  [...(video.featured || []), ...(video.contenders || []), ...(video.best || [])].some(x => (gear.items[x.gear] || {}).type === 'electric');
const SHOTS = isElectric
  ? [
      'wide establishing studio shot',
      'medium close-up focusing on pickups, pickguard, and bridge hardware',
      'macro detail of headstock tuners and bolt-on neck joint',
      'angled studio hero view of contoured double-cutaway electric body',
      'close-up of maple fretboard grain and fretwork',
      'overhead flat-lay guitar workshop bench shot'
    ]
  : [
      'wide establishing shot',
      'medium close-up focusing on wood grain and bridge',
      'macro detail of soundhole edge and bracing',
      'angled studio hero view of body contours',
      'close-up of neck heel and fretboard finish',
      'overhead flat-lay inspection shot'
    ];
const MOOD = {
  hook: 'moody dark wood studio',
  never: 'cool slate studio lighting with subtle crimson rim accent',
  best: 'warm golden editorial studio lighting',
  recap: 'clean neutral dark workshop',
  other: 'clean neutral dark studio'
};
const STOCK_QUERIES = isElectric
  ? [
      'electric guitar playing close up hands',
      'electric guitar fretboard solo',
      'guitar factory luthier workshop',
      'electric guitar studio amplifier',
      'musician tuning electric guitar'
    ]
  : [
      'acoustic guitar playing close up hands',
      'guitar fretboard fingers chords',
      'luthier guitar workshop wood',
      'acoustic guitar studio strumming',
      'musician tuning acoustic guitar'
    ];

const unbrand = s => String(s || '').replace(/\b(Martin|Taylor|Yamaha|Fender|Squier|Epiphone|Gibson|Seagull|Rogue|Luna|Ovation|Applause|Guild|Eastman)\b\s*/gi, '').replace(/\s{2,}/g, ' ').trim();

function gearCard(key) {
  if (!key || !gear.items[key]) return null;
  const g = gear.items[key];
  const sp = g.specs || {};
  return {
    key,
    name: g.name,
    price: g.price && g.price.label ? g.price.label : undefined,
    image: `gear/${key}.jpg`,
    specs: {
      top: sp.top || undefined,
      backSides: sp.backSides || sp.back_sides || undefined,
      body: sp.body || undefined,
      scale: sp.scale || undefined,
      electronics: sp.electronics || undefined
    }
  };
}

function entryFor(section) {
  if (section.kind === 'never') {
    return (video.never || []).find(n => Number(n.rank) === Number(section.rank)) || null;
  }
  if (section.kind === 'best') {
    return (video.best || []).find(b => Number(b.rank) === Number(section.rank)) || null;
  }
  return null;
}

function gearFor(section, entry) {
  if (entry && entry.gear && gear.items[entry.gear]) return { key: entry.gear, ...gear.items[entry.gear] };
  const n = (section.name || '').toLowerCase();
  let best = null, len = 0;
  for (const [k, g] of Object.entries(gear.items)) {
    const nm = g.name.toLowerCase().replace(/\s*\(.*\)$/, '');
    const core = nm.split(' ').slice(0, 2).join(' ');
    if ((n.includes(nm) || n.includes(core)) && nm.length > len) { best = { key: k, ...g }; len = nm.length; }
  }
  return best;
}

function shortPullQuote(text, maxWords = 14) {
  const first = text.split(/(?<=[.!?])\s/)[0].replace(/[“”"]/g, '').trim();
  const w = first.split(/\s+/);
  return w.length > maxWords ? w.slice(0, maxWords).join(' ') + '…' : first;
}

function promptFor(scene, section, g, idxInSection, globalIdx) {
  const kindWord = (g && g.type === 'electric') || isElectric ? 'electric guitar' : 'acoustic guitar';
  const body = g ? `${unbrand((g.specs && g.specs.body) || (isElectric ? 'Strat-style' : 'acoustic'))} ${kindWord}` : (isElectric ? 'double-cutaway electric guitar' : 'acoustic guitar');
  // Vary visual focus per beat instead of repeating identical prompts across consecutive scenes
  const rawBroll = idxInSection === 0 && scene.broll ? unbrand(scene.broll) : `${body} craftsmanship detail study`;
  const cleanedBroll = rawBroll.replace(/screenshots? of [^.;]+/gi, `close-up inspection of ${kindWord} craftsmanship`);
  return `${SHOTS[globalIdx % SHOTS.length]}: ${cleanedBroll}. ${MOOD[section.kind] || MOOD.other}. Unbranded generic ${body}, ${STYLE}`;
}

function caption(section, scene, idxInSection, g) {
  if (idxInSection === 0 && (section.kind === 'never' || section.kind === 'best')) {
    const tag = section.kind === 'never' ? 'SKIP' : 'WORTH IT';
    const spec = g && g.specs ? [g.specs.top, g.price && g.price.label].filter(x => x && x !== 'check').join(' · ') : '';
    return `#${section.rank} ${tag}: ${section.name.replace(/,.*$/, '')}${spec ? ' — ' + spec : ''}`;
  }
  return shortPullQuote(scene.text, 9);
}

// ---------- build typed editorial scenes ----------
const pid = String(video.pipelineId).padStart(2, '0');
const scenes = [];
let heroMotionCount = 0;
const MAX_HERO_MOTION = 8;
const contenders = video.contenders || [];
const featured = video.featured || [];
const cmpA = contenders[0] ? gearCard(contenders[0].gear) : (featured[0] ? gearCard(featured[0].gear) : null);
const cmpB = contenders[1] ? gearCard(contenders[1].gear) : (featured[featured.length - 1] ? gearCard(featured[featured.length - 1].gear) : null);

for (const section of parsed.sections) {
  const entry = entryFor(section);
  const g = gearFor(section, entry);
  const gCard = g ? gearCard(g.key) : (entry && entry.name ? { name: entry.name } : null);
  const insteadKey = entry && (entry.instead || (Array.isArray(entry.answers) && entry.answers[0])) || null;
  const insteadCard = insteadKey ? gearCard(insteadKey) : null;
  const verdict = section.kind === 'never' ? 'skip' : section.kind === 'best' ? 'worth' : 'neutral';

  const beats = chunk(section.paragraphs);
  beats.forEach((sc, i) => {
    const n = String(scenes.length + 1).padStart(2, '0');
    const isFirst = i === 0;
    const isLast = i === beats.length - 1;

    let layout = 'hero-broll';
    let headline = '';
    let kicker = '';
    let callout = undefined;
    let sceneGear = undefined;
    let sceneInstead = undefined;
    let checklist = undefined;
    let pattern = undefined;
    let heroMotion = false;
    let stockQuery = undefined;
    let sceneVerdict = verdict;

    if (section.kind === 'hook') {
      if (i === 0) {
        layout = 'hero-broll';
        kicker = 'THE PRICE CONTRADICTION';
        headline = shortPullQuote(sc.text, 11);
        heroMotion = heroMotionCount < MAX_HERO_MOTION;
        if (heroMotion) heroMotionCount++;
      } else if (i === 1) {
        layout = 'spec-callout';
        callout = {
          kicker: 'LOOK CLOSER',
          title: shortPullQuote(sc.text, 13),
          body: sc.text,
          tone: 'amber'
        };
      } else if (isLast && video.format === 'comparison' && cmpA && cmpB) {
        layout = 'swap-split';
        headline = `${cmpA.name} vs ${cmpB.name}`;
        sceneGear = cmpA;
        sceneInstead = cmpB;
      } else if (isLast) {
        layout = 'hero-broll';
        kicker = 'HOW WE PICKED';
        headline = video.seo?.h1 || parsed.title;
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else {
        layout = 'hero-broll';
        kicker = 'WHAT TO WATCH FOR';
        headline = shortPullQuote(sc.text, 11);
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      }
    } else if (section.kind === 'never' || section.kind === 'best') {
      if (isFirst) {
        layout = 'verdict-card';
        headline = entry?.headline || shortPullQuote(sc.text, 10);
        sceneGear = gCard || undefined;
      } else if (isLast && gCard && insteadCard && beats.length >= 2) {
        layout = 'swap-split';
        if (section.kind === 'never') {
          headline = `Skip the ${gCard.name} → Buy the ${insteadCard.name}`;
          sceneGear = gCard;
          sceneInstead = insteadCard;
        } else {
          headline = `Answers the ${insteadCard.name} → Buy the ${gCard.name}`;
          sceneGear = insteadCard;
          sceneInstead = gCard;
        }
      } else if (i === 1) {
        layout = 'spec-callout';
        callout = section.kind === 'never'
          ? {
              kicker: entry?.check ? 'WHAT TO CHECK' : 'THE CATCH',
              title: entry?.check || entry?.headline || shortPullQuote(sc.text, 12),
              body: entry?.fineFor ? `Who it's fine for: ${entry.fineFor}` : undefined,
              tone: 'skip'
            }
          : {
              kicker: 'BEST FOR',
              title: entry?.bestFor || entry?.headline || shortPullQuote(sc.text, 12),
              body: gCard?.price ? `Typical street price: ${gCard.price}` : undefined,
              tone: 'worth'
            };
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else {
        layout = 'hero-broll';
        kicker = section.kind === 'never' ? `#${section.rank} SKIP` : `#${section.rank} WORTH IT`;
        headline = shortPullQuote(sc.text, 11);
        if (Number(section.rank) <= 2 && heroMotionCount < MAX_HERO_MOTION) {
          heroMotion = true;
          heroMotionCount++;
        } else {
          stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
        }
      }
    } else if (section.kind === 'recap') {
      if (isLast && beats.length > 2) {
        layout = 'hero-broll';
        kicker = 'FULL BREAKDOWN & PRICES';
        headline = shortPullQuote(sc.text, 12);
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else if (i === 0 && beats.length > 3) {
        layout = 'spec-callout';
        callout = {
          kicker: 'THE BIG TAKEAWAY',
          title: shortPullQuote(sc.text, 13),
          body: video.pattern || sc.text,
          tone: 'amber'
        };
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else {
        layout = 'checklist-card';
        headline = `Before You Buy: ${(video.checklist || []).length}-Point Checklist`;
        checklist = video.checklist || [];
        pattern = video.pattern || '';
      }
    } else if (video.format === 'comparison') {
      const chLower = section.chapter.toLowerCase();
      const cmpShort = gKey => (gear.items[gKey]?.name || '')
        .toLowerCase()
        .replace(/^(martin|yamaha|fender|squier|epiphone|gibson|taylor|seagull)\s+/i, '')
        .replace(/\s*standard series/i, '');
      const matchesChapter = gKey => {
        const s = cmpShort(gKey);
        return s && (chLower.includes(s) || (s.endsWith('j') && chLower.includes(s.slice(0, -1))));
      };
      const matchedContenders = contenders.filter(c => matchesChapter(c.gear));
      const matchedBonus = (video.honorableMention || []).find(h => matchesChapter(h.gear));

      if (isFirst && matchedContenders.length >= 2) {
        layout = 'swap-split';
        headline = section.chapter;
        sceneGear = gearCard(matchedContenders[0].gear) || undefined;
        sceneInstead = gearCard(matchedContenders[1].gear) || undefined;
      } else if (isFirst && (matchedContenders.length === 1 || matchedBonus)) {
        const pick = matchedContenders[0] || matchedBonus;
        layout = 'verdict-card';
        sceneVerdict = 'worth';
        headline = pick.headline || shortPullQuote(sc.text, 11);
        sceneGear = gearCard(pick.gear) || undefined;
      } else if (isFirst && cmpA && cmpB && /vs|mahogany|rosewood|difference|which|identical|bracing|500|170|size|concert|dreadnought|upgrade|scale|spacing/i.test(chLower)) {
        layout = 'swap-split';
        headline = section.chapter;
        sceneGear = cmpA;
        sceneInstead = cmpB;
      } else if (i % 2 === 1) {
        layout = 'spec-callout';
        callout = {
          kicker: section.chapter.toUpperCase(),
          title: shortPullQuote(sc.text, 13),
          body: sc.text,
          tone: 'amber'
        };
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else {
        layout = 'hero-broll';
        kicker = section.chapter.toUpperCase();
        headline = shortPullQuote(sc.text, 12);
        if (i === 2 && heroMotionCount < 6) {
          heroMotion = true;
          heroMotionCount++;
        } else {
          stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
        }
      }
    } else if (video.format === 'documentary') {
      const chLower = section.chapter.toLowerCase();
      const matchedFeat = featured.find(f => {
        const short = (gear.items[f.gear]?.name || '').toLowerCase().replace(/^squier\s+/i, '').replace(/\s*stratocaster/i, '');
        return chLower.includes(short) || sc.text.toLowerCase().includes(short);
      });
      if (isFirst && /factory|matter|tiers|worth/i.test(chLower) && cmpA && cmpB && cmpA.key !== cmpB.key) {
        layout = 'swap-split';
        headline = `Same OEM Network: ${cmpA.name} vs ${cmpB.name}`;
        sceneGear = cmpA;
        sceneInstead = cmpB;
      } else if (matchedFeat && /tiers|worth|matter/i.test(chLower) && i > 0) {
        layout = 'verdict-card';
        sceneVerdict = 'worth';
        headline = matchedFeat.headline || shortPullQuote(sc.text, 11);
        sceneGear = gearCard(matchedFeat.gear) || undefined;
      } else if (i % 2 === 1) {
        layout = 'spec-callout';
        callout = {
          kicker: section.chapter.toUpperCase(),
          title: shortPullQuote(sc.text, 13),
          body: sc.text,
          tone: 'amber'
        };
        stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
      } else {
        layout = 'hero-broll';
        kicker = section.chapter.toUpperCase();
        headline = shortPullQuote(sc.text, 12);
        if (isFirst && heroMotionCount < 6) {
          heroMotion = true;
          heroMotionCount++;
        } else {
          stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
        }
      }
    } else {
      layout = 'hero-broll';
      kicker = 'FULL LIST & PRICES';
      headline = shortPullQuote(sc.text, 12);
      stockQuery = STOCK_QUERIES[scenes.length % STOCK_QUERIES.length];
    }

    const sceneObj = {
      id: `scene-${n}`,
      chapter: section.chapter,
      caption: caption(section, sc, i, g),
      layout,
      verdict: sceneVerdict,
      ...(section.rank != null ? { rank: section.rank } : {}),
      ...(kicker ? { kicker } : {}),
      ...(headline ? { headline } : {}),
      ...(g ? { gearKey: g.key } : {}),
      ...(sceneGear ? { gear: sceneGear } : {}),
      ...(sceneInstead ? { insteadGear: sceneInstead } : {}),
      ...(callout ? { callout } : {}),
      ...(checklist ? { checklist } : {}),
      ...(pattern ? { pattern } : {}),
      ...(heroMotion ? { heroMotion: true } : {}),
      ...(stockQuery ? { stockQuery } : {}),
      image: `scenes/reviewsguitars/video-${pid}/scene-${n}.png`,
      audio: `audio/reviewsguitars/video-${pid}/scene-${n}.mp3`,
      audioStartSeconds: 0,
      durationInSeconds: Math.ceil(words(sc.text) / ((config.wordsPerMinute || 150) / 60)) + 0.5,
      status: 'pending',
      script: sc.text,
      prompt: promptFor(sc, section, g, i, scenes.length)
    };
    scenes.push(sceneObj);
  });
}

const totalSec = scenes.reduce((a, s) => a + s.durationInSeconds, 0) + (config.introSeconds || 2.5) + 4;
const chars = scenes.reduce((a, s) => a + s.script.length, 0);
const layoutCounts = scenes.reduce((m, s) => ((m[s.layout] = (m[s.layout] || 0) + 1), m), {});
const skippedAiCount = scenes.filter(s => !s.heroMotion && (s.stockQuery || ['verdict-card', 'swap-split', 'checklist-card'].includes(s.layout))).length;

console.log(`${video.id} "${parsed.title}" [Editorial v2]`);
console.log(`  ${parsed.sections.length} chapters · ${scenes.length} scenes · ${parsed.words} spoken words · ~${(totalSec / 60).toFixed(1)} min`);
console.log(`  layouts: ${Object.entries(layoutCounts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
console.log(`  cost check: ~${scenes.length - skippedAiCount} AI stills (${skippedAiCount} skipped via cards/stock) · ${heroMotionCount} hero I2V clips · ~${chars.toLocaleString()} ElevenLabs chars`);
const minTarget = video.format === 'comparison' ? 8 : 12;
if (totalSec / 60 < minTarget) console.log(`  length: under the ${minTarget} min target — check the rendered duration; add depth only with facts you can verify.`);

// ---------- gate: no open [VERIFY] markers, every product verified, and the video signed off ----------
const reportDir = path.join(ROOT, 'youtube', 'build', video.id);
const gearKeys = [...new Set([
  ...(video.never || []).flatMap(n => [n.gear, n.instead]),
  ...(video.best || []).map(b => b.gear),
  ...(video.contenders || []).map(c => c.gear),
  ...(video.honorableMention || []).map(h => h.gear),
  ...(video.featured || []).map(f => f.gear)
].filter(Boolean))];
const gearMissing = gearKeys.filter(k => !gear.items[k]);
const gearUnverified = gearKeys.filter(k => gear.items[k] && (gear.items[k].verify || {}).status !== 'verified');
const fc = video.factCheck || {};
const signedOff = fc.status === 'verified';
if (parsed.verify.length || gearMissing.length || gearUnverified.length || !signedOff) {
  const byChapter = {};
  for (const v of parsed.verify) (byChapter[v.chapter] = byChapter[v.chapter] || []).push(v.marker);
  const sections = Object.entries(byChapter).map(([c, ms]) => `## ${c}\n${ms.map(m => `- [ ] ${m.replace(/^\[VERIFY:?\s*|\]$/g, '') || 'verify the claim in this sentence'}`).join('\n')}`);
  if (gearMissing.length || gearUnverified.length) sections.push(`## Products (youtube/gear.json)\n${[...gearMissing.map(k => `- [ ] \`${k}\` is not in gear.json`), ...gearUnverified.map(k => `- [ ] \`${k}\` (${gear.items[k].name}): verify.status is "${(gear.items[k].verify || {}).status}"`)].join('\n')}`);
  if (!signedOff) sections.push(`## Sign-off\n- [ ] factCheck.status is "${fc.status}" in youtube/videos/${vfile}${fc.notes ? `\n\n> ${fc.notes}` : ''}`);
  const md = `# Fact-check list — ${video.id}: ${parsed.title}\n\nGenerated ${new Date().toISOString().slice(0, 10)}. Resolve each item in \`${video.script}\` (fix the sentence, then delete the [VERIFY] marker). If a check overturns a pick, swap the guitar — don't soften the claim.\n\n${sections.join('\n\n')}\n\nWhen everything above is done: set each product's \`verify.status\` to \`"verified"\` (with sources) in youtube/gear.json, set \`factCheck.status\` to \`"verified"\` in youtube/videos/${vfile}, then run \`node tools/script_to_scenes.js ${video.id}\`.\n`;
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, 'verify-report.md'), md);
  if (DRAFT) {
    fs.writeFileSync(path.join(reportDir, 'scenes.draft.json'), JSON.stringify(scenes, null, 2));
    console.log(`\n  DRAFT written: youtube/build/${video.id}/scenes.draft.json (the pipeline only reads scenes.json, so this can't be rendered by accident)`);
  }
  if (parsed.verify.length) console.log(`  ${parsed.verify.length} [VERIFY] markers open`);
  if (gearMissing.length) console.log(`  products missing from gear.json: ${gearMissing.join(', ')}`);
  if (gearUnverified.length) console.log(`  products not verified: ${gearUnverified.join(', ')}`);
  if (!signedOff) console.log(`  factCheck.status is "${fc.status}" (needs "verified")`);
  console.log(`  -> youtube/build/${video.id}/verify-report.md`);
  console.log(`\n  BLOCKED: not writing to the pipeline until the fact-check is signed off.`);
  process.exit(DRAFT ? 0 : 1);
}
if (fs.existsSync(path.join(reportDir, 'verify-report.md'))) fs.unlinkSync(path.join(reportDir, 'verify-report.md'));

// ---------- write to the pipeline ----------
const chanDir = path.join(config.pipelineDir, 'My Channels', config.pipelineChannel);
if (!fs.existsSync(chanDir)) { console.error(`Pipeline channel folder not found: ${chanDir} (set pipelineDir in youtube/config.json)`); process.exit(1); }
const existing = fs.readdirSync(chanDir).find(d => d.startsWith(`video-${pid}-`));
const folder = path.join(chanDir, existing || `video-${pid}-${video.slug}`);
fs.mkdirSync(folder, { recursive: true });
const scenesPath = path.join(folder, 'scenes.json');
if (fs.existsSync(scenesPath) && !FORCE) {
  const old = JSON.parse(fs.readFileSync(scenesPath, 'utf8'));
  if (old.some(s => s.status === 'ok')) { console.error(`\n  ${scenesPath} already has generated audio. Re-run with --force to replace it (and delete the old audio/images for video ${pid} so they regenerate).`); process.exit(1); }
}
fs.writeFileSync(scenesPath, JSON.stringify(scenes, null, 2));
const y = video.youtube || {};
const th = y.thumbnail || {};
const thumbLayout = th.layout || (video.format === 'comparison' ? 'comparison' : /\//.test(th.text || '') ? 'split' : 'warning');
const thumbSpec = {
  layout: thumbLayout,
  headline: th.headline || th.text || (video.format === 'comparison' ? 'WORTH THE UPGRADE?' : 'AVOID THEM!'),
  ...(th.subHeadline ? { subHeadline: th.subHeadline } : {}),
  ...(th.kicker ? { kicker: th.kicker } : {}),
  ...(th.badge ? { badge: th.badge } : {}),
  ...(th.leftTitle ? { leftTitle: th.leftTitle } : cmpA ? { leftTitle: cmpA.name.replace(/^(Martin|Yamaha|Fender|Squier|Epiphone)\s+/i, '').replace(/\s*Standard Series/i, '') } : {}),
  ...(th.leftPrice ? { leftPrice: th.leftPrice } : cmpA?.price ? { leftPrice: cmpA.price.replace(/^~/, '') } : {}),
  ...(th.rightTitle ? { rightTitle: th.rightTitle } : cmpB ? { rightTitle: cmpB.name.replace(/^(Martin|Yamaha|Fender|Squier|Epiphone)\s+/i, '').replace(/\s*Standard Series/i, '') } : {}),
  ...(th.rightPrice ? { rightPrice: th.rightPrice } : cmpB?.price ? { rightPrice: cmpB.price.replace(/^~/, '') } : {}),
  showArrow: th.showArrow !== false
};
fs.writeFileSync(path.join(folder, 'thumbnail-spec.json'), JSON.stringify(thumbSpec, null, 2));
fs.writeFileSync(path.join(folder, 'VIDEO.md'), `# Video ${pid} — ${y.title}

- **Channel:** ${config.pipelineChannel}
- **Status:** 🟡 Pending Generation
- **Series id:** ${video.id} (youtube/videos/${vfile})
- **Companion page:** ${config.site}/videos/${video.slug}
- **Upload kit:** ReviewGuitar/youtube/kits/${video.id}-${video.slug}.md

## Production checklist
- [ ] Voiceover audio generated
- [ ] Gear media synced & stock/AI assets generated
- [ ] Audio durations patched into scenes.json
- [ ] Thumbnail generated (\`thumbnail-raw.png\` + bold high-CTR \`thumbnail-final.jpg\`)
- [ ] Remotion render complete
- [ ] Watched end to end (no mispronounced model names, no fake logos in images)

## Thumbnail
- **Layout:** ${thumbSpec.layout}
- **Text overlay (auto-composited to \`thumbnail-final.jpg\`):** ${thumbSpec.headline}
- **Image Generation Prompt:** ${th.prompt || ''}
`);
console.log(`\n  Wrote ${scenes.length} editorial scenes + thumbnail-spec.json -> ${folder}`);
console.log(`  Next: cd "${config.pipelineDir}" && node pipeline.js --channel ${config.pipelineChannel} --video ${video.pipelineId} --action all`);
console.log(`  Then: node tools/build_videos.js   (reads the real durations -> chapters in the kit and on the page)`);
