"""Makes the spoken lines of the stage videos (tools/stage-videos/voices/<video>-<line>.wav, 48 kHz mono) and of the
scenes told with pictures and text (client/src/assets/voices/<scene>-<line>.mp3, which the game plays itself).

  npx tsx tools/stage-videos/lines.ts | python tools/stage-videos/voices.py MODELS_FOLDER [video-line ...]
  npx tsx tools/story-voices/lines.ts | python tools/stage-videos/voices.py MODELS_FOLDER [scene-line ...]

Needs `pip install piper-tts` and, in MODELS_FOLDER, two voices of https://huggingface.co/rhasspy/piper-voices:
es_MX-ald-medium (Unlicense) and es_MX-claude-high (Apache 2.0), each with its .onnx.json.
Any file can be replaced by a real recording with the same name; then run `npm run make:videos:sound`.
"""
import json
import pathlib
import subprocess
import sys
import tempfile
import wave

from piper_tts import PiperVoice, SynthesisConfig

OUT = pathlib.Path(__file__).parent / "voices"
SCENES_OUT = pathlib.Path(__file__).parents[2] / "client/src/assets/voices"
RATE = 48_000
RADIO = "highpass=f=320,lowpass=f=3300,acompressor=threshold=-22dB:ratio=5:attack=4:release=90,acrusher=bits=11:mix=0.25"
CLEAN = "highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=6:release=120"
# `pitch`: above 1 sounds younger, below 1 deeper. `pace`: above 1 is slower.
CAST = {
    "GAEL": {"model": "es_MX-ald-medium", "pitch": 1.17, "pace": 0.98, "effects": CLEAN},
    "GILBERTITO": {"model": "es_MX-claude-high", "pitch": 1.14, "pace": 0.98, "effects": CLEAN},
    "COMANDANTE": {"model": "es_MX-ald-medium", "pitch": 0.86, "pace": 0.98, "effects": RADIO},
    "NARRADOR": {"model": "es_MX-ald-medium", "pitch": 0.94, "pace": 1.06, "effects": CLEAN + ",aecho=0.9:0.6:35|60:0.12|0.07"},
    "NEBULA": {"model": "es_MX-claude-high", "pitch": 0.9, "pace": 1.05, "effects": CLEAN + ",chorus=0.7:0.8:22|31:0.5|0.4:0.4|0.3:1.5|1.1,aecho=0.8:0.7:55|95:0.25|0.16"},
    "DESCONOCIDA": {"model": "es_MX-ald-medium", "pitch": 0.72, "pace": 1.05, "effects": RADIO + ",aecho=0.8:0.7:90|170:0.35|0.22"},
}
TRIM = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse"

models = pathlib.Path(sys.argv[1])
wanted = set(sys.argv[2:])
loaded: dict[str, PiperVoice] = {}
failed: list[str] = []
OUT.mkdir(exist_ok=True)
SCENES_OUT.mkdir(exist_ok=True)


def speak(line: dict, pace: float, squeeze: float = 1) -> float:
    """Writes the line and returns how long it lasts, in seconds."""
    who = CAST[line["who"]]
    voice = loaded.get(who["model"]) or loaded.setdefault(who["model"], PiperVoice.load(models / f"{who['model']}.onnx"))
    target = OUT / f"{line['id']}.wav"
    with tempfile.NamedTemporaryFile(suffix=".wav") as raw:
        with wave.open(raw.name, "wb") as w:
            # Changing the pitch also changes the speed, so it is spoken that much slower or faster.
            voice.synthesize_wav(line["text"], w, syn_config=SynthesisConfig(length_scale=pace * who["pitch"], noise_scale=0.5, noise_w_scale=0.333))
        rate = voice.config.sample_rate
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw.name, "-af",
                        f"asetrate={round(rate * who['pitch'])},aresample={RATE},{TRIM},atempo={squeeze},{who['effects']},loudnorm=I=-17:TP=-2:LRA=7,aresample={RATE}",
                        "-ac", "1", "-c:a", "pcm_s16le", str(target)], check=True)
    with wave.open(str(target)) as w:
        return w.getnframes() / w.getframerate()


for line in json.load(sys.stdin):
    if wanted and line["id"] not in wanted:
        continue
    if "room" not in line:  # A scene waits for its voice, so any length will do.
        took = speak(line, CAST[line["who"]]["pace"])
        wav = OUT / f"{line['id']}.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wav), "-ac", "1", "-b:a", "64k", str(SCENES_OUT / f"{line['id']}.mp3")], check=True)
        wav.unlink()
        print(f"{line['id']:20} {line['who']:11} {took:4.2f} s  {line['text']}")
        continue
    pace = CAST[line["who"]]["pace"]
    # Each take comes out a little different: keep trying, slightly faster, before squeezing it.
    for pace in (pace, 0.95, 0.92, 0.9, 0.88, 0.88):
        took = speak(line, pace)
        if took <= line["room"]:
            break
    else:
        squeeze = took / line["room"] * 1.005
        if squeeze > 1.12:
            failed.append(f"{line['id']}: {took:.2f} s do not fit in {line['room']} s, shorten the text")
            continue
        took = speak(line, pace, squeeze)
    print(f"{line['id']:20} {line['who']:11} {took:4.2f} s of {line['room']:4.2f}  pace {pace:.2f}  {line['text']}")
if failed:
    raise SystemExit("\n".join(failed))
