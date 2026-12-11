"use client";

// A button that shows only an icon, with a spoken label.

import { type ReactNode } from "react";

export const spring = { type: "spring" as const, stiffness: 280, damping: 30 };

export function IconButton({
  label,
  onClick,
  children,
  active = false,
  className = "",
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={`icon-button ${active ? "selected" : ""} ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
