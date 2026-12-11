"use client";
import { useEffect } from "react";
import { applyLook, looks, setLook, useLook } from "../lib/look";
import Modal from "./modal";

/** Applies the saved theme on every screen, including sign-in. */
export function LookSync() {
  const look = useLook();
  useEffect(() => applyLook(look), [look]);
  return null;
}

export default function ThemePicker({ onClose }: { onClose: () => void }) {
  const look = useLook();
  return (
    <Modal title="Choose a theme" onClose={onClose} footer={<button type="button" className="primary-button" onClick={onClose}>Done</button>}>
      <fieldset className="theme-choices">
        <legend className="sr-only">Theme</legend>
        {looks.map((l) => (
          <label key={l.id} className="theme-choice">
            <input type="radio" name="theme" value={l.id} checked={look === l.id} onChange={() => setLook(l.id)} />
            <span className="theme-swatch" aria-hidden="true">
              {l.swatch.map((color) => <i key={color} style={{ background: color }} />)}
            </span>
            <span className="theme-name"><strong>{l.name}</strong><small>{l.detail}</small></span>
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
