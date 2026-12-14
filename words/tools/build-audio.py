#!/usr/bin/env python3
"""Generate one mp3 per word with Edge TTS.

Run from the repo root after `pip install edge-tts`:
    python3 tools/build-audio.py
Set VOICE to change the voice, for example:
    VOICE=he-IL-AvriNeural python3 tools/build-audio.py
"""
import asyncio
import glob
import hashlib
import json
import os
import sys

import edge_tts

VOICE = os.environ.get('VOICE', 'he-IL-HilaNeural')
OUT = 'audio'


def audio_name(hebrew, pos):
    key = (hebrew + '|' + pos).encode('utf-8')
    return hashlib.sha1(key).hexdigest()[:12] + '.mp3'


def words():
    for path in sorted(glob.glob('vocabulary/*.json')):
        with open(path, encoding='utf-8') as fh:
            for w in json.load(fh):
                yield w


async def main():
    os.makedirs(OUT, exist_ok=True)
    sem = asyncio.Semaphore(4)
    made = 0
    skipped = 0

    async def one(w):
        nonlocal made, skipped
        path = os.path.join(OUT, audio_name(w['hebrew'], w['pos']))
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            skipped += 1
            return
        async with sem:
            for attempt in range(3):
                try:
                    await edge_tts.Communicate(w['hebrewNikud'], VOICE).save(path)
                    if os.path.getsize(path) > 1000:
                        made += 1
                        return
                except Exception:
                    await asyncio.sleep(1 + attempt)
            print('failed:', w['hebrew'], file=sys.stderr)

    await asyncio.gather(*(one(w) for w in words()))
    print(f'audio: {made} made, {skipped} skipped, voice {VOICE}')


asyncio.run(main())
