// The contents lists at the top of README.md, MANUAL.md and DEV.md, made from their headings (## and ###) with
// the anchors GitHub gives them: run it after a heading is added, renamed or taken out.
//   node .github/contents.mjs           writes the lists
//   node .github/contents.mjs --check   only says whether a list is out of date (exit code 1)
// A list stands between <!-- contents --> and <!-- /contents -->, under a heading "Contents"; a file without
// them gets both before its first ## heading.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['README.md', 'MANUAL.md', 'DEV.md'];
const check = process.argv.includes('--check');
const START = '<!-- contents: made from the headings by node .github/contents.mjs -->';
const END = '<!-- /contents -->';

/** The words of a heading as GitHub shows them: without the marks of links, code and emphasis. */
function plain(text) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/<[^>]+>/g, '')
    .trim();
}

/**
 * GitHub's anchor of a heading (as github-slugger makes it): small letters; every character that is no
 * letter, mark, digit or connector (_), space or hyphen taken out; spaces become hyphens. A heading whose
 * anchor came before gets -1, -2 and so on.
 */
function anchors() {
  const occurrences = new Map();
  return (text) => {
    const base = text.toLowerCase().replace(/[^\p{L}\p{M}\p{Nd}\p{Nl}\p{Pc} -]/gu, '').replace(/ /g, '-');
    let anchor = base;
    while (occurrences.has(anchor)) {
      occurrences.set(base, occurrences.get(base) + 1);
      anchor = `${base}-${occurrences.get(base)}`;
    }
    occurrences.set(anchor, 0);
    return anchor;
  };
}

/** Every heading outside code blocks, in order: its level, words and anchor. */
function headings(lines) {
  const anchorOf = anchors();
  const found = [];
  let fence = null;
  for (const line of lines) {
    const opens = line.match(/^\s*(```|~~~)/);
    if (opens) {
      if (!fence) fence = opens[1];
      else if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!heading) continue;
    const text = plain(heading[2]);
    found.push({ level: heading[1].length, text, anchor: anchorOf(text) });
  }
  return found;
}

let outOfDate = 0;
for (const name of files) {
  const path = join(root, name);
  const before = readFileSync(path, 'utf8');
  const newline = before.includes('\r\n') ? '\r\n' : '\n';
  let lines = before.split(/\r?\n/);

  // the list, from every heading of the levels 2 and 3 but the list's own
  const list = headings(lines)
    .filter((heading) => (heading.level === 2 || heading.level === 3) && heading.text !== 'Contents')
    .map((heading) => `${heading.level === 3 ? '  ' : ''}- [${heading.text.replace(/([[\]])/g, '\\$1')}](#${heading.anchor})`);

  const start = lines.indexOf(START);
  const end = lines.indexOf(END);
  if (start >= 0 && end > start) {
    lines = [...lines.slice(0, start + 1), ...list, ...lines.slice(end)];
  } else {
    const first = lines.findIndex((line) => /^## /.test(line));
    if (first < 0) throw new Error(`${name} has no ## heading`);
    lines = [...lines.slice(0, first), '## Contents', '', START, ...list, END, '', ...lines.slice(first)];
  }

  const after = lines.join(newline);
  if (after === before) continue;
  outOfDate++;
  if (check) console.log(`${name}: its contents list is out of date`);
  else {
    writeFileSync(path, after);
    console.log(`${name}: contents list written (${list.length} lines)`);
  }
}
if (check && outOfDate) process.exit(1);
if (!outOfDate) console.log('every contents list is up to date');
