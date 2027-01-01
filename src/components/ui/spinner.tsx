import { i18n } from '@/i18n'
import * as React from 'react'
import { LoaderCircle } from 'lucide-react'

import { cn } from '@/lib/cn'

function Spinner({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <LoaderCircle
      data-slot="spinner"
      role="status"
      aria-label={i18n._('Loading')}
      className={cn('animate-spin', className)}
      {...props}
    />
  )
}

export { Spinner }
