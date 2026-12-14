import { getOrBuildInkKeyframes, warmInkKeyframes } from "@/lib/ink/marchingInk";

export type SiteThemeMode = "light" | "inverted";

type ThemeListener = (mode: SiteThemeMode) => void;

let currentMode: SiteThemeMode = "light";
const listeners = new Set<ThemeListener>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentMode);
  }
}

export const themeStore = {
  get: (): SiteThemeMode => currentMode,
  subscribe: (listener: ThemeListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  warmAt: (originX: number, originY: number): void => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    warmInkKeyframes(originX, originY, vw, vh);
  },
  toggleFromPoint: (originX: number, originY: number): void => {
    const next: SiteThemeMode = currentMode === "light" ? "inverted" : "light";
    const applyDom = () => {
      currentMode = next;
      if (typeof document !== "undefined") {
        document.documentElement.dataset.theme = next;
      }
      notifyListeners();
    };

    if (typeof document === "undefined" || typeof window === "undefined") {
      applyDom();
      return;
    }

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const startVT = (
      document as Document & {
        startViewTransition?: (cb: () => void) => {
          ready: Promise<void>;
          finished: Promise<void>;
        };
      }
    ).startViewTransition;

    if (prefersReduced || typeof startVT !== "function") {
      applyDom();
      return;
    }

    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const frames = getOrBuildInkKeyframes(
      originX,
      originY,
      vw,
      vh,
      next === "inverted"
    );

    document.documentElement.classList.add("ink-no-trans");
    const transition = startVT.call(document, applyDom);

    void transition.ready
      .then(() => {
        document.documentElement.classList.remove("ink-no-trans");
        document.documentElement.animate(frames, {
          duration: 950,
          easing: "linear",
          pseudoElement: "::view-transition-new(root)",
          fill: "forwards",
        });
      })
      .catch(() => {
        document.documentElement.classList.remove("ink-no-trans");
      });

    void transition.finished.finally(() => {
      document.documentElement.classList.remove("ink-no-trans");
    });
  },
};
