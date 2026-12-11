#!/usr/bin/env python3
"""Voice an episode with the Fish Audio clone (same voice and key handling as git-explainers) and fit the film to it.

  python3 -I scripts/narrate.py episodes/aes-256            # TTS (cached), then retime
  python3 -I scripts/narrate.py episodes/aes-256 --force    # new takes even if cached

Words come from the burned-in captions (compositions/captions.html LINES). episodes/<slug>/narration.json "say" maps a
caption (without *) to what the voice should say when the two differ (symbols, hex, letters); voice.json "pronounce" applies
to everything. Lines are sent to Fish in chapter-sized requests, each take is transcribed with HyperFrames' whisper, and the
take is cut into one clip per caption line at the quietest point between lines.

Timing: LINES and every time in index.html / world.js stay in *design* seconds. Each caption line starts a segment that runs
to the next line; a segment is stretched (never shrunk) when its voice needs more room. The result is a piecewise-linear map
film time -> design time, written to assets/narration/timing.js as window.__VO, which hf-kit.js (main timeline, captions,
kickers) and three-kit.js (the 3D world) apply. Clip data-start/data-duration in index.html are rewritten to film time; the
design values are kept in data-design-start/data-design-duration (and data-design-times) so re-running is safe.
"""
import array
import difflib
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parent.parent
EP = Path(sys.argv[1]).resolve()
FORCE = "--force" in sys.argv[2:]
V = json.loads((ROOT / "voice.json").read_text())
P = V["fish"]
PRON = V.get("pronounce", {})
MAXREQ = int(V.get("max_request_chars", 450))
LEAD, TAIL = float(V.get("lead", 0.15)), float(V.get("tail", 0.3))
NJ = EP / "narration.json"
NARR = json.loads(NJ.read_text()) if NJ.exists() else {}
SAY = NARR.get("say", {})
BREAK = set(NARR.get("break_before", []))  # captions that start a new TTS request (when a cut between lines lands wrong)
OUT = EP / "assets" / "narration"
TAKES = OUT / "takes"
TAKES.mkdir(parents=True, exist_ok=True)
SR = 44100
HF = ["npx", "--yes", "hyperframes@0.10.30"]

# ───────────────────────── script ─────────────────────────
cap_src = (EP / "compositions" / "captions.html").read_text()
LINES = [(float(a), float(b), t) for a, b, t in re.findall(r'\[\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]', cap_src)]
html0 = (EP / "index.html").read_text()
m = re.search(r'<div id="root"[^>]*>', html0)
DESIGN_END = float((re.search(r'data-design-duration="([\d.]+)"', m.group(0)) or re.search(r'data-duration="([\d.]+)"', m.group(0))).group(1))


def plain(t):
    return t.replace("*", "")


def spoken(t):
    s = SAY.get(plain(t))
    if s is None:
        s = plain(t).replace("“", "").replace("”", "").replace("…", "").replace(" — ", ", ")
    for a in sorted(PRON, key=len, reverse=True):
        s = re.sub(r"(?<![\w-])" + re.escape(a) + r"(?![\w-])", PRON[a], s)
    return s


SPOKEN = [spoken(t) for _, _, t in LINES]
unknown = [k for k in list(SAY) + list(BREAK) if k not in [plain(t) for _, _, t in LINES]]
if unknown:
    sys.exit(f"narration.json says lines that are not captions (edit one or the other): {unknown}")

# Requests: consecutive lines, broken at chapter gaps (>= 0.45 s between lines) and at MAXREQ characters
groups, cur = [], []
for i, (s, e, _) in enumerate(LINES):
    if cur and (s - LINES[i - 1][1] >= 0.45 or plain(LINES[i][2]) in BREAK or len(" ".join(SPOKEN[j] for j in cur + [i])) > MAXREQ):
        groups.append(cur)
        cur = []
    cur.append(i)
groups.append(cur)


# ───────────────────────── audio helpers ─────────────────────────
def read_wav(b):
    w = wave.open(io.BytesIO(b) if isinstance(b, bytes) else str(b))
    if w.getsampwidth() != 2:
        raise SystemExit("expected 16-bit wav")
    a = array.array("h")
    a.frombytes(w.readframes(w.getnframes()))
    if w.getnchannels() == 2:
        a = array.array("h", [(a[k] + a[k + 1]) // 2 for k in range(0, len(a), 2)])
    return a, w.getframerate()


def write_wav(path, a, sr):
    w = wave.open(str(path), "wb")
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes(a.tobytes())
    w.close()


def rms(a, i, j):
    i, j = max(0, i), min(len(a), j)
    if j <= i:
        return 0.0
    return (sum(x * x for x in a[i:j]) / (j - i)) ** 0.5


def trim(a, sr, thresh=350, keep=0.04):
    i, j = 0, len(a)
    while i < j and abs(a[i]) < thresh:
        i += 1
    while j > i and abs(a[j - 1]) < thresh:
        j -= 1
    k = int(keep * sr)
    return a[max(0, i - k): min(len(a), j + k)]


ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def num_words(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else ONES[n % 10])
    if n < 1000:
        return ONES[n // 100] + "hundred" + ("" if n % 100 == 0 else num_words(n % 100))
    return num_words(n // 1000) + "thousand" + ("" if n % 1000 == 0 else num_words(n % 1000))


def silences(a, sr, thr=500, minlen=0.12):
    """[(centre s, length s)] of quiet stretches inside the take (10 ms frames whose peak is under thr)."""
    hop = int(sr * 0.01)
    q = [max((abs(x) for x in a[i:i + hop]), default=0) < thr for i in range(0, len(a), hop)]
    out, i = [], 0
    while i < len(q):
        if not q[i]:
            i += 1
            continue
        j = i
        while j < len(q) and q[j]:
            j += 1
        if (j - i) * 0.01 >= minlen and i > 0 and j < len(q):
            out.append(((i + j) / 2 * 0.01, (j - i) * 0.01))
        i = j
    return out


def norm(w):
    """letters only, numerals spelled out, so whisper's "16" matches the script's "sixteen"."""
    w = w.lower().replace("&", "and")
    w = re.sub(r"(\d)x(\d)", r"\1 \2", w)
    w = re.sub(r"(\d+)\.(\d+)", lambda m: num_words(int(m.group(1))) + "point" + "".join(ONES[int(c)] for c in m.group(2)), w)
    w = re.sub(r"\d+", lambda m: num_words(int(m.group(0))) if len(m.group(0)) < 7 else "".join(ONES[int(c)] for c in m.group(0)), w)
    return re.sub(r"[^a-z]+", "", w.replace(" and ", ""))


def toks(s):
    return [t for t in re.split(r"[\s\-]+", s) if norm(t)]


def transcribe(wav_path):
    tmp = TAKES / ".tmp"
    tmp.mkdir(exist_ok=True)
    r = subprocess.run(HF + ["transcribe", str(wav_path), "--dir", str(tmp), "--engine", "whisper", "--model", "small.en", "--language", "en", "--json"],
                       capture_output=True, text=True, timeout=900)
    info = next((json.loads(l) for l in r.stdout.splitlines() if l.startswith("{") and "transcriptPath" in l), {})
    if not info.get("transcriptPath"):
        raise RuntimeError(f"transcribe failed: {r.stdout[-300:]} {r.stderr[-300:]}")
    data = json.loads(Path(info["transcriptPath"]).read_text())
    shutil.rmtree(tmp, ignore_errors=True)
    return data


def align(words, asr):
    """start/end for each script token, aligned letter by letter against whisper's words (robust to split/merged words and
    numerals); tokens with no matched letters are interpolated."""
    asr = [w for w in asr if norm(w["text"])]
    A, ai = "", []
    for k, w in enumerate(words):
        A += norm(w)
        ai += [k] * len(norm(w))
    B, bi = "", []
    for k, w in enumerate(asr):
        B += norm(w["text"])
        bi += [k] * len(norm(w["text"]))
    st, en = [None] * len(words), [None] * len(words)
    hit = [0] * len(words)
    for blk in difflib.SequenceMatcher(None, A, B, autojunk=False).get_matching_blocks():
        if blk.size < 2:
            continue
        for c in range(blk.size):
            k, w = ai[blk.a + c], asr[bi[blk.b + c]]
            hit[k] += 1
            st[k] = w["start"] if st[k] is None else min(st[k], w["start"])
            en[k] = w["end"] if en[k] is None else max(en[k], w["end"])
    for k, w in enumerate(words):  # a token needs half its letters matched to keep its times
        if hit[k] < max(1, len(norm(w)) // 2):
            st[k] = en[k] = None
    matched = [x is not None for x in st]
    n = sum(matched)
    last = asr[-1]["end"] if asr else 0.0
    i = 0
    while i < len(words):
        if st[i] is not None:
            i += 1
            continue
        j = i
        while j < len(words) and st[j] is None:
            j += 1
        t0 = en[i - 1] if i > 0 else 0.0
        t1 = st[j] if j < len(words) else last
        L = [len(words[k]) + 1 for k in range(i, j)]
        acc = 0
        for k in range(i, j):
            st[k] = t0 + (t1 - t0) * acc / sum(L)
            acc += L[k - i]
            en[k] = t0 + (t1 - t0) * acc / sum(L)
        i = j
    return st, en, (n / len(words) if words else 1.0), matched


# ───────────────────────── takes ─────────────────────────
def take(text):
    sig = hashlib.sha1(json.dumps([text, P], sort_keys=True).encode()).hexdigest()[:16]
    wp, jp = TAKES / f"{sig}.wav", TAKES / f"{sig}.json"
    if FORCE or not wp.exists():
        import fish
        b = fish.call("POST", "/v1/tts", body={"text": text, "reference_id": P["voice_id"], "format": "wav", "sample_rate": SR,
                                               "prosody": {"speed": P.get("speed", 1.0)}, "latency": "normal"},
                      headers={"model": P["model"]}, raw=True)
        a, sr = read_wav(b)
        write_wav(wp, trim(a, sr), sr)
        jp.unlink(missing_ok=True)
    if not jp.exists():
        jp.write_text(json.dumps(transcribe(wp)))
    return wp, json.loads(jp.read_text())


clips = [None] * len(LINES)
for g in groups:
    text = " ".join(SPOKEN[i] for i in g)
    wp, asr = take(text)
    a, sr = read_wav(wp)
    SR = sr
    words, owner = [], []
    for i in g:
        t = toks(SPOKEN[i])
        words += t
        owner += [i] * len(t)
    st, en, cov, matched = align(words, asr)
    # Cut between lines at pauses. Whisper's word times are sometimes far off, so a cut goes in a real pause: of the take's
    # silences, pick one per boundary (in order) favouring long pauses near where the text says the boundary falls.
    sil = silences(a, sr)
    nb = len(g) - 1
    chars = [len(SPOKEN[i]) + 1 for i in g]
    est = [len(a) / sr * sum(chars[:n + 1]) / sum(chars) for n in range(nb)]
    k_first = [owner.index(i) for i in g[1:]]  # first token of each following line
    for n, k in enumerate(k_first):  # whisper's estimate where both words around the break were heard and it is plausible
        if matched[k - 1] and matched[k] and abs((en[k - 1] + st[k]) / 2 - est[n]) < 1.5:
            est[n] = (en[k - 1] + st[k]) / 2
    cuts = [0]
    if nb and len(sil) >= nb:
        NEG = -1e9
        score = lambda b, c: sil[c][1] - 0.6 * abs(sil[c][0] - est[b])
        best = [[NEG] * len(sil) for _ in range(nb)]
        back = [[-1] * len(sil) for _ in range(nb)]
        for c in range(len(sil)):
            best[0][c] = score(0, c)
        for b in range(1, nb):
            run, arg = NEG, -1
            for c in range(len(sil)):
                if c > 0 and best[b - 1][c - 1] > run:
                    run, arg = best[b - 1][c - 1], c - 1
                if arg >= 0:
                    best[b][c], back[b][c] = run + score(b, c), arg
        c = max(range(len(sil)), key=lambda x: best[nb - 1][x])
        pick = []
        for b in range(nb - 1, -1, -1):
            pick.append(c)
            c = back[b][c]
        cuts += [int(sil[c][0] * sr) for c in reversed(pick)]
        for b, c in enumerate(reversed(pick)):
            if abs(sil[c][0] - est[b]) > 1.2:
                print(f"  WARNING cut {b + 1} of take {g[0] + 1}-{g[-1] + 1} is {sil[c][0] - est[b]:+.1f}s from its estimate")
    elif nb:
        print(f"  WARNING take {g[0] + 1}-{g[-1] + 1}: {len(sil)} pauses for {nb} line breaks; cutting at the quietest point near the estimate")
        win = int(0.03 * sr)
        for e in est:
            lo, hi = int((e - 0.4) * sr), int((e + 0.4) * sr)
            cuts.append(min(range(lo, hi, int(0.005 * sr)), key=lambda x: rms(a, x, x + win)) + win // 2)
    cuts.append(len(a))
    for n, i in enumerate(g):
        clips[i] = trim(a[cuts[n]:cuts[n + 1]], sr)
    print(f"  take {g[0] + 1}-{g[-1] + 1}: {len(a) / sr:.1f}s, transcript match {cov:.0%}", flush=True)
    if cov < 0.6:
        print(f"  WARNING low transcript match: {text[:70]}")

# ───────────────────────── layout: design -> film ─────────────────────────
adur = [len(c) / SR for c in clips]
knots = [(0.0, 0.0)]  # (design, film)
film_start = []
f = LINES[0][0]
knots.append((LINES[0][0], f))
for i, (s, e, _) in enumerate(LINES):
    nxt = LINES[i + 1][0] if i + 1 < len(LINES) else max(DESIGN_END, e)
    seg = nxt - s
    need = LEAD + adur[i] + TAIL + (1.6 if i + 1 == len(LINES) else 0)  # hold the finale a little after the last word
    film_start.append(f)
    f += max(seg, need)
    knots.append((nxt, f))
FILM_END = round(f, 2)


def to_film(d):
    for (d0, f0), (d1, f1) in zip(knots, knots[1:]):
        if d <= d1:
            return f0 + (f1 - f0) * (d - d0) / (d1 - d0) if d1 > d0 else f1
    return knots[-1][1] + (d - knots[-1][0])


cap = []
for i, (s, e, _) in enumerate(LINES):
    v_end = film_start[i] + LEAD + adur[i]
    nxt = film_start[i + 1] if i + 1 < len(LINES) else FILM_END
    cap.append([round(film_start[i], 3), round(min(max(to_film(e), v_end + 0.25), nxt - 0.05), 3)])

# mix the voice track
total = array.array("h", [0] * (int(FILM_END * SR) + 1))
for i, c in enumerate(clips):
    o = int((film_start[i] + LEAD) * SR)
    total[o:o + len(c)] = c
write_wav(OUT / "vo.wav", total, SR)
(OUT / "timing.js").write_text(
    "// Generated by scripts/narrate.py: film time <-> design time for the voiceover. Do not edit.\n"
    "window.__VO = " + json.dumps({"duration": FILM_END, "designDuration": DESIGN_END,
                                    "knots": [[round(fi, 3), round(d, 3)] for d, fi in knots],
                                    "lines": cap}) + ";\n")

# ───────────────────────── index.html: clip times to film time ─────────────────────────
def fmt(x):
    return f"{x:.2f}".rstrip("0").rstrip(".")


def retime_tag(mt):
    tag = mt.group(0)
    if "data-start=" not in tag or "data-duration=" not in tag or 'id="vo"' in tag:
        return tag
    ds = re.search(r'data-design-start="([\d.]+)"', tag)
    if ds:
        s = float(ds.group(1))
        d = float(re.search(r'data-design-duration="([\d.]+)"', tag).group(1))
    else:
        s = float(re.search(r'data-start="([\d.]+)"', tag).group(1))
        d = float(re.search(r'data-duration="([\d.]+)"', tag).group(1))
        tag = re.sub(r'data-duration="[\d.]+"', lambda _: f'data-duration="{fmt(d)}" data-design-start="{fmt(s)}" data-design-duration="{fmt(d)}"', tag, count=1)
    fs = 0.0 if s == 0 else to_film(s)
    fd = FILM_END - fs if abs(s + d - DESIGN_END) < 1e-6 else to_film(s + d) - fs
    tag = re.sub(r'data-start="[\d.]+"', f'data-start="{fmt(fs)}"', tag, count=1)
    tag = re.sub(r'data-duration="[\d.]+"', f'data-duration="{fmt(fd)}"', tag, count=1)
    vv = re.search(r"data-variable-values='([^']*)'", tag)
    if vv and '"times"' in vv.group(1):
        dt = re.search(r'data-design-times="([^"]*)"', tag)
        if not dt:
            times = json.loads(vv.group(1))["times"]
            tag = tag.replace(vv.group(0), vv.group(0) + f' data-design-times="{times}"')
        else:
            times = dt.group(1)
        vals = json.loads(vv.group(1))
        vals["times"] = ",".join(fmt(to_film(s + float(x)) - fs) for x in times.split(","))
        tag = re.sub(r"data-variable-values='[^']*'", lambda _: "data-variable-values='" + json.dumps(vals, ensure_ascii=False, separators=(",", ":")) + "'", tag, count=1)
    return tag


html = re.sub(r"<(?:div|canvas|audio|video|img)\b[^>]*>", retime_tag, html0, flags=re.S)
audio = f'<audio id="vo" class="clip" data-start="0" data-duration="{fmt(FILM_END)}" data-track-index="5" data-volume="1" src="assets/narration/vo.wav"></audio>'
if 'id="vo"' in html:
    html = re.sub(r'<audio id="vo"[^>]*></audio>', audio, html)
else:
    html = html.replace('      <!-- Burned-in captions', f"      <!-- Voiceover: scripts/narrate.py (Fish clone) -->\n      {audio}\n\n      <!-- Burned-in captions", 1)
if "assets/narration/timing.js" not in html:
    html = html.replace('<script src="shared/js/hf-kit.js"></script>', '<script src="assets/narration/timing.js"></script>\n    <script src="shared/js/hf-kit.js"></script>', 1)
(EP / "index.html").write_text(html)
shutil.rmtree(TAKES / ".tmp", ignore_errors=True)
print(f"{EP.name}: {len(LINES)} lines in {len(groups)} takes; voice {sum(adur):.1f}s; film {DESIGN_END:.1f}s -> {FILM_END:.1f}s")
