"use client";

import Image from "next/image";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { DropletIcon, FlameIcon, WifiIcon, WifiOffIcon } from "../ui/Icons.tsx";
import { OfflineSync } from "./OfflineSync.tsx";

/**
 * Learner header.
 *
 * The same on every screen: the brand lockup on the left, greeting and date in
 * the middle, points, streak and connection on the right. Only the page body
 * changes between screens, which is what keeps the app feeling like one thing.
 *
 * There is no back control. The bottom bar always has Today, so a back button
 * was a second way to do the same job.
 */

interface AppHeaderProps {
  greeting?: string;
  name?: string;
  dateLabel?: string;
  streak?: number;
  points?: number;
}

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function connectionSnapshot() {
  return navigator.onLine;
}

function ConnectionStatus() {
  const online = useSyncExternalStore(
    subscribeToConnection,
    connectionSnapshot,
    () => true,
  );
  return (
    <span
      className={online ? "status-pill is-online" : "status-pill is-offline"}
      title={online ? "Connected" : "No connection"}
    >
      {online ? <WifiIcon size={14} /> : <WifiOffIcon size={14} />}
      <span className="status-text">{online ? "Online" : "Offline"}</span>
    </span>
  );
}

export function AppHeader({
  greeting,
  name,
  dateLabel,
  streak,
  points,
}: AppHeaderProps) {
  return (
    <header className="appbar">
      <OfflineSync />
      <div className="appbar3">
        <div className="appbar3-left">
          <Link href="/home" aria-label="LevelUp home" className="appbar-logo">
            <Image
              src="/brand/levelup-lockup@2x.png"
              alt="LevelUp by Gameplan"
              width={160}
              height={56}
              style={{ height: 34, width: "auto" }}
              priority
            />
          </Link>
        </div>

        <div className="appbar3-right">
          {typeof points === "number" ? (
            <span className="chip-points">
              <DropletIcon size={14} />
              <span className="chip-num">{points}</span>
              <span className="chip-unit">pts</span>
            </span>
          ) : null}
          {typeof streak === "number" ? (
            <span className="chip-streak">
              <FlameIcon size={14} />
              <span className="chip-num">{streak}</span>
              <span className="chip-unit">{streak === 1 ? "day" : "days"}</span>
            </span>
          ) : null}
          <ConnectionStatus />
        </div>
      </div>

      {greeting || dateLabel ? (
        <div className="appbar-hello-row">
          <span className="appbar-hello">
            {greeting}
            {name ? `, ${name}` : ""}
          </span>
          {dateLabel ? <span className="date-chip">{dateLabel}</span> : null}
        </div>
      ) : null}
    </header>
  );
}