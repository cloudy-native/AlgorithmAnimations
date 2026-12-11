"""Fish Audio client (stdlib only), as in git-explainers. The key is FISH_API_KEY in ../.env and is never printed."""
import json
import os
import urllib.error
import urllib.request

ENV = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
API = "https://api.fish.audio"


def key():
    if os.path.exists(ENV):
        for line in open(ENV):
            if line.startswith("FISH_API_KEY="):
                v = line.split("=", 1)[1].strip().strip("'\"")
                if v:
                    return v
    raise SystemExit("FISH_API_KEY is missing: add it to AlgorithmAnimations/.env")


def call(method, path, body=None, headers=None, raw=False):
    h = {"Authorization": f"Bearer {key()}", "User-Agent": "algorithm-animations/1.0"}
    h.update(headers or {})
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(API + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            b = r.read()
            return b if raw else json.loads(b)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"HTTP {e.code} on {path}: {e.read().decode()[:400]}")
