import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { isVercelRuntime } from './runtime.ts';

export const STATIC_CHANT_PUBLIC_URL = '/assets/audio/harivansh-chant-v4.wav';
const PUBLIC_CHANT_PATH = path.resolve(process.cwd(), 'public', 'assets', 'audio', 'harivansh-chant-v4.wav');
const CACHE_DIR = path.resolve(process.cwd(), '.data');
const CHANT_CACHE_PATH = path.join(CACHE_DIR, 'harivansh-chant-v4.wav');

const CHANT_TEXT = [
  'श्री राधा वल्लभ श्री हरिवंश...',
  'श्री राधा वल्लभ श्री हरिवंश...',
  'श्री राधा वल्लभ श्री हरिवंश...',
].join(' ');

const CHANT_STYLE =
  'Deep, resonant, melodious Indian male devotional voice. Warm baritone timbre, serene Vrindavan temple reverence, slow and unhurried meditative cadence with gentle, soulful pauses between every sacred phrase.';

// Dedicated module-scope TTS client using v1beta (required for speechMetadata & speechConfig)
const ttsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

let cachedWav: Buffer | null = null;
let pendingPromise: Promise<Buffer> | null = null;

export function hasStaticChantAsset(): boolean {
  try {
    return fs.existsSync(PUBLIC_CHANT_PATH);
  } catch {
    return false;
  }
}

function readDiskCache(): Buffer | null {
  const candidates = [PUBLIC_CHANT_PATH, CHANT_CACHE_PATH];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        if (buf.length > 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
          return buf;
        }
      }
    } catch {
      // ignore cache read failures
    }
  }
  return null;
}

function writeDiskCache(buf: Buffer): void {
  if (isVercelRuntime()) return;
  try {
    if (!fs.existsSync(CACHE_DIR)) {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
    const tmp = `${CHANT_CACHE_PATH}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, CHANT_CACHE_PATH);
  } catch {
    // non-fatal if disk cache cannot be written
  }
}

export async function getHarivanshChantWav(): Promise<Buffer> {
  if (cachedWav) return cachedWav;

  const fromDisk = readDiskCache();
  if (fromDisk) {
    cachedWav = fromDisk;
    return fromDisk;
  }

  if (!ttsAi) {
    throw new Error(
      'Voice generation is not configured yet. Please check your Gemini API key in Settings > Secrets.',
    );
  }

  if (pendingPromise) {
    return pendingPromise;
  }

  pendingPromise = (async () => {
    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: CHANT_TEXT,
                speechMetadata: {
                  style: CHANT_STYLE,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              // Charon provides a deep, resonant, dignified male baritone voice
              prebuiltVoiceConfig: { voiceName: 'Charon' },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('Audio synthesis returned an empty response.');
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      cachedWav = wavBuffer;
      writeDiskCache(wavBuffer);
      return wavBuffer;
    } finally {
      pendingPromise = null;
    }
  })();

  return pendingPromise;
}
