"use client";

import { useSyncExternalStore } from "react";

import { ArrowInlineIcon } from "../ui/Icons.tsx";

/**
 * Add to home screen.
 *
 * A browser tab cannot hide its own address bar, so full screen only happens once
 * the app is installed. That makes installing part of the feature rather than a
 * footnote.
 *
 * Android and Chrome fire `beforeinstallprompt`, which is a real install button.
 * iOS Safari does not, so there the hint describes the Share menu instead.
 *
 * The install state is browser-only, so it is read through useSyncExternalStore
 * rather than an effect that sets state on mount. That is the pattern already used
 * for the connection pill, and it keeps the server render and the first client
 * render identical.
 */

const DISMISS_KEY = "levelup.install.dismissed";
const CHANGE_EVENT = "levelup:installchange";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Captured outside React, because a native event is not render state. */
let captured: InstallEvent | null = null;

type Mode = "hidden" | "android" | "ios";

function isIosSafari(): boolean {
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  // Chrome, Firefox and Edge on iOS cannot add to the home screen.
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function readMode(): Mode {
  if (isStandalone()) return "hidden";
  if (window.localStorage.getItem(DISMISS_KEY) === "1") return "hidden";
  if (captured) return "android";
  if (isIosSafari()) return "ios";
  return "hidden";
}

/** A primitive snapshot, so React can compare renders cheaply. */
function getSnapshot(): Mode {
  return readMode();
}

/** The server cannot know any of this, so it renders nothing. */
function getServerSnapshot(): Mode {
  return "hidden";
}

function subscribe(onChange: () => void): () => void {
  const onBeforeInstall = (event: Event) => {
    event.preventDefault();
    captured = event as InstallEvent;
    onChange();
  };

  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener(CHANGE_EVENT, onChange);

  return () => {
    window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function announce(): void {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function InstallPrompt() {
  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (mode === "hidden") return null;

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "1");
    announce();
  }

  async function install() {
    if (!captured) return;
    await captured.prompt();
    const choice = await captured.userChoice;
    if (choice.outcome === "accepted") {
      captured = null;
      announce();
    }
  }

  return (
    <section
      className="install-card"
      role="region"
      aria-label="Add LevelUp to your home screen"
    >
      <div className="install-head">
        <strong>
          {mode === "android"
            ? "Add LevelUp to your home screen"
            : "Open LevelUp full screen"}
        </strong>
        <button
          type="button"
          className="install-dismiss"
          onClick={dismiss}
          aria-label="Dismiss"
        >
          ✕
        </button>
      </div>

      {mode === "android" ? (
        <>
          <p className="install-body">
            Installed, it opens full screen with no address bar, like any other app.
          </p>
          <button
            type="button"
            className="btn-gradient btn-gradient-sm"
            onClick={() => void install()}
          >
            Install <ArrowInlineIcon size={16} />
          </button>
        </>
      ) : (
        <p className="install-body" style={{ marginBottom: 0 }}>
          Tap the <strong>Share</strong> button in Safari, then{" "}
          <strong>Add to Home Screen</strong>. It then opens full screen, with no
          address bar.
        </p>
      )}
    </section>
  );
}