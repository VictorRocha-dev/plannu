'use client';

import { ScrollArea as ArkScrollArea } from '@ark-ui/react/scroll-area';
import type { ReactNode } from 'react';

import { cx } from '../../lib/cx';

interface ScrollAreaProps {
  children: ReactNode;
  /** Maximum height, e.g. "18rem". Ignored with `fill`. */
  maxHeight?: string;
  /** Takes the remaining space of a flex column parent (drawer body, kanban column). */
  fill?: boolean;
  className?: string;
  viewportClassName?: string;
}

/** Scroll area with a thin themed scrollbar that shows on hover or while scrolling, only when there is overflow. */
export function ScrollArea({ children, maxHeight, fill = false, className, viewportClassName }: ScrollAreaProps) {
  return (
    <ArkScrollArea.Root className={cx('relative overflow-hidden', fill && 'flex min-h-0 flex-1 flex-col', className)}>
      <ArkScrollArea.Viewport
        className={cx('w-full overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', fill ? 'min-h-0 flex-1' : 'h-full', viewportClassName)}
        style={fill || !maxHeight ? undefined : { maxHeight }}
      >
        {/* Ark sets min-width: fit-content; reset it so long content wraps to the viewport width (vertical scroll only). */}
        <ArkScrollArea.Content style={{ minWidth: 0 }}>{children}</ArkScrollArea.Content>
      </ArkScrollArea.Viewport>
      <ArkScrollArea.Scrollbar
        orientation="vertical"
        className="absolute top-0 right-0 bottom-0 hidden w-2.5 touch-none p-0.5 opacity-0 transition-opacity select-none data-[hover]:opacity-100 data-[overflow-y]:flex data-[scrolling]:opacity-100"
      >
        <ArkScrollArea.Thumb className="flex-1 rounded-full bg-line-strong hover:bg-ink-subtle" />
      </ArkScrollArea.Scrollbar>
    </ArkScrollArea.Root>
  );
}
