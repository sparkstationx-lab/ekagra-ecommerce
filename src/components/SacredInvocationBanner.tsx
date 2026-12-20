import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Repeat, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { resolveApiUrl } from '../lib/api';
import { EkagraLogo } from './EkagraLogo';

// Extended serene Raga Bhupali / Vrindavan Bansuri improvisation (Hz, D4 scale)
const BANSURI_PHRASE: { freq: number; duration: number; gap: number }[] = [
  { freq: 587.33, duration: 2.3, gap: 0.16 }, // Sa (D5)
  { freq: 659.25, duration: 1.9, gap: 0.14 }, // Re (E5)
  { freq: 739.99, duration: 2.7, gap: 0.24 }, // Ga (F#5)
  { freq: 880.0, duration: 2.5, gap: 0.2 }, // Pa (A5)
  { freq: 987.77, duration: 2.4, gap: 0.22 }, // Dha (B5)
  { freq: 880.0, duration: 2.1, gap: 0.18 }, // Pa (A5)
  { freq: 739.99, duration: 2.3, gap: 0.18 }, // Ga (F#5)
  { freq: 659.25, duration: 1.9, gap: 0.15 }, // Re (E5)
  { freq: 587.33, duration: 3.1, gap: 0.45 }, // Sa (D5)
  { freq: 493.88, duration: 2.2, gap: 0.18 }, // Mandra Dha (B4)
  { freq: 440.0, duration: 2.5, gap: 0.22 }, // Mandra Pa (A4)
  { freq: 493.88, duration: 2.0, gap: 0.15 }, // Mandra Dha (B4)
  { freq: 587.33, duration: 2.8, gap: 0.35 }, // Sa (D5)
  { freq: 739.99, duration: 2.2, gap: 0.2 }, // Ga (F#5)
  { freq: 659.25, duration: 2.0, gap: 0.18 }, // Re (E5)
  { freq: 587.33, duration: 3.4, gap: 0.65 }, // Sa (D5)
];

class BansuriEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private activeNodes: AudioNode[] = [];
  private timerId: number | null = null;
  private running = false;
  private noteIdx = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  start(volume = 0.22): AudioContext {
    const ctx = this.ensureContext();
    if (this.running) return ctx;
    this.running = true;
    this.noteIdx = 0;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.4);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Warm temple-hall echo delay
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.42, ctx.currentTime);
    const fb = ctx.createGain();
    fb.gain.setValueAtTime(0.32, ctx.currentTime);
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.setValueAtTime(1600, ctx.currentTime);

    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    damp.connect(master);
    this.delayNode = delay;

    // Ultra-soft tanpura drone (D3 & A3)
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.045, ctx.currentTime);
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(520, ctx.currentTime);
    droneGain.connect(droneFilter);
    droneFilter.connect(master);

    for (const f of [146.83, 220.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.connect(droneGain);
      osc.start();
      this.droneOscs.push(osc);
    }

    this.scheduleNextNote();
    return ctx;
  }

  private scheduleNextNote() {
    if (!this.running || !this.ctx || !this.masterGain || !this.delayNode) return;
    const ctx = this.ctx;
    const note = BANSURI_PHRASE[this.noteIdx % BANSURI_PHRASE.length];
    this.noteIdx += 1;

    const now = ctx.currentTime;
    const dur = note.duration;

    // Breathy bamboo flute voice: sine fundamental + soft 2nd harmonic + gentle vibrato
    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(0.24, now + 0.45);
    noteGain.gain.setValueAtTime(0.22, now + Math.max(0.5, dur - 0.65));
    noteGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.setValueAtTime(1900, now);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(note.freq * 0.992, now);
    fundamental.frequency.exponentialRampToValueAtTime(note.freq, now + 0.18);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(note.freq * 2, now);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.11, now);

    // Subtle natural flute vibrato
    const vibrato = ctx.createOscillator();
    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(5.1, now);
    const vibratoGain = ctx.createGain();
    vibratoGain.gain.setValueAtTime(2.8, now);
    vibrato.connect(vibratoGain);
    vibratoGain.connect(fundamental.frequency);

    // Subtle bamboo air breath
    const bufferLen = Math.floor(ctx.sampleRate * Math.min(dur, 2.5));
    const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const channel = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferLen; i++) {
      channel[i] = (Math.random() * 2 - 1) * 0.18;
    }
    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuf;
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.setValueAtTime(note.freq * 1.5, now);
    breathFilter.Q.setValueAtTime(4.5, now);
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.045, now);

    fundamental.connect(toneFilter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(toneFilter);
    breath.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(toneFilter);

    toneFilter.connect(noteGain);
    noteGain.connect(this.masterGain);
    noteGain.connect(this.delayNode);

    fundamental.start(now);
    overtone.start(now);
    vibrato.start(now);
    breath.start(now);

    fundamental.stop(now + dur + 0.05);
    overtone.stop(now + dur + 0.05);
    vibrato.stop(now + dur + 0.05);
    breath.stop(now + dur + 0.05);

    this.activeNodes = [fundamental, overtone, vibrato, breath];

    this.timerId = window.setTimeout(() => {
      this.scheduleNextNote();
    }, (dur + note.gap) * 1000);
  }

  setVolume(vol: number) {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.25);
    }
  }

  fadeOutAndStop(fadeSeconds = 1.6) {
    this.running = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    const ctx = this.ctx;
    const master = this.masterGain;
    const drones = this.droneOscs;
    this.droneOscs = [];
    this.masterGain = null;
    this.delayNode = null;

    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.001), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
      window.setTimeout(() => {
        drones.forEach((osc) => {
          try {
            osc.stop();
          } catch {}
        });
      }, fadeSeconds * 1000 + 80);
    } else {
      drones.forEach((osc) => {
        try {
          osc.stop();
        } catch {}
      });
    }
  }

  destroy() {
    this.fadeOutAndStop(0.1);
    this.activeNodes = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export function SacredInvocationBanner() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [bansuriMuted, setBansuriMuted] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const continuousRef = useRef(false);
  const bansuriRef = useRef<BansuriEngine | null>(null);
  const chantBufferRef = useRef<AudioBuffer | null>(null);
  const chantSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playSessionRef = useRef(0);
  const progressTimerRef = useRef<number | null>(null);
  const endFadeRef = useRef<number | null>(null);

  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);

  const clearTimersAndChant = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (endFadeRef.current !== null) {
      window.clearTimeout(endFadeRef.current);
      endFadeRef.current = null;
    }
    if (chantSourceRef.current) {
      try {
        chantSourceRef.current.onended = null;
        chantSourceRef.current.stop();
        chantSourceRef.current.disconnect();
      } catch {}
      chantSourceRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    playSessionRef.current += 1;
    clearTimersAndChant();
    bansuriRef.current?.fadeOutAndStop(0.6);
    setIsPlaying(false);
    setIsLoading(false);
    setProgressPct(0);
  }, [clearTimersAndChant]);

  useEffect(() => {
    bansuriRef.current = new BansuriEngine();
    return () => {
      playSessionRef.current += 1;
      clearTimersAndChant();
      bansuriRef.current?.destroy();
    };
  }, [clearTimersAndChant]);

  const ensureDecodedChantBuffer = async (ctx: AudioContext): Promise<AudioBuffer> => {
    if (chantBufferRef.current) return chantBufferRef.current;

    const res = await fetch(resolveApiUrl('/api/audio/harivansh-chant'));
    if (!res.ok) {
      let msg = 'Unable to load devotional voice audio right now.';
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // fallback message
      }
      throw new Error(msg);
    }

    const arrayBuf = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    chantBufferRef.current = decoded;
    return decoded;
  };

  const scheduleChantBuffer = useCallback(
    (ctx: AudioContext, buffer: AudioBuffer, sessionId: number, delaySeconds: number) => {
      if (playSessionRef.current !== sessionId) return;
      clearTimersAndChant();

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(0.96, ctx.currentTime);
      source.connect(voiceGain);
      voiceGain.connect(ctx.destination);

      const startAt = ctx.currentTime + delaySeconds;
      source.start(startAt);
      chantSourceRef.current = source;

      const dur = Math.max(buffer.duration, 0.1);
      progressTimerRef.current = window.setInterval(() => {
        if (playSessionRef.current !== sessionId) return;
        const elapsed = Math.max(0, ctx.currentTime - startAt);
        setProgressPct(Math.min(100, (elapsed / dur) * 100));
      }, 180);

      source.onended = () => {
        if (playSessionRef.current !== sessionId) return;
        if (progressTimerRef.current !== null) {
          window.clearInterval(progressTimerRef.current);
          progressTimerRef.current = null;
        }
        chantSourceRef.current = null;

        if (continuousRef.current) {
          // Peaceful 2.4s bansuri interlude before repeating the sacred chant
          setProgressPct(0);
          endFadeRef.current = window.setTimeout(() => {
            if (playSessionRef.current !== sessionId) return;
            scheduleChantBuffer(ctx, buffer, sessionId, 0.05);
          }, 2400);
        } else {
          // Let soft bansuri linger peacefully for ~2.8s after the chant finishes
          setProgressPct(100);
          endFadeRef.current = window.setTimeout(() => {
            if (playSessionRef.current !== sessionId) return;
            bansuriRef.current?.fadeOutAndStop(2.0);
            setIsPlaying(false);
            setProgressPct(0);
          }, 2800);
        }
      };
    },
    [clearTimersAndChant],
  );

  const handlePlay = async () => {
    const sessionId = playSessionRef.current + 1;
    playSessionRef.current = sessionId;

    setErrorMsg(null);
    setIsLoading(true);
    setProgressPct(0);

    // Unlock Web Audio synchronously inside the tap/click gesture (works reliably on iOS & Android)
    const engine = bansuriRef.current;
    if (!engine) return;
    const ctx = bansuriMuted ? engine.ensureContext() : engine.start(0.22);

    try {
      const buffer = await ensureDecodedChantBuffer(ctx);
      if (playSessionRef.current !== sessionId) return;

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      setIsLoading(false);
      setIsPlaying(true);

      // Gentle 0.85s bansuri opening before the deep male voice enters
      scheduleChantBuffer(ctx, buffer, sessionId, 0.85);
    } catch (err) {
      if (playSessionRef.current !== sessionId) return;
      setIsLoading(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to play devotional audio.');
      if (bansuriMuted) {
        setIsPlaying(false);
      } else {
        setIsPlaying(true);
      }
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying || isLoading) {
      stopPlayback();
    } else {
      void handlePlay();
    }
  };

  const handleToggleBansuri = () => {
    const nextMuted = !bansuriMuted;
    setBansuriMuted(nextMuted);
    if (isPlaying) {
      if (nextMuted) {
        bansuriRef.current?.setVolume(0.0001);
      } else {
        bansuriRef.current?.start(0.22);
        bansuriRef.current?.setVolume(0.22);
      }
    }
  };

  return (
    <>
      <section
        aria-label="Sacred Opening Invocation"
        className="w-full min-h-[300px] sm:min-h-[430px] lg:min-h-[520px] flex items-center justify-center bg-[#FFF4E2] text-[#2B170E] border-b border-[#D8B46E]/60 relative overflow-hidden"
      >
        {/* Warm golden temple radiance */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(245,197,94,0.30)_0%,rgba(255,244,226,0.38)_54%,rgba(236,204,148,0.24)_100%)]"
        />

        {/* Uploaded Radhe Radhe Sacred Mandala Background — smooth continuous rotation on mobile & desktop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <div className="relative w-[min(94vw,430px)] sm:w-[680px] lg:w-[840px] aspect-square rounded-full overflow-hidden mix-blend-multiply opacity-95 animate-[spin_36s_linear_infinite] will-change-transform">
            <img
              src="/assets/aistudio/lord-krishnas-radhe-name-written-260nw-2420973113_a4304922.webp"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute top-0 left-0 w-full h-auto max-w-none select-none contrast-[1.45] saturate-[1.9] brightness-[0.95]"
            />
          </div>
          {/* Soft luminous center cushion only right behind the central text, leaving every Radhe ring vivid */}
          <div className="absolute w-[min(90vw,420px)] sm:w-[620px] lg:w-[760px] h-[180px] sm:h-[270px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,244,226,0.72)_0%,rgba(255,244,226,0.36)_56%,transparent_82%)]" />
        </div>

        <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-12 sm:py-24 lg:py-28 text-center">
          <div className="w-full mx-auto flex flex-col items-center">
            <EkagraLogo className="h-14 sm:h-20 w-auto mb-3 sm:mb-4 drop-shadow-[0_2px_10px_rgba(255,244,226,0.9)]" />
            <p className="text-[11px] sm:text-sm font-semibold tracking-[0.2em] sm:tracking-[0.22em] text-[#8C5A1B] mb-3 sm:mb-5 drop-shadow-[0_0_10px_rgba(255,244,226,1)]">
              मंगलाचरण · श्री वृन्दावन धाम
            </p>

            {/* Opening Sacred Invocation */}
            <h2 className="font-devanagari text-[clamp(2rem,6.6vw,5.4rem)] leading-[1.22] font-extrabold text-[#6E1A11] tracking-[0.02em] sm:tracking-[0.05em] [text-shadow:0_0_24px_rgba(255,244,226,1),0_0_10px_rgba(255,244,226,0.98)]">
              ॥ श्री राधा वल्लभ श्री हरिवंश ॥
            </h2>
          </div>
        </div>
      </section>

      {/* Compact Floating Sound Control at Bottom-Right of the Page (Safe-Area Aware for Mobile) */}
      <div
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 sm:bottom-5 sm:right-5 z-40 no-print flex flex-col items-end gap-2"
        aria-label="Mantra sound controls"
      >
        {errorMsg && (
          <p
            role="alert"
            className="text-[11px] text-rose-800 bg-white/95 border border-rose-200 px-3 py-1.5 rounded-md shadow-md max-w-[260px]"
          >
            {errorMsg}
          </p>
        )}

        <div className="relative bg-white/95 backdrop-blur-md border border-[#D4D4D8] rounded-md shadow-md p-1 flex items-center gap-1 overflow-hidden">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isLoading}
            aria-label={isPlaying ? 'Pause mantra chant' : 'Play mantra chant and bansuri'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6E1A11] hover:bg-[#4F110A] rounded transition-colors whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-[36px] disabled:opacity-75"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span>{isLoading ? '...' : isPlaying ? 'Pause' : 'नाद'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleBansuri}
            title={bansuriMuted ? 'Unmute bansuri' : 'Mute bansuri'}
            aria-label={bansuriMuted ? 'Enable background bansuri' : 'Mute background bansuri'}
            className={`w-9 h-9 inline-flex items-center justify-center rounded transition-colors shrink-0 ${
              bansuriMuted
                ? 'text-[#71717A] hover:bg-[#F4F4F5]'
                : 'text-[#6E1A11] bg-[#FFF4E2] hover:bg-[#FBE6C2]'
            }`}
          >
            {bansuriMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setContinuousMode((v) => !v)}
            aria-pressed={continuousMode}
            title={continuousMode ? 'Loop On' : 'Loop Off'}
            aria-label={continuousMode ? 'Disable continuous chant loop' : 'Enable continuous chant loop'}
            className={`w-9 h-9 inline-flex items-center justify-center rounded transition-colors shrink-0 ${
              continuousMode
                ? 'text-[#6E1A11] bg-[#6E1A11]/12'
                : 'text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          {isPlaying && (
            <button
              type="button"
              onClick={() => {
                stopPlayback();
                window.setTimeout(() => void handlePlay(), 120);
              }}
              title="Replay"
              aria-label="Replay invocation"
              className="w-9 h-9 inline-flex items-center justify-center rounded text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          {isPlaying && (
            <progress
              value={Math.max(4, Math.round(progressPct))}
              max={100}
              aria-label="Mantra playback progress"
              className="absolute inset-x-0 bottom-0 w-full h-0.5 accent-[#6E1A11] bg-transparent"
            />
          )}
        </div>
      </div>
    </>
  );
}
