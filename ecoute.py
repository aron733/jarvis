import subprocess
from faster_whisper import WhisperModel
subprocess.run(["arecord", "-D", "plughw:0,6", "-d", "5", "-f", "cd", "-t", "wav", "/tmp/jarvis-voice.wav"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
model = WhisperModel("tiny", device="cpu", compute_type="int8")
segments, info = model.transcribe("/tmp/jarvis-voice.wav", language="fr")
texte = "".join([s.text for s in segments]).strip()
print(texte)
