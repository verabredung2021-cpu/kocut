#!/usr/bin/env python3
"""
FILE: scripts/gen_ame_preset.py
Generates a .epr (Adobe Media Encoder preset) XML for mono 16kHz WAV export.
Run once: python scripts/gen_ame_preset.py
"""
import os

PRESET_DIR = os.path.join(os.path.dirname(__file__), '..', 'presets')
PRESET_PATH = os.path.join(PRESET_DIR, 'mono_16k.epr')

EPR_XML = """<?xml version="1.0" encoding="UTF-8"?>
<PremiereData Version="3">
    <ExportPreset ObjectID="1" ClassID="ExportPreset.1.0">
        <Version>1</Version>
        <ExportPresetName>Cutback Mono 16kHz WAV</ExportPresetName>
        <VideoCodec>No Video</VideoCodec>
        <AudioCodec>PCM</AudioCodec>
        <AudioSampleRate>16000</AudioSampleRate>
        <AudioChannelType>Mono</AudioChannelType>
        <AudioBitDepth>16</AudioBitDepth>
        <Format>audio-wav</Format>
    </ExportPreset>
</PremiereData>
"""

def main():
    os.makedirs(PRESET_DIR, exist_ok=True)
    with open(PRESET_PATH, 'w', encoding='utf-8') as f:
        f.write(EPR_XML)
    print(f'✓ Preset written to: {PRESET_PATH}')

if __name__ == '__main__':
    main()
