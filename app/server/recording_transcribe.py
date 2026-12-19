"""Local-only meeting transcription. Never download models or send audio to a provider."""
import json
import os
import pathlib
import subprocess
import sys
import tempfile

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'


def model_path():
    from faster_whisper.utils import download_model
    configured = os.environ.get('EAIOS_RECORDINGS_MODEL_PATH')
    path = pathlib.Path(configured or download_model('base', local_files_only=True))
    if not all((path / name).is_file() for name in ('model.bin', 'config.json', 'tokenizer.json')):
        raise ValueError('The local Whisper base model is not installed.')
    return str(path)


def main():
    model = model_path()
    if sys.argv[1:] == ['--check']:
        subprocess.run(['ffmpeg', '-version'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=10)
        print(json.dumps({'ready': True}))
        return
    from faster_whisper import WhisperModel
    source = pathlib.Path(sys.argv[1]).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix='normalized-', dir=source.parent) as directory:
        normalized = pathlib.Path(directory) / 'audio.wav'
        # Input is confined to a private local file. Playlists cannot fetch URLs.
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-format_whitelist', 'wav,mp3,mov,matroska,webm,ogg,flac,aac', '-i', str(source),
                        '-t', '14401', '-ac', '1', '-ar', '16000', '-f', 'wav', str(normalized)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=600)
        if normalized.stat().st_size > 14400 * 32000 + 100:
            raise ValueError('Audio must be no longer than four hours.')
        whisper = WhisperModel(model, device='cpu', compute_type='int8', cpu_threads=4, local_files_only=True)
        segments, info = whisper.transcribe(str(normalized), beam_size=3, vad_filter=True)
        result = []
        for segment in segments:
            if segment.start >= info.duration:
                continue
            result.append({'start': max(0.0, segment.start), 'end': min(info.duration, segment.end), 'text': segment.text.strip()})
            if len(result) > 20000 or sum(len(s['text']) for s in result) > 500000:
                raise ValueError('Transcript exceeds the supported size.')
        print(json.dumps({'segments': result, 'duration': info.duration, 'language': info.language}))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        # Do not disclose transcript, filenames, environment or provider credentials in logs.
        print('Local transcription unavailable or this audio could not be decoded. Check the local Whisper setup and audio format.', file=sys.stderr)
        sys.exit(1)
