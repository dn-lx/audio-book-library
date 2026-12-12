"use client";

// The play bar at the bottom of the screen.

import { useLayoutEffect, useRef } from "react";
import {
  BookOpen,
  Clock,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  ArrowCounterClockwise,
  ArrowClockwise,
  DotsThree,
} from "@phosphor-icons/react";
import { clamp, formatTime } from "@audio-book-library/core";
import { type Playback } from "../../lib/playback";
import { useCoverImage } from "../library/book-cover";
import { IconButton } from "../../components/icon-button";

export function AudioBars({ playing }: { playing: boolean }) {
  return (
    <span
      className={`audio-bars ${playing ? "playing" : ""}`}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** The play bar at the bottom of the screen. */
export function Player({
  p,
  reading,
  onOpen,
}: {
  p: Playback;
  reading: boolean;
  onOpen: () => void;
}) {
  const host = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = host.current,
      shell = element?.closest<HTMLElement>(".app-shell");
    if (!element || !shell) return;
    const measure = () =>
      shell.style.setProperty(
        "--player",
        `${Math.ceil(element.getBoundingClientRect().height)}px`,
      );
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--player");
    };
  }, []);
  const b = p.book!,
    ch = b.chapters[p.chapter];
  const BookInfo = reading ? "div" : "button";
  const cover = useCoverImage(b);
  return (
    <section ref={host} className="player" aria-label="Audiobook player">
      <BookInfo
        className="player-book"
        onClick={reading ? undefined : onOpen}
        aria-label={reading ? undefined : "Open current book"}
      >
        <div className="mini-cover">
          {cover.src ? (
            <img src={cover.src} alt="" onError={cover.onError} />
          ) : (
            <BookOpen size={24} />
          )}
        </div>
        <div>
          <strong>{b.title}</strong>
          <span>{ch.title}</span>
        </div>
        <AudioBars playing={p.playing} />
      </BookInfo>
      <div className="player-center">
        <div className="playback-buttons">
          <IconButton
            label="Previous audio chapter"
            disabled={p.previousChapter === null}
            onClick={() =>
              p.previousChapter !== null &&
              p.load(p.previousChapter, 0, p.playing)
            }
          >
            <SkipBack size={18} weight="fill" />
          </IconButton>
          <button
            className="skip-button"
            aria-label="Back 10 seconds"
            onClick={() => p.skip(-10)}
          >
            <ArrowCounterClockwise />
            <span>10s</span>
          </button>
          <button
            className={`play-button ${p.loading ? "is-loading" : ""}`}
            aria-label={p.playing ? "Pause narration" : "Play narration"}
            onClick={p.toggle}
          >
            {p.playing ? (
              <Pause weight="fill" size={23} />
            ) : (
              <Play weight="fill" size={23} />
            )}
          </button>
          <button
            className="skip-button"
            aria-label="Forward 10 seconds"
            onClick={() => p.skip(10)}
          >
            <ArrowClockwise />
            <span>10s</span>
          </button>
          <IconButton
            label="Next audio chapter"
            disabled={p.nextChapter === null}
            onClick={() =>
              p.nextChapter !== null && p.load(p.nextChapter, 0, p.playing)
            }
          >
            <SkipForward size={18} weight="fill" />
          </IconButton>
        </div>
        <div className="seek-row">
          <time>{formatTime(p.time)}</time>
          <input
            aria-label="Chapter playback position"
            type="range"
            min="0"
            max={ch.duration || 1}
            step="0.1"
            value={clamp(p.time, 0, ch.duration || 1)}
            onChange={(e) => p.seek(Number(e.target.value))}
            style={
              {
                "--filled": `${(p.time / (ch.duration || 1)) * 100}%`,
              } as React.CSSProperties
            }
          />
          <time>{formatTime(ch.duration)}</time>
        </div>
      </div>
      <div className="player-options">
        <label className="speed-control">
          <span className="sr-only">Playback speed</span>
          <select
            aria-label="Playback speed"
            value={p.rate}
            onChange={(e) => p.setRate(Number(e.target.value))}
          >
            {[0.75, 0.85, 1, 1.15, 1.25, 1.5, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <details className="player-more">
          <summary aria-label="More playback options">
            <DotsThree size={20} weight="bold" />
          </summary>
          <div>
            <label className={`timer-control ${p.sleep ? "on" : ""}`}>
              <Clock size={18} />
              <select
                aria-label="Sleep timer"
                value={p.sleep ? "active" : "0"}
                onChange={(e) => {
                  if (e.target.value !== "active")
                    p.setSleepTimer(Number(e.target.value));
                }}
              >
                <option value="0">Sleep timer</option>
                {p.sleep > 0 && (
                  <option value="active">{formatTime(p.sleep)} left</option>
                )}
                {[5, 15, 30, 60].map((m) => (
                  <option value={m} key={m}>
                    {m} minutes
                  </option>
                ))}
                {p.sleep > 0 && <option value="0">Cancel timer</option>}
              </select>
            </label>
            <label className="volume-control">
              <SpeakerHigh size={19} />
              <input
                aria-label="Volume"
                type="range"
                min="0"
                max="1"
                step="0.05"
                defaultValue="1"
                onChange={(e) => p.setVolume(Number(e.target.value))}
              />
            </label>
          </div>
        </details>
      </div>
    </section>
  );
}
