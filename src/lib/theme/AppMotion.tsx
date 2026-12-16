import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";

const MAIN_CANDIDATE_SELECTOR =
  'h1, h2, [data-slot="card"], .madarx-kpi-card, .classera-kpi-card, [role="tabpanel"][data-state="active"], form';
const DIALOG_CANDIDATE_SELECTOR = '[role="dialog"] > :not(button)';
const MUTATION_DEBOUNCE_MS = 120;

function hasRelevantMutation(mutations: MutationRecord[]): boolean {
  for (const mutation of mutations) {
    if (mutation.type === "attributes") {
      return true;
    }
    if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasAddedDialogNode(mutations: MutationRecord[]): boolean {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (el.matches('[role="dialog"]') || el.querySelector('[role="dialog"]')) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Shared progressive enhancement: content remains usable before GSAP loads. */
export function AppMotion() {
  const pathname = useLocation({ select: (location) => location.pathname });

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    void import("gsap").then(({ gsap }) => {
      if (disposed) return;
      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", (context) => {
        const seen = new WeakSet<Element>();
        let frame = 0;
        let debounceTimer: number | undefined;

        const getPrimaryRoot = () => document.querySelector("main") ?? document.body;

        context.add("reveal", () => {
          const root = getPrimaryRoot();
          const mainCandidates = root.querySelectorAll(MAIN_CANDIDATE_SELECTOR);
          const dialogCandidates = document.querySelectorAll(DIALOG_CANDIDATE_SELECTOR);
          const combined: Element[] = [
            ...Array.from(mainCandidates),
            ...Array.from(dialogCandidates),
          ];

          const fresh = combined.filter((element) => {
            if (seen.has(element) || element.closest('[data-motion="off"]')) return false;
            const rect = element.getBoundingClientRect();
            if (!rect.width || !rect.height) return false;
            seen.add(element);
            return rect.bottom > 0 && rect.top < window.innerHeight;
          });

          // Animate only outermost candidates, avoiding doubled nested movement.
          const targets = fresh
            .filter(
              (element) => !fresh.some((parent) => parent !== element && parent.contains(element)),
            )
            .slice(0, 16);

          if (targets.length) {
            gsap.fromTo(
              targets,
              { y: 10, opacity: 0.92 },
              {
                y: 0,
                opacity: 1,
                duration: 0.32,
                stagger: { each: 0.025, amount: 0.15 },
                ease: "power2.out",
                clearProps: "transform,opacity",
              },
            );
          }
        });

        const reveal = () => context.reveal();
        const scheduleFrame = () => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(reveal);
        };

        const scheduleDebounced = () => {
          if (debounceTimer !== undefined) {
            window.clearTimeout(debounceTimer);
          }
          debounceTimer = window.setTimeout(() => {
            debounceTimer = undefined;
            scheduleFrame();
          }, MUTATION_DEBOUNCE_MS);
        };

        // Run initial route reveal promptly on the next paint frame.
        scheduleFrame();

        // Scope subtree observation to <main> (fallback document.body) to avoid global DOM storms.
        const mainTarget = document.querySelector("main");
        const observerTarget = mainTarget ?? document.body;
        const mainObserver = new MutationObserver((mutations) => {
          if (hasRelevantMutation(mutations)) {
            scheduleDebounced();
          }
        });
        mainObserver.observe(observerTarget, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["data-state", "hidden"],
        });

        // Lightweight shallow body watcher ONLY for newly mounted portal dialogs when <main> is scoped.
        let dialogPortalObserver: MutationObserver | undefined;
        if (mainTarget && mainTarget !== document.body) {
          dialogPortalObserver = new MutationObserver((mutations) => {
            if (hasAddedDialogNode(mutations)) {
              scheduleDebounced();
            }
          });
          dialogPortalObserver.observe(document.body, {
            childList: true,
            subtree: false,
          });
        }

        return () => {
          mainObserver.disconnect();
          dialogPortalObserver?.disconnect();
          if (debounceTimer !== undefined) {
            window.clearTimeout(debounceTimer);
          }
          cancelAnimationFrame(frame);
        };
      });
      cleanup = () => media.revert();
    }).catch(() => {
      // Motion is optional; a failed chunk must never block a business screen.
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [pathname]);

  return null;
}