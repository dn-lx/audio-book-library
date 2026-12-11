"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft, ArrowsLeftRight, Browser, Cloud, Database, DeviceMobile, Headphones,
  HardDrives, Laptop, Palette, ShieldCheck, Stack,
} from "@phosphor-icons/react";
import ThemePicker from "../../components/theme-picker";
import { looks, useLook } from "../../lib/look";

const architecture = [
  { title: "Your Device", detail: "Read, listen and save books on the web or mobile app.", icon: Laptop },
  { title: "Edge API & Sync", detail: "Sign in and sync reading positions, bookmarks and notes.", icon: Cloud },
  { title: "Cloud Narration & Database", detail: "Generate audio on request and store account data privately.", icon: Database },
];

const technologies = [
  { title: "Web App", icon: Browser, detail: "Next.js 16 static export, React 19, TypeScript, Motion, Phosphor Icons and self-hosted variable fonts. PDF.js renders original pages, and the PWA service worker supports offline reading." },
  { title: "Mobile App", icon: DeviceMobile, detail: "Expo 58 and React Native 0.88, with expo-audio for playback, expo-secure-store for session credentials, and AsyncStorage for preferences and reading state." },
  { title: "Shared Core", icon: Stack, detail: "@audio-book-library/core handles book validation, reading positions, word timing and voice labels across web and mobile." },
  { title: "Hosting & Edge", icon: Cloud, detail: "Netlify serves the web app. Its Functions and Edge backend for the frontend connect to Supabase Edge Functions running on Deno." },
  { title: "Audio & Alignment", icon: Headphones, detail: "On request, PageChime sends book text to Alibaba Cloud DashScope for Qwen-Audio 3.1 Plus narration, with automatic fallback to Modal serverless GPU narration. FFmpeg masters audio to −18 LUFS. faster-whisper and stable-ts align the recording to the text." },
];

const tables = [
  ["book_reader_accounts", "Reader identities and roles"],
  ["book_reader_sessions", "Session token hashes and expiration"],
  ["book_reader_invites", "Account invitations and redemption"],
  ["book_reader_state", "Synced reading positions, bookmarks and notes"],
  ["book_narration_jobs", "Audiobook requests, progress and output references"],
  ["narration_engines", "Available voices, narration settings and rates"],
  ["book_credit_ledger", "Audio credit grants, charges and refunds"],
  ["book_reader_shared_books", "Published book metadata and private file references"],
  ["book_reader_rate_limits", "Request limits and counters"],
];

export default function AboutPage() {
  const [themeOpen, setThemeOpen] = useState(false);
  const look = useLook();
  const themeName = looks.find(theme => theme.id === look)?.name;

  return (
    <div className="about-page">
      <header className="topbar">
        <Link href="/" className="topbar-back"><ArrowLeft size={16} aria-hidden="true" /><span>Back to library</span></Link>
        <div className="about-brand">
          <img src="/icons/pagechime.svg" alt="" width={28} height={28} />
          <span>PageChime</span>
        </div>
        <button type="button" className="icon-button" aria-label="Themes" aria-haspopup="dialog"
          title={`Themes · ${themeName}`} onClick={() => setThemeOpen(true)}><Palette /></button>
      </header>
      <main className="about-main">
        <section className="about-hero" aria-labelledby="about-title">
          <h1 id="about-title">How PageChime works</h1>
          <p>Read and listen on your device. Your account syncs your place across devices, and you can turn a book into an audiobook when you choose.</p>
          <ol className="about-flow">
            {architecture.map(({ title, detail, icon: Icon }, index) => (
              <li key={title}>
                {index > 0 && <ArrowsLeftRight className="about-flow-arrow" size={18} aria-hidden="true" />}
                <Icon size={24} aria-hidden="true" />
                <h2>{title}</h2>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="about-section" aria-labelledby="technology-title">
          <h2 id="technology-title">Technologies We Use</h2>
          <div className="about-tech-grid">
            {technologies.map(({ title, icon: Icon, detail }) => (
              <article key={title} className="about-card">
                <Icon size={22} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="about-section" aria-labelledby="storage-title">
          <h2 id="storage-title">Where Everything Is Saved</h2>
          <div className="about-storage-grid">
            <article className="about-card">
              <HardDrives size={22} aria-hidden="true" />
              <h3>On Your Device</h3>
              <ul>
                <li>Imported books, covers, PDFs and attached audio use account-scoped IndexedDB (<code>leaf-library-&lt;account&gt;</code>) on the web and local files on mobile.</li>
                <li>Web offline copies use Cache Storage. Preferences and the sync outbox use <code>localStorage</code>.</li>
                <li>Guest reading state lives in memory for the current visit.</li>
                <li>Web sessions use <code>HttpOnly</code> cookies. The mobile app stores session credentials in SecureStore.</li>
              </ul>
            </article>
            <article className="about-card">
              <Cloud size={22} aria-hidden="true" />
              <h3>In the Cloud</h3>
              <ul>
                <li>Account data, bookmarks, notes and reading positions are stored in PostgreSQL on Supabase.</li>
                <li>A private Supabase Storage bucket holds narration output. Downloads use signed URLs that expire after five minutes.</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="about-section" aria-labelledby="database-title">
          <h2 id="database-title">About the Database</h2>
          <p className="about-section-intro">PostgreSQL on Supabase</p>
          <div className="about-card about-security">
            <ShieldCheck size={22} aria-hidden="true" />
            <h3>Security and privacy</h3>
            <ul>
              <li>Row Level Security is enabled on every table below. Browser requests go through the API, with zero direct database access.</li>
              <li>PageChime’s username sign-in hashes passwords with PBKDF2-SHA256 at 600,000 iterations. Rate limits use HMAC-derived identifiers.</li>
              <li>Synced state is bounded to 3,000 items and 4 MiB per account. Optimistic revision sync detects edits made on another device.</li>
              <li>PageChime collects zero analytics.</li>
            </ul>
          </div>
          <div className="db-table-wrap" role="region" aria-label="Database tables" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Table</th><th scope="col">What it stores</th></tr></thead>
              <tbody>
                {tables.map(([table, purpose]) => (
                  <tr key={table}><th scope="row"><code>{table}</code></th><td>{purpose}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      {themeOpen && <ThemePicker onClose={() => setThemeOpen(false)} />}
    </div>
  );
}
