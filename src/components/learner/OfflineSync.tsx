"use client";

import { useEffect } from "react";

import { flushOfflineQueue } from "../../lib/offline/queue.ts";

/** Sends queued answers when the connection is back. Renders nothing. */
export function OfflineSync() {
  useEffect(() => {
    void flushOfflineQueue();
    const onOnline = () => void flushOfflineQueue();
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => void flushOfflineQueue(), 60000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
