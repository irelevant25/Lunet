# Git, versions and releases

The repo is on GitHub and **public**. The steps are in the release and preflight skills
(`.claude/skills/`); this page says why they are as they are.

## The owner's rules

- Commit and push only when the owner says so, and each commit needs its own word: "commit and push" covers the
  changes of that moment, not work done later in the same turn.
- Straight on `main`: no branches, no pull requests (their choice for a one-person project, 2026-11-19).
- "(new version)" means a push that makes a release; "(no new version)" means `[skip ci]` in the message.
- A commit the users need not read about (plan documents such as `RIVALS.html`) carries the trailer
  `Release-Notes: none`.
- History is not rewritten. Once, at the owner's word, a pushed commit was taken back with a force push; their
  other clones then need `git fetch` and `git reset --hard origin/main`.

## Versions

- `backend/Version.props` says 0.1.0; the release workflow stamps 0.1.<number of commits on main>.
  `node publish.mjs --print-version` (after `git fetch --tags origin`) shows what the next push will be. Every
  commit counts, so two commits in one push skip a number (0.1.59 never came out).
- A desk looks at the newest release and offers its update. Since 0.1.71 it looks for the file named by
  `AppUpdate.AssetName` ("Lunet.exe"), whatever its own file is called. Releases 0.1.71 and 0.1.72 also carried a
  copy named Lumenet.exe for desks from before the rename; since 0.1.73 there is Lunet.exe alone, and a desk on
  Lumenet 0.1.67 or older (0.1.68 to 0.1.70 never came out) is updated by hand.

## The release run

- `.github/workflows/release.yml` runs on every push to `main` whose head commit has no skip mark. GitHub looks
  for the mark (`[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]`, `[actions skip]`) anywhere in the head
  commit's message, the body too, so a release message must never quote one.
- Three jobs since 2026-12-22 (the review's S3). `windows`: the tests, Lunet.exe and the notes; `linux` beside it,
  on Ubuntu: the box simulator (`make -C firmware/sim`), ALSA, the desk program's tests, then `publish.mjs --linux
  arm64,x64`. Both may only read the repository (the packages of the page run scripts of their own at install,
  and the checkout keeps no token) and hand their files over as artifacts. `publish`, after both, is the only job
  that may write: it installs nothing and puts every file out at once in a new release, with `SHA256SUMS.txt`. A
  failed Linux job leaves Lunet.exe alone in the release. A run of the same commit again never replaces a file
  that is out: it only adds the files the release lacks, and makes the checksums again from the release's files.
- The update of a desk takes Lunet.exe only with GitHub's SHA-256 of it and only from GitHub's hosts
  (`AppUpdate.WhyNotOffered`, `IsGitHub`).
- The notes come from `.github/release-notes.mjs`: the subjects and bodies of the commits since the last release,
  without skip marks in titles, without commits marked `Release-Notes: none`. `node .github/release-notes.mjs
  v0.1.<N>` shows them before a push.
- Lunet.exe is about 67 MB since the light lists are built in; the Linux packages about 47 and 49 MB.

## Lessons

- Write the commit message to a file and use `git commit -F`: with `-m` and a PowerShell here-string, a double
  quote inside split the argument, the commit failed, and the push after it said "Everything up-to-date".
- Take git's output into a variable before cutting it: a pipe into `Select-Object -First 2` ended early and
  turned a made commit into exit code -1.
- The GitHub API finds a run by `head_sha` only with the full 40-character id. Windows' curl needs
  `--ssl-no-revoke` (and a User-Agent); without a login it allows 60 calls an hour. `gh` avoids both.
- The Linux tests hung once (2026-12-09, more than an hour against 3 minutes); a re-run of the failed job passed.
  The workflow has no timeout of its own (GitHub's default is 6 hours); a hang timeout was offered and waits for
  the owner's word.
- A timing test of the box link failed once on GitHub's slower runners (2026-12-12): the test now waits for the
  levels instead of looking once.
- A new script under `linux/` needs `git update-index --chmod=+x` so that it is executable on Linux.
- Binaries can hide private paths: a Blender file once held a folder of the owner's PC in its saved window layout.
  `render3d.save()` writes only the scenes since then, and the privacy scan unpacks .blend, ZIP, PDF and PNG text.
  Blender 5.3 also names its own library ("Smooth by Angle") by the folder it is installed in: `save()` lets go of it
  since 2026-12-24, and the scan looks for any path from a drive's letter on in a binary file.
- The privacy scan once never ended (2026-12-23): Git for Windows turns a PDF into text for `git diff` (its
  `astextplain` helper), and that helper hung for good on a PDF with much text (box 5's schematic). The scan's diff
  runs with `--no-textconv` since then; the PDFs are read whole as binary files anyway. A scan that takes more
  than a few minutes is stuck: look at the processes under it.
