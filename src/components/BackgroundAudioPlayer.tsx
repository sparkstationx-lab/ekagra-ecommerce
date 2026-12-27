import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

const AUDIO_SRC = '/assets/audio/radha-naam-jap.mp3';
const DEFAULT_VOLUME = 0.7;

export function BackgroundAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);

  const attemptPlay = useCallback(async (fromUserGesture = false): Promise<boolean> => {
    const audio = audioRef.current;
    if (!audio) return false;
    if (userPausedRef.current && !fromUserGesture) return false;

    audio.volume = DEFAULT_VOLUME;
    audio.muted = fromUserGesture ? audio.muted : false;

    try {
      await audio.play();
      setIsPlaying(true);
      setAwaitingGesture(false);
      return true;
    } catch {
      setIsPlaying(false);
      setAwaitingGesture(true);
      return false;
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = DEFAULT_VOLUME;
    audio.muted = false;
    audio.loop = true;

    const handlePlay = () => {
      audio.volume = DEFAULT_VOLUME;
      setIsPlaying(true);
      setAwaitingGesture(false);
    };
    const handlePause = () => {
      setIsPlaying(false);
    };
    const handleVolumeChange = () => {
      setIsMuted(audio.muted || audio.volume === 0);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('volumechange', handleVolumeChange);

    void attemptPlay(false);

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
      if (userPausedRef.current) {
        cleanupListeners();
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest('[data-audio-control="true"]')) {
        return;
      }
      const current = audioRef.current;
      if (!current) return;
      if (!current.paused) {
        cleanupListeners();
        return;
      }
      current.volume = DEFAULT_VOLUME;
      current
        .play()
        .then(() => {
          setIsPlaying(true);
          setAwaitingGesture(false);
          cleanupListeners();
        })
        .catch(() => {
          // Keep awaitingGesture true until an accepted gesture occurs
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
    };
  }, [attemptPlay]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      userPausedRef.current = true;
      audio.pause();
      setIsPlaying(false);
      return;
    }

    userPausedRef.current = false;
    await attemptPlay(true);
  };

  const handleToggleMute = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    const nextMuted = !isMuted;
    audio.muted = nextMuted;
    if (!nextMuted) {
      audio.volume = DEFAULT_VOLUME;
      // If playback hadn't started yet due to autoplay block, unmuting also starts playback
      if (audio.paused) {
        userPausedRef.current = false;
        await attemptPlay(true);
      }
    }
    setIsMuted(nextMuted);
  };

  const showResumeHint = awaitingGesture && !isPlaying && !userPausedRef.current;

  return (
    <>
      <audio ref={audioRef} src={AUDIO_SRC} preload="auto" loop playsInline />

      <div
        data-audio-control="true"
        aria-label="Background devotional audio controls"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 sm:bottom-5 sm:right-5 z-40 no-print flex items-center gap-1 bg-white/95 backdrop-blur-md border border-[#D8B46E]/80 rounded-md shadow-md p-1"
      >
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-pressed={isPlaying}
          aria-label={isPlaying ? 'Pause Radha Naam Jap audio' : 'Play Radha Naam Jap audio'}
          title={isPlaying ? 'Pause audio' : 'Play audio'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6E1A11] hover:bg-[#4F110A] rounded transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              <span>{showResumeHint ? 'Tap to Play' : 'Play'}</span>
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
