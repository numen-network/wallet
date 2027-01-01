import { i18n } from '@/i18n'
import type { ReactNode } from 'react'
import { BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { docUrl, type DocKey } from '@/lib/docs'
import { Tip } from './Tip'

interface DocLinkProps {
  to: DocKey
  label?: string
  icon?: ReactNode
  size?: 'xs' | 'default'
  tip?: string
  className?: string
}

export function DocLink({
  to,
  label = i18n._('Guide'),
  icon,
  size = 'xs',
  tip = i18n._('Open guide on docs.numen-network.org'),
  className,
}: DocLinkProps) {
  const compact = size === 'xs'
  const glyph = icon ?? <BookOpen className={compact ? 'size-3' : undefined} />

  return (
    <Tip text={tip}>
      <Button
        asChild
        variant="outline"
        size={size}
        className={cn(
          compact && 'gap-1 bg-muted font-semibold text-muted-foreground hover:text-foreground',
          className,
        )}
      >
        <a href={docUrl(to)} target="_blank" rel="noopener">
          {glyph}
          {label}
        </a>
      </Button>
    </Tip>
  )
}
