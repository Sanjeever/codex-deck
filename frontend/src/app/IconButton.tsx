import { Button } from '../components/ui/button';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '../components/ui/tooltip';
import type { ComponentProps } from 'react';

type Props = ComponentProps<typeof Button> & {
  label: string;
  tooltip?: string;
};

export function IconButton({ label, tooltip, ...props }: Props) {
  return (
    <TooltipProvider delayDuration={400}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={label} {...props} />
        </TooltipTrigger>
        <TooltipContent sideOffset={5}>{tooltip ?? label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
