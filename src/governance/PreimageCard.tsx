import { i18n } from '@/i18n'
import type { NotedPreimage } from '@/chain/governance'
import { useSymbol } from '@/chain/queries'
import { shorten } from '@/lib/address'
import { formatAmount } from '@/lib/balance'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CardMark } from '@/ui/CardMark'
import { Beneficiary } from './Beneficiary'

/**
 * Bytes still on chain at somebody's expense. Opening a referendum puts its
 * title and description up as one of these, and ending the referendum drops
 * only the pointer, so the deposit outlives what it was for.
 */
export function PreimageCard({
  preimage,
  canSign,
  onClear,
}: {
  preimage: NotedPreimage
  canSign: boolean
  onClear: (preimage: NotedPreimage) => void
}) {
  const symbol = useSymbol()

  return (
    <Card>
      <CardHeader>
        <CardMark>{shorten(preimage.hash)}</CardMark>
        <CardTitle>{i18n._('{value} bytes', { value: preimage.len.toLocaleString('en-US') })}</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-muted-foreground">{i18n._('Preimage deposit')}</span>
        <span className="font-mono font-semibold">
          {formatAmount(preimage.amount, { precision: 2 })} {symbol}
        </span>
        <span className="text-muted-foreground">{i18n._('from')}</span>
        <Beneficiary address={preimage.who} />
        {canSign && (
          <Button type="button" variant="outline" onClick={() => onClear(preimage)}>
            {i18n._('Clear it')}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
