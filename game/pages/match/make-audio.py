# Builds the crowd clips of the match page from the CC0 recordings listed in README.md.
# Each source sits in its own directory, audio-src/<freesound id>/preview.mp3, and is read as data through ffmpeg only.
# Output: audio/<name>.ogg (mono Opus, 48 kbps) and audio.json {name: {dur, loop, b64}}, which assemble.mjs inlines into the page.
# Usage: python3 -I make-audio.py
import base64, json, os, subprocess
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'audio-src')
OUT = os.path.join(HERE, 'audio')
SR = 48000

def load(fid, a, b):
    """Mono float PCM of seconds a..b of one source."""
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', str(a), '-t', str(b - a), '-i', os.path.join(SRC, fid, 'preview.mp3'),
                          '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

def xf(n):
    """Equal-power fade-in and fade-out curves of n samples."""
    t = np.linspace(0, np.pi / 2, n); return np.sin(t), np.cos(t)

def join(parts, fade=.6):
    """Pieces joined end to start with equal-power crossfades."""
    n = int(fade * SR); fi, fo = xf(n); y = parts[0].copy()
    for p in parts[1:]:
        y[-n:] = y[-n:] * fo + p[:n] * fi; y = np.concatenate([y, p[n:]])
    return y

def loop(x, fade=1.0):
    """A seamless loop: the material after the loop point is faded into the start, so the end runs on into the start."""
    n = int(fade * SR); L = len(x) - n; fi, fo = xf(n); y = x[:L].copy()
    y[:n] = y[:n] * fi + x[L:L + n] * fo
    return y

def period_loop(x, approx, fade=.3):
    """A chant that repeats its phrase about every `approx` seconds, cut where the phrase's loudness contour best matches the start."""
    def env(lo, hi):
        N, H = 2048, SR // 100
        fr = np.lib.stride_tricks.sliding_window_view(x, N)[::H] * np.hanning(N); S = np.abs(np.fft.rfft(fr, axis=1)); f = np.fft.rfftfreq(N, 1 / SR)
        e = np.log(S[:, (f > lo) & (f < hi)].sum(1) + 1e-9); return e - e.mean()
    F = np.stack([env(200, 1000), env(2000, 6000)]); W = 250
    def match(L): A = F[:, :W].ravel(); B = F[:, L:L + W].ravel(); return np.dot(A, B) / (np.linalg.norm(A) * np.linalg.norm(B))
    L = max(range(int(approx * 100) - 15, int(approx * 100) + 16), key=match); c = match(L); Ls = L * SR // 100
    n = int(fade * SR); fi, fo = xf(n); y = x[:Ls].copy(); y[:n] = y[:n] * fi + x[Ls:Ls + n] * fo
    print(f'   phrase {Ls / SR:.2f}s, loudness contour match {c:.3f}')
    return y

def rms_db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)

def norm(x, kind):
    """Beds to an RMS of -20 dBFS, one-shots to a peak of -3 dBFS (their own shape kept)."""
    if kind == 'bed': g = 10 ** ((-20 - rms_db(x)) / 20)
    else: g = 10 ** (-3 / 20) / (np.abs(x).max() + 1e-12)
    y = x * g; pk = np.abs(y).max()
    return y * (.97 / pk) if pk > .97 else y

def tail(x, sec):
    """A short fade at the end of a one-shot so it never clicks."""
    n = int(sec * SR); y = x.copy(); y[-n:] *= np.linspace(1, 0, n); return y

# Segments chosen by level, steadiness and tonality (sustained murmur, sustained roar, a chant that repeats its phrase, single reactions)
CLIPS = {
    # name: (kind, builder)
    'bed': ('bed', lambda: loop(join([load('829456', 151, 162.6), load('829456', 204, 227.6), load('829456', 234, 241.6)]), 1.2)),
    'excite': ('bed', lambda: loop(join([load('829454', 287, 295.6), load('829454', 297, 309.6)]), 1.0)),
    'chant': ('bed', lambda: period_loop(load('588617', 0, 13.4), 6.74)),
    'goal_home': ('shot', lambda: tail(load('829455', 15.15, 35.6), 1.5)),
    'goal_away': ('shot', lambda: tail(load('829455', 58.5, 67.6), 1.0)),
    'groan1': ('shot', lambda: tail(load('829452', 45.47, 49.26), .5)),
    'groan2': ('shot', lambda: tail(load('829452', 38.54, 44.14), .6)),
}

os.makedirs(OUT, exist_ok=True); manifest = {}
for name, (kind, build) in CLIPS.items():
    print(name); x = norm(build(), kind)
    wav = os.path.join(OUT, name + '.wav'); ogg = os.path.join(OUT, name + '.ogg')
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', wav], input=x.astype(np.float32).tobytes(), check=True)
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', wav, '-c:a', 'libopus', '-b:a', '48k', '-vbr', 'on', '-application', 'audio', '-ac', '1', ogg], check=True)
    os.remove(wav)
    b = open(ogg, 'rb').read(); manifest[name] = {'dur': round(len(x) / SR, 4), 'loop': kind == 'bed', 'b64': base64.b64encode(b).decode()}
    print(f'   {len(x) / SR:.2f}s  {rms_db(x):.1f} dBFS rms  {len(b) / 1024:.0f} KB')
tmp = os.path.join(HERE, 'audio.json.tmp'); json.dump(manifest, open(tmp, 'w')); os.replace(tmp, os.path.join(HERE, 'audio.json'))
print('total', sum(len(v['b64']) for v in manifest.values()) // 1024, 'KB of base64')
