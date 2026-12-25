import { useCallback, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { SyncPlayLogo } from './Logo';

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Swipe-to-dismiss mobile navigation drawer implemented using a native modal <dialog>
 * with CSS scroll-snap stops, scroll-driven backdrop fade (with JS fallback),
 * and IntersectionObserver open/close state tracking.
 */
export function MobileNavDrawer({ open, onClose, children }: MobileNavDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const isClosingRef = useRef(false);
  const hasEnteredRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const finishClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (dialog?.open) {
      dialog.close();
    }
    isClosingRef.current = false;
    hasEnteredRef.current = false;
    onCloseRef.current();
  }, []);

  const requestSlideClose = useCallback(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !dialog.open || isClosingRef.current) return;
    isClosingRef.current = true;
    if (scroller) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
      // Safety fallback in case scroll events settle instantaneously or under reduced motion
      closeTimerRef.current = window.setTimeout(finishClose, 420);
    } else {
      finishClose();
    }
  }, [finishClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const supportsScrollTimeline =
      typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()');

    const handleScroll = () => {
      if (sheet.offsetWidth <= 0) return;
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
      dialog.style.setProperty('--drawer-backdrop', String(ratio));
    };

    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScroll, { passive: true });
    }

    const visibleThreshold = 1 / Math.max(1, window.innerWidth);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry || !dialog.open) return;

        // Track that the sheet actually entered the viewport before allowing ratio<threshold to close it;
        // otherwise the initial off-screen scroll-snap frame would immediately dismiss the drawer on open.
        if (entry.intersectionRatio >= visibleThreshold) {
          hasEnteredRef.current = true;
        } else if (hasEnteredRef.current || isClosingRef.current) {
          finishClose();
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] },
    );

    observer.observe(sheet);

    return () => {
      observer.disconnect();
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScroll);
      }
    };
  }, [finishClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !scroller) return;

    let cancelled = false;

    const openAnimated = async () => {
      if (dialog.open) return;
      isClosingRef.current = false;
      hasEnteredRef.current = false;
      dialog.showModal();

      const supportsInitialTarget =
        typeof CSS !== 'undefined' && CSS.supports('scroll-initial-target', 'nearest');

      if (!supportsInitialTarget) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' as ScrollBehavior });
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
      }

      if (!cancelled && dialog.open) {
        scroller.scrollTo({ left: 0, behavior: 'auto' });
      }
    };

    if (open) {
      void openAnimated();
    } else if (dialog.open) {
      requestSlideClose();
    }

    return () => {
      cancelled = true;
    };
  }, [open, requestSlideClose]);

  return (
    <dialog
      ref={dialogRef}
      id="mobile-nav-drawer"
      className="Drawer"
      aria-label="Navigation menu"
      onClick={(event) => {
        if (sheetRef.current && !sheetRef.current.contains(event.target as Node)) {
          requestSlideClose();
        }
      }}
      onCancel={(event) => {
        if (event.cancelable) {
          event.preventDefault();
          requestSlideClose();
        }
      }}
      onClose={() => {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        isClosingRef.current = false;
        hasEnteredRef.current = false;
        onCloseRef.current();
      }}
    >
      <div ref={scrollerRef} className="Drawer-scroller">
        <aside ref={sheetRef} className="Drawer-sheet">
          <div className="Drawer-header">
            <div className="brand" style={{ paddingInline: 0 }}>
              <div className="brand-mark">
                <SyncPlayLogo size={20} />
              </div>
              <div className="brand-text">
                <span className="brand-name">SyncPlay</span>
                <span className="brand-tagline">Two seats, one track</span>
              </div>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label="Close navigation menu"
              autoFocus
              onClick={requestSlideClose}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {children}
        </aside>
      </div>
    </dialog>
  );
}
