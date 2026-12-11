"use client";

// Text size, line spacing, width and paper colour.
import { ReadingAppearance } from "@audio-book-library/core";
import Modal from "../../components/modal";
import type { Dispatch, SetStateAction } from "react";

export function AppearanceDialog({
  setAppearanceOpen,
  appearance,
  setAppearance,
  chooseSurface,
}: {
  setAppearanceOpen: Dispatch<SetStateAction<boolean>>;
  appearance: ReadingAppearance;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  chooseSurface: (surface: "paper" | "sepia" | "night") => void;
}) {
  return (
    <Modal
      title="Make yourself comfortable."
      className="appearance-panel"
      closeLabel="Close reading appearance"
      onClose={() => setAppearanceOpen(false)}
      footer={
        <button
          className="primary-button"
          onClick={() => setAppearanceOpen(false)}
        >
          Done
        </button>
      }
    >
      <p>Set the page to your pace.</p>
      <div className="appearance-size">
        <span>Text size</span>
        <button
          aria-label="Smaller text"
          disabled={appearance.size <= 17}
          onClick={() => setAppearance((a) => ({ ...a, size: a.size - 1 }))}
        >
          A−
        </button>
        <output aria-label="Reading text size">{appearance.size}</output>
        <button
          aria-label="Larger text"
          disabled={appearance.size >= 32}
          onClick={() => setAppearance((a) => ({ ...a, size: a.size + 1 }))}
        >
          A+
        </button>
      </div>
      <fieldset>
        <legend>Typeface</legend>
        <div>
          {(["serif", "sans"] as const).map((font) => (
            <button
              key={font}
              aria-pressed={appearance.font === font}
              onClick={() => setAppearance((a) => ({ ...a, font }))}
            >
              {font === "serif" ? "Book serif" : "Clean sans"}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Line spacing</legend>
        <div>
          {[1.5, 1.75, 2].map((leading, i) => (
            <button
              key={leading}
              aria-pressed={appearance.leading === leading}
              onClick={() => setAppearance((a) => ({ ...a, leading }))}
            >
              {["Compact", "Comfort", "Airy"][i]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Page width</legend>
        <div>
          {(["comfortable", "wide"] as const).map((width) => (
            <button
              key={width}
              aria-pressed={appearance.width === width}
              onClick={() => setAppearance((a) => ({ ...a, width }))}
            >
              {width === "wide" ? "Wide" : "Comfortable"}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Page colour</legend>
        <div>
          {(["paper", "sepia", "night"] as const).map((surface) => (
            <button
              className={`surface-${surface}`}
              key={surface}
              aria-pressed={appearance.surface === surface}
              onClick={() => chooseSurface(surface)}
            >
              {surface[0].toUpperCase() + surface.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>
    </Modal>
  );
}
