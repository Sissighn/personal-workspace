/**
 * Client of the local speech service in `scripts/voice-server.py`.
 *
 * The service holds both voice engines in memory and streams the audio while it is still being
 * generated, so this module never buffers a complete answer: it hands the stream through to the
 * interface, which starts playing on the first chunk.
 *
 * Everything stays on this Mac. The service listens on loopback only and is never reachable
 * from outside, exactly like the local Whisper service.
 */
import { ollamaBaseUrl } from "../indexer/config";

const DEFAULT_BASE_URL = "http://127.0.0.1:8179";
const VOICE_LIST_TIMEOUT_MS = 1_500;
const SPEECH_TIMEOUT_MS = 120_000;
const FIRST_AUDIO_TIMEOUT_MS = 12_000;

export type ServiceVoice = { id: string; name: string; lang: string };

type VoicesPayload = { voices?: ServiceVoice[] };

function baseUrl() {
  return (process.env.VOICE_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/u, "");
}

/**
 * An empty list is the honest answer for a Mac where the service was never prepared: the
 * caller then falls back to the system voices instead of leaving the assistant mute.
 */
export async function serviceVoices(): Promise<ServiceVoice[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), VOICE_LIST_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl()}/voices`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = await response.json() as VoicesPayload;
    return Array.isArray(payload.voices) ? payload.voices : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export type SpokenAudio = {
  /** Little-endian float32 mono samples, chunked as the engine produces them. */
  samples: ReadableStream<Uint8Array>;
  sampleRate: number;
  voice: string;
  playbackRate?: number;
};

/** Cancelling playback also ends the upstream synthesis request. */
async function fetchSpeech(url: string, payload: object, signal?: AbortSignal) {
  const startup = new AbortController();
  const startupTimer = setTimeout(() => startup.abort(), FIRST_AUDIO_TIMEOUT_MS);
  const limits = [startup.signal, AbortSignal.timeout(SPEECH_TIMEOUT_MS)];
  if (signal) limits.push(signal);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.any(limits),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Der lokale Sprachdienst hat noch kein Audio geliefert.");
  } finally {
    clearTimeout(startupTimer);
  }

  if (!response.ok || !response.body) {
    const details = await response.json().catch(() => ({})) as { error?: string | { message?: string } };
    const message = typeof details.error === "string" ? details.error : details.error?.message;
    throw new Error(message || "Die Sprachausgabe ist fehlgeschlagen.");
  }

  return { headers: response.headers, samples: response.body };
}

export async function speakThroughService(
  text: string,
  voiceId: string,
  rate: number,
  signal?: AbortSignal,
): Promise<SpokenAudio> {
  const { headers, samples } = await fetchSpeech(`${baseUrl()}/speak`, { text, voice: voiceId, rate }, signal);
  const sampleRate = Number(headers.get("X-Personal-Workspace-Sample-Rate"));
  return {
    samples,
    sampleRate: Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 24_000,
    voice: headers.get("X-Personal-Workspace-Voice") || voiceId,
  };
}

const PHONON_MODEL = "phonon:40m-de";
const PHONON_VOICE = { id: "phonon-de", name: "Phonon Deutsch", lang: "de-DE" };

function phononEndpoint() {
  if (process.env.PERSONAL_WORKSPACE_TTS_MODEL?.trim() !== PHONON_MODEL) return null;
  try {
    const url = new URL(ollamaBaseUrl());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return null;
    return `${ollamaBaseUrl()}/v1/audio/speech`;
  } catch {
    return null;
  }
}

export function configuredPhononVoice() {
  return phononEndpoint() ? PHONON_VOICE : null;
}

/** Ollama streams int16; the playback pipeline expects float32. Carry split samples over. */
export function pcm16ToFloat32() {
  let trailingByte: number | undefined;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (!chunk.byteLength) return;
      const bytes = trailingByte === undefined
        ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
        : Buffer.concat([Buffer.from([trailingByte]), chunk]);
      const count = Math.floor(bytes.length / 2);
      trailingByte = bytes.length % 2 ? bytes[bytes.length - 1] : undefined;
      if (!count) return;
      const output = Buffer.allocUnsafe(count * 4);
      for (let index = 0; index < count; index += 1) {
        output.writeFloatLE(bytes.readInt16LE(index * 2) / 32_768, index * 4);
      }
      controller.enqueue(output);
    },
  });
}

export async function speakThroughPhonon(text: string, rate: number, signal?: AbortSignal): Promise<SpokenAudio> {
  const endpoint = phononEndpoint();
  if (!endpoint) throw new Error("Phonon ist für diesen Mac nicht eingerichtet.");
  const { samples } = await fetchSpeech(endpoint, {
    model: PHONON_MODEL,
    input: text,
    voice: "default",
    response_format: "pcm",
  }, signal);
  return {
    samples: samples.pipeThrough(pcm16ToFloat32()),
    sampleRate: 24_000,
    voice: PHONON_VOICE.name,
    playbackRate: Number.isFinite(rate) ? Math.max(0.5, Math.min(1.8, rate)) : 1,
  };
}
