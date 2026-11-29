import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from "react";

const FLIP_KEY_ATTRIBUTE = "data-flip-key";
const ANIMATION_OPTIONS: KeyframeAnimationOptions = {
  duration: 350,
  easing: "ease-in-out",
};

function measureChildren(container: HTMLElement): Map<string, number> {
  const containerTop = container.getBoundingClientRect().top;
  const offsets = new Map<string, number>();
  for (const element of Array.from(container.children)) {
    const key = element.getAttribute(FLIP_KEY_ATTRIBUTE);
    if (key !== null) {
      offsets.set(key, element.getBoundingClientRect().top - containerTop);
    }
  }
  return offsets;
}

function animateChild(
  element: Element,
  previousOffset: number | undefined,
  nextOffset: number,
) {
  if (previousOffset === undefined) {
    element.animate(
      [
        { opacity: 0, transform: "scaleY(0)" },
        { opacity: 1, transform: "scaleY(1)" },
      ],
      ANIMATION_OPTIONS,
    );
  } else if (previousOffset !== nextOffset) {
    element.animate(
      [
        { transform: `translateY(${previousOffset - nextOffset}px)` },
        { transform: "translateY(0)" },
      ],
      ANIMATION_OPTIONS,
    );
  }
}

/**
 * Animates keyed children to their new positions when their order changes
 * (FLIP technique), replacing react-flip-move which relies on findDOMNode.
 */
export function FlipList({
  children,
  disableAllAnimations = false,
}: {
  children: ReactNode;
  disableAllAnimations?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const offsetsRef = useRef<Map<string, number> | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const previousOffsets = offsetsRef.current;
    const nextOffsets = measureChildren(container);
    if (previousOffsets && !disableAllAnimations) {
      for (const element of Array.from(container.children)) {
        const key = element.getAttribute(FLIP_KEY_ATTRIBUTE);
        if (key !== null) {
          animateChild(
            element,
            previousOffsets.get(key),
            nextOffsets.get(key) ?? 0,
          );
        }
      }
    }
    offsetsRef.current = nextOffsets;
  });

  return (
    <div ref={containerRef}>
      {Children.map(children, (child) =>
        isValidElement(child) && child.key !== null
          ? cloneElement(child as ReactElement<Record<string, unknown>>, {
              [FLIP_KEY_ATTRIBUTE]: String(child.key),
            })
          : child,
      )}
    </div>
  );
}
