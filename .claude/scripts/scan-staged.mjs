// The privacy scan of what is STAGED (and of a commit message, when given), before a commit: the repo is public,
// and a push publishes it for good. It reads the lines that text files add, and the whole content of binary files
// (as Latin-1 and as UTF-16, and what they hold inside their compression: a .blend's frames, ZIP entries, a PDF's
// streams, a PNG's compressed text; see unpack-binary.mjs). A .blend once held a folder of the owner's PC that its
// raw bytes did not show.
//
// Nothing private is written in this file. The words come from:
// - this PC and its git: the git user's name and e-mail, the GitHub account in origin's address, the Windows user
//   name and home folder, the PC's own IPv4 addresses and their networks;
// - paths that are private on any PC: a user folder, AppData, OneDrive, the scratch folders of checks; in a binary
//   file every path from a drive's letter on (a .blend named the folder Blender is installed in, until 2026-12-24);
// - .claude/private-words.local.txt, which git ignores: one word or name a line, ~ starts a comment line.
// A word under 6 letters counts only as a word of its own; longer ones anywhere, in any case.
//
//   node .claude/scripts/scan-staged.mjs [message.txt] [--no-release]
//
// With a message, a mark that skips the release ([skip ci] and the like, anywhere in it) is a hit; with
// --no-release its absence is. Exit code 0 when clean. A hit is not always private (a short word inside a longer
// one, a field name in a .blend): look at each and say why it is harmless.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir, networkInterfaces, userInfo } from 'node:os';
import { fileURLToPath } from 'node:url';
import { unpackBinary } from './unpack-binary.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: here }).toString().trim();
const git = (...args) => execFileSync('git', args, { cwd: repo, maxBuffer: 1 << 30 });
const gitValue = (...args) => {
  try {
    return git(...args).toString().trim();
  } catch {
    return '';
  }
};

const args = process.argv.slice(2);
const noRelease = args.includes('--no-release');
const messageFile = args.find((arg) => !arg.startsWith('--'));

// paths that are private on any PC (a scratch folder's full path has one of them too), and mail addresses of the
// usual kind
const personal = /Users[\\/]|AppData|OneDrive(?:[\\/]| - )|Dokumenty|Documents[\\/]Lunet|Temp[\\/]claude|@gmail\.|@outlook\.|@hotmail\./i;

// in a binary file: a path from a drive's letter on, two folders deep at least
const fromDrive = /(?<![A-Za-z])[A-Za-z]:[\\/](?:[\w .()+-]{2,60}[\\/]){2}/;

// the words of this PC and its git
const words = new Set();
const add = (word) => {
  const kept = (word ?? '').trim();
  if (kept.length >= 3) words.add(kept);
};
const name = gitValue('config', 'user.name');
add(name);
for (const part of name.split(/\s+/)) if (part.length >= 4) add(part);
const mail = gitValue('config', 'user.email');
add(mail);
add(mail.split('@')[0]);
add(/github\.com[:/]([^/]+)\//i.exec(gitValue('remote', 'get-url', 'origin'))?.[1]);
add(userInfo().username);
add(homedir());
add(homedir().replaceAll('\\', '/'));
for (const addresses of Object.values(networkInterfaces())) {
  for (const address of addresses ?? []) {
    if (address.family !== 'IPv4' || address.internal) continue;
    add(address.address);
    add(address.address.replace(/\.\d+$/, '.'));   // its network
  }
}

// and the owner's own list, kept on this PC only
const listFile = `${repo}/.claude/private-words.local.txt`;
if (existsSync(listFile)) {
  for (const line of readFileSync(listFile, 'utf8').split('\n')) if (!line.trim().startsWith('~')) add(line);
} else {
  console.log('note: no .claude/private-words.local.txt, so only the words of this PC and its git are looked for');
}

const all = [...new Set([...words].flatMap((word) => [word, word.normalize('NFD')]))];
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const long = all.filter((word) => word.length >= 6);
const lowered = long.map((word) => word.toLowerCase());
const short = all
  .filter((word) => word.length < 6)
  .map((word) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(word)}(?![\\p{L}\\p{N}])`, 'u'));

let hits = 0;
const hit = (kind, where, text) => {
  hits++;
  console.log(`${kind} ${where}: ${text.trim().slice(0, 160)}`);
};
const check = (where, text) => {
  const found = text.match(personal);
  if (found) hit(`PRIVATE PATH ("${found[0]}")`, where, text);
  const low = text.toLowerCase();
  lowered.forEach((word, index) => {
    if (low.includes(word)) hit(`WORD (${long[index].length} letters)`, where, text);
  });
  for (const word of short) if (word.test(text)) hit('SHORT WORD', where, text);
};
const checkBinary = (where, text) => {
  check(where, text);
  const path = text.match(fromDrive);
  if (path) hit(`PATH OF A DRIVE ("${path[0]}")`, where, path[0]);
};

// binary files: their whole staged content (a renamed file comes as "added\tdeleted\t" with an empty name, then
// its old name and its new name)
const numstat = git('diff', '--cached', '--numstat', '-z', '--diff-filter=d').toString('utf8').split('\0');
const binaries = [];
for (let index = 0; index < numstat.length; index++) {
  const entry = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(numstat[index]);
  if (!entry) continue;
  let path = entry[3];
  if (path === '') {
    index += 2;
    path = numstat[index];
  }
  if (entry[1] === '-' && entry[2] === '-') binaries.push(path);
}
let unpacked = 0;
for (const path of binaries) {
  const blob = git('show', `:${path}`);
  checkBinary(`${path} (binary, latin1)`, blob.toString('latin1'));
  checkBinary(`${path} (binary, utf16)`, blob.toString('utf16le'));
  for (const [label, part] of unpackBinary(blob)) {
    if (part === null) {
      hit('UNREAD', path, `${label}: look at it another way`);
      continue;
    }
    unpacked++;
    checkBinary(`${path} (${label}, latin1)`, part.toString('latin1'));
    checkBinary(`${path} (${label}, utf16)`, part.toString('utf16le'));
  }
}
console.log(`${binaries.length} binary files scanned whole, and ${unpacked} parts unpacked from them`);
console.log('pictures: their pixels are not read; look at every picture that changed (paths, addresses, names on screen)');

// text files: the lines they add. --no-textconv: Git for Windows turns a PDF into text for a diff (its astextplain
// helper), which hung for good on a PDF with much text (a schematic of five A3 sheets, 2026-12-23); the PDFs are
// read whole above, as binary files.
const diff = git('diff', '--cached', '-U0', '--no-color', '--no-textconv').toString('utf8').split('\n');
let file = '';
let lines = 0;
for (const line of diff) {
  if (line.startsWith('+++ ')) {
    file = line.slice(6);
    continue;
  }
  if (line.startsWith('+')) {
    lines++;
    check(file, line.slice(1));
  }
}
console.log(`${lines} added lines scanned`);

// the commit message
if (messageFile) {
  const text = readFileSync(messageFile, 'utf8');
  for (const line of text.split('\n')) check('MESSAGE', line);
  const marked = /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|skip-checks/i.test(text);
  if (marked && !noRelease) hit('MESSAGE', 'mark', 'holds a mark that skips the release, anywhere in it counts');
  if (!marked && noRelease) hit('MESSAGE', 'mark', 'has no mark that skips the release: the push would make one');
  console.log('message scanned');
}
console.log(hits === 0 ? 'CLEAN' : `${hits} hit(s)`);
process.exitCode = hits === 0 ? 0 : 1;
