"""Installer-only model provisioning. Runtime transcription never downloads models."""
import pathlib
import os
import sys

if __name__ == '__main__':
    from faster_whisper.utils import download_model
    configured = os.environ.get('EAIOS_RECORDINGS_MODEL_PATH')
    path = pathlib.Path(configured) if configured else pathlib.Path(download_model('base'))
    if not all((path / name).is_file() for name in ('model.bin', 'config.json', 'tokenizer.json')):
        sys.exit('The local recording model is incomplete; installation was not activated.')
    print('Local recording transcription model is ready.')
