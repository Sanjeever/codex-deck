import { Button, Tooltip } from '@heroui/react';
import type { ComponentProps } from 'react';

type Props = ComponentProps<typeof Button> & {
  label: string;
  tooltip?: string;
};

export function IconButton({ label, tooltip, ...props }: Props) {
  return (
    <Tooltip delay={400}>
      <Button isIconOnly variant="ghost" size="sm" aria-label={label} {...props} />
      <Tooltip.Content>{tooltip ?? label}</Tooltip.Content>
    </Tooltip>
  );
}
