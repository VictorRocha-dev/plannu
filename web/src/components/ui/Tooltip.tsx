'use client';

import { Portal } from '@ark-ui/react/portal';
import { Tooltip as ArkTooltip } from '@ark-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';

interface TooltipProps {
  content: ReactNode;
  /** A single focusable element (button, link) that accepts a ref. */
  children: ReactElement;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  disabled?: boolean;
}

/** Short hint on hover and focus, mainly for icon-only buttons. */
export function Tooltip({ content, children, placement = 'top', disabled }: TooltipProps) {
  if (disabled || !content) return children;
  return (
    <ArkTooltip.Root openDelay={250} closeDelay={50} positioning={{ placement, gutter: 6 }} lazyMount unmountOnExit>
      <ArkTooltip.Trigger asChild>{children}</ArkTooltip.Trigger>
      <Portal>
        <ArkTooltip.Positioner>
          <ArkTooltip.Content className="max-w-[min(22rem,calc(100vw-2rem))] rounded-lg bg-tooltip px-2.5 py-1.5 text-xs leading-relaxed font-medium text-tooltip-text shadow-lg data-[state=open]:animate-[yv-fade_.12s_ease]">
            {content}
          </ArkTooltip.Content>
        </ArkTooltip.Positioner>
      </Portal>
    </ArkTooltip.Root>
  );
}
