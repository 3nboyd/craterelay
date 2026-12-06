import { useEffect, useRef, useState } from "react";
import type { PreviewSource, Track } from "./types";
export function usePreview(previewStart: "middle" | "beginning" = "middle") {
  const audio = useRef<HTMLAudioElement | null>(null),
    serial = useRef(0),
    active = useRef<Track | null>(null);
  const [level, setLevel] = useState(1);
  const [track, setTrack] = useState<Track | null>(null),
    [playing, setPlaying] = useState(false),
    [loading, setLoading] = useState(false),
    [position, setPosition] = useState(0),
    [length, setLength] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    const el = new Audio();
    el.preload = "metadata";
    el.dataset.preview = "true";
    el.hidden = true;
    document.body.appendChild(el);
    audio.current = el;
    const update = () => {
      setPosition(el.currentTime || 0);
      setLength(Number.isFinite(el.duration) ? el.duration : 0);
    };
    const play = () => setPlaying(true),
      pause = () => setPlaying(false);
    const fail = () => {
      setPlaying(false);
      setLoading(false);
      setError(
        "This file could not be decoded. Try another format or locate the original audio.",
      );
    };
    el.addEventListener("timeupdate", update);
    el.addEventListener("durationchange", update);
    el.addEventListener("play", play);
    el.addEventListener("pause", pause);
    el.addEventListener("error", fail);
    return () => {
      serial.current++;
      el.pause();
      el.removeAttribute("src");
      el.load();
      el.remove();
      audio.current = null;
    };
  }, []);
  async function start(source: PreviewSource, current: Track, ticket: number) {
    if (ticket !== serial.current) return;
    if (!source.available || !source.url) {
      setError(
        source.message ||
          "Audio file unavailable. Connect its drive or locate the file.",
      );
      setLoading(false);
      return;
    }
    const el = audio.current!;
    el.muted = true;
    el.src = source.url;
    el.onseeked = () => {
      if (ticket === serial.current) el.muted = false;
    };
    let seekToMiddle = true;
    const seekWhenReady = () => {
      if (ticket !== serial.current) return;
      const seconds = el.duration;
      if (seekToMiddle && Number.isFinite(seconds) && seconds > 0) {
        seekToMiddle = false;
        el.currentTime = previewStart === "middle" ? seconds / 2 : 0;
        if (previewStart === "beginning") el.muted = false;
        setLength(seconds);
        setPosition(previewStart === "middle" ? seconds / 2 : 0);
      }
    };
    el.onloadedmetadata = seekWhenReady;
    el.ondurationchange = seekWhenReady;
    try {
      await el.play();
      if (ticket !== serial.current) return;
      setError("");
      setLoading(false);
    } catch (e) {
      if (ticket === serial.current) {
        setLoading(false);
        setError(e instanceof Error ? e.message : "Playback failed.");
      }
    }
    if (ticket === serial.current) active.current = current;
  }
  async function toggle(current: Track) {
    const el = audio.current;
    if (!el) return;
    if (active.current?.id === current.id && el.src && !error) {
      if (el.paused) {
        try {
          await el.play();
        } catch (e) {
          setError(String(e));
        }
      } else el.pause();
      return;
    }
    const ticket = ++serial.current;
    el.pause();
    el.removeAttribute("src");
    el.load();
    active.current = current;
    setTrack(current);
    setPosition(0);
    setLength(0);
    setError("");
    setLoading(true);
    if (!window.crate) {
      setError("Audio preview requires the desktop app.");
      setLoading(false);
      return;
    }
    try {
      await start(await window.crate.preview(current.id), current, ticket);
    } catch (e) {
      if (ticket === serial.current) {
        setLoading(false);
        setError(e instanceof Error ? e.message : String(e));
      }
    }
  }
  async function locate() {
    if (!track || !window.crate) return;
    const ticket = ++serial.current;
    setLoading(true);
    try {
      const source = await window.crate.locateAudio(track.id);
      if (source) await start(source, track, ticket);
      else setLoading(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }
  function stop() {
    serial.current++;
    const el = audio.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    active.current = null;
    setTrack(null);
    setError("");
    setPlaying(false);
    setLoading(false);
  }
  function seek(value: number) {
    const el = audio.current;
    if (el && Number.isFinite(el.duration)) {
      el.currentTime = Math.max(0, Math.min(el.duration, value));
      setPosition(el.currentTime);
    }
  }
  function volume(value: number) {
    setLevel(value);
    if (audio.current) audio.current.volume = value;
  }
  return {
    track,
    playing,
    loading,
    position,
    length,
    error,
    toggle,
    locate,
    stop,
    seek,
    volume,
    level,
  };
}
