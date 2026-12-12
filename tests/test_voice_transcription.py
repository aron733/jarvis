import io
import json
import sys
import unittest
import wave
from types import SimpleNamespace
from unittest.mock import patch

import server


class SegmentedRecognizer:
    def __init__(self, _model, _sample_rate):
        self.chunk_count = 0

    def AcceptWaveform(self, _audio):
        self.chunk_count += 1
        return self.chunk_count in (2, 4)

    def Result(self):
        return json.dumps({"text": "salut" if self.chunk_count == 2 else "monsieur"})

    def FinalResult(self):
        return json.dumps({"text": ""})


class VoiceTranscriptionTests(unittest.TestCase):
    def test_keeps_vosk_segments_finalized_at_silence(self):
        audio = io.BytesIO()
        with wave.open(audio, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(16000)
            wav.writeframes(b"\0" * (16000 * 2))

        fake_vosk = SimpleNamespace(KaldiRecognizer=SegmentedRecognizer)
        with (
            patch.dict(sys.modules, {"vosk": fake_vosk}),
            patch.object(server, "get_vosk_model", return_value=object()),
        ):
            result = server.transcribe_wav(audio.getvalue())

        self.assertEqual(result, "salut monsieur")

    def test_local_speech_endpoint_returns_offline_audio(self):
        response = SimpleNamespace(returncode=0, stdout=b"RIFF test audio")
        with (
            patch.object(server.shutil, "which", return_value="/usr/bin/espeak-ng"),
            patch.object(server.subprocess, "run", return_value=response) as run,
        ):
            result = server.app.test_client().post(
                "/api/voice/speak",
                json={"text": "Bonjour, Monsieur."},
            )

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.mimetype, "audio/wav")
        self.assertEqual(result.data, b"RIFF test audio")
        self.assertEqual(run.call_args.args[0][-2:], ["--stdout", "Bonjour, Monsieur."])


if __name__ == "__main__":
    unittest.main()
