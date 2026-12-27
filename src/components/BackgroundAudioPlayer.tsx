import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

const AUDIO_SRC = '/assets/audio/radha-naam-jap.mp3';
const DEFAULT_VOLUME = 0.7;

export function BackgroundAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);
  const userMutedRef = useRef(false);
  const autoMutedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [autoMuted, setAutoMuted] = useState(false);

  const attemptAutoplayOnLoad = useCallback(async (): Promise<void> => {
    const audio = audioRef.current;
    if (!audio || userPausedRef.current) return;

    audio.loop = true;

    // 1. First attempt immediate unmuted autoplay at 70% volume
    if (!userMutedRef.current) {
      audio.volume = DEFAULT_VOLUME;
      audio.muted = false;
      try {
        await audio.play();
        autoMutedRef.current = false;
        setAutoMuted(false);
        setIsMuted(false);
        setIsPlaying(true);
        return;
      } catch {
        // Browser blocked unmuted autoplay without a trusted gesture
      }
    }

    // 2. Fallback: start playback immediately muted (permitted by modern browsers on load)
    audio.muted = true;
    audio.volume = DEFAULT_VOLUME;
    try {
      await audio.play();
      const shouldShowAutoMuted = !userMutedRef.current;
      autoMutedRef.current = shouldShowAutoMuted;
      setAutoMuted(shouldShowAutoMuted);
      setIsMuted(true);
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, []);

  const unmuteFromGesture = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || userPausedRef.current || userMutedRef.current) return;

    audio.volume = DEFAULT_VOLUME;
    audio.muted = false;
    autoMutedRef.current = false;
    setAutoMuted(false);
    setIsMuted(false);

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handlePlay = () => {
      setIsPlaying(true);
    };
    const handlePause = () => {
      setIsPlaying(false);
    };
    const handleVolumeChange = () => {
      setIsMuted(audio.muted || audio.volume === 0);
    };
    const handleCanPlay = () => {
      if (audio.paused && !userPausedRef.current) {
        void attemptAutoplayOnLoad();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && audio.paused && !userPausedRef.current) {
        void attemptAutoplayOnLoad();
      }
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('volumechange', handleVolumeChange);
    audio.addEventListener('canplaythrough', handleCanPlay, { once: true });
    document.addEventListener('visibilitychange', handleVisibility);

    void attemptAutoplayOnLoad();

    const interactionEvents: (keyof WindowEventMap)[] = [
      'pointerdown',
      'touchstart',
      'keydown',
      'click',
    ];

    const cleanupListeners = () => {
      for (const evt of interactionEvents) {
        window.removeEventListener(evt, handleFirstInteraction);
      }
    };

    const handleFirstInteraction = (event: Event) => {
      if (userPausedRef.current || userMutedRef.current) {
        cleanupListeners();
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest('[data-audio-control="true"]')) {
        return;
      }
      const current = audioRef.current;
      if (!current) return;

      if (!current.paused && !current.muted && !autoMutedRef.current) {
        cleanupListeners();
        return;
      }

      void unmuteFromGesture().then(() => {
        if (!current.paused && !current.muted) {
          cleanupListeners();
        }
      });
    };

    for (const evt of interactionEvents) {
      window.addEventListener(evt, handleFirstInteraction, { passive: true });
    }

    return () => {
      cleanupListeners();
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('volumechange', handleVolumeChange);
      audio.removeEventListener('canplaythrough', handleCanPlay);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [attemptAutoplayOnLoad, unmuteFromGesture]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    // If playing silently due to browser autoplay policy, clicking activates sound at 70%
    if (!audio.paused && autoMutedRef.current) {
      userMutedRef.current = false;
      await unmuteFromGesture();
      return;
    }

    if (!audio.paused) {
      userPausedRef.current = true;
      audio.pause();
      setIsPlaying(false);
      return;
    }

    userPausedRef.current = false;
    userMutedRef.current = false;
    autoMutedRef.current = false;
    setAutoMuted(false);
    audio.muted = false;
    audio.volume = DEFAULT_VOLUME;
    try {
      await audio.play();
      setIsMuted(false);
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleToggleMute = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    const currentlyMuted = audio.muted || autoMutedRef.current;
    if (currentlyMuted) {
      userMutedRef.current = false;
      userPausedRef.current = false;
      await unmuteFromGesture();
    } else {
      userMutedRef.current = true;
      autoMutedRef.current = false;
      audio.muted = true;
      setAutoMuted(false);
      setIsMuted(true);
    }
  };

  const needsSoundUnlock = (isPlaying && autoMuted) || (!isPlaying && !userPausedRef.current);

  return (
    <>
      <audio
        ref={audioRef}
        src={AUDIO_SRC}
        autoPlay
        preload="auto"
        loop
        playsInline
      />

      <div
        data-audio-control="true"
        aria-label="Background devotional audio controls"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 sm:bottom-5 sm:right-5 z-40 no-print flex items-center gap-1 bg-white/95 backdrop-blur-md border border-[#D8B46E]/80 rounded-md shadow-md p-1"
      >
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-pressed={isPlaying && !autoMuted}
          aria-label={
            needsSoundUnlock
              ? 'Enable Radha Naam Jap sound at 70% volume'
              : isPlaying
                ? 'Pause Radha Naam Jap audio'
                : 'Play Radha Naam Jap audio'
          }
          title={needsSoundUnlock ? 'Tap for sound (70%)' : isPlaying ? 'Pause audio' : 'Play audio'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6E1A11] hover:bg-[#4F110A] rounded transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
        >
          {isPlaying && !autoMuted ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>{needsSoundUnlock ? 'Tap for Sound' : 'Play'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => void handleToggleMute()}
          aria-pressed={isMuted}
          aria-label={isMuted ? 'Unmute audio (70% volume)' : 'Mute audio'}
          title={isMuted ? 'Unmute (70%)' : 'Mute'}
          className={`w-9 h-9 inline-flex items-center justify-center rounded transition-colors shrink-0 ${
            isMuted
              ? 'text-[#71717A] hover:bg-[#F4F4F5]'
              : 'text-[#6E1A11] bg-[#FFF4E2] hover:bg-[#FBE6C2]'
          }`}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </>
  );
}
