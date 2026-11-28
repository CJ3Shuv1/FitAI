"use client";

import { useSyncExternalStore } from "react";

// „Beträge verbergen“ gilt pro Gerät (z. B. wenn jemand mit aufs Handy schaut).
const KEY = "fitai-fin-hidden";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAmountsHidden(): [boolean, (hidden: boolean) => void] {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  const set = (value: boolean) => {
    try {
      localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // ohne Speicher gilt es nur bis zum Neuladen nicht — kein Drama
    }
    listeners.forEach((l) => l());
  };
  return [hidden, set];
}
