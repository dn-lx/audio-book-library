"use client";

import { useId, useState, type ReactNode } from "react";
import { X } from "@phosphor-icons/react";

function matchesAccept(file: File, accept: string) {
  const tokens = accept.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!tokens.length) return true;
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return tokens.some(token => {
    if (token.startsWith(".")) return name.endsWith(token);
    if (token.endsWith("/*")) return mime.startsWith(token.slice(0, -1));
    return mime === token;
  });
}

export default function FileDropzone({
  label, hint, accept, file, onFile, icon, id, compact = false, maxBytes = 25 * 1024 * 1024,
}: {
  label: string;
  hint: string;
  accept: string;
  file: File | null;
  onFile: (file: File | null) => void;
  icon: ReactNode;
  id?: string;
  compact?: boolean;
  maxBytes?: number;
}) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const detailsId = useId();
  const details = file
    ? `${file.name} · ${file.size >= 1024 ** 2 ? `${(file.size / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(file.size / 1024)} KB`}`
    : hint;

  function pick(candidate: File | undefined) {
    if (!candidate) return;
    if (!matchesAccept(candidate, accept)) {
      setError("This file type is not supported here.");
      return;
    }
    if (candidate.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      setError(`Choose a file smaller than ${mb} MB.`);
      return;
    }
    setError("");
    onFile(candidate);
  }

  return (
    <>
      <label
        className={`file-picker dropzone${compact ? " compact" : ""}${dragging ? " is-dragging" : ""}${file ? " has-file" : ""}`}
        onDragOver={e => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={e => {
          if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
          setDragging(false);
        }}
        onDrop={e => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files[0]);
        }}
      >
        <i aria-hidden="true">{icon}</i>
        <span><strong>{label}</strong><small id={detailsId}>{details}</small></span>
        <input id={id} type="file" accept={accept} aria-label={label} aria-describedby={detailsId} onChange={e => {
          pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = "";
        }} />
        {file && (
          <button type="button" className="file-picker-clear" aria-label={`Remove ${label}`} onClick={e => {
            e.preventDefault();
            e.stopPropagation();
            setError("");
            onFile(null);
            e.currentTarget.parentElement?.querySelector("input")?.focus();
          }}>
            <X size={16} />
          </button>
        )}
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}
