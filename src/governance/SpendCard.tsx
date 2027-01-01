import { Trans } from '@lingui/react/macro'
import { i18n } from '@/i18n'
import { SPEND_LABELS, spendState, type Spend } from '@/chain/governance'
import { useSymbol } from '@/chain/queries'
import { formatAmount } from '@/lib/balance'
import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { CardMark } from '@/ui/CardMark'
import { Beneficiary } from './Beneficiary'

const TONE: Partial<Record<ReturnType<typeof spendState>, BadgeVariant>> = {
  ready: 'primary',
  expired: 'destructive',
}

interface CardProps {
  spend: Spend
  height: number
  /** Nothing here is worth offering when no account on this page can sign. */
  canSign: boolean
  onPayout: (spend: Spend) => void
}

/**
 * A passed referendum leaves the money in the treasury. Somebody has to claim
 * it, anybody may, and the window shuts whether or not they do.
 */
export function SpendCard({ spend, height, canSign, onPayout }: CardProps) {
  const symbol = useSymbol()
  const state = spendState(spend, height)

  return (
    <Card>
      <CardHeader>
        <CardMark>#{spend.index}</CardMark>
        <CardTitle>
          {formatAmount(spend.amount, { precision: 2 })} {symbol}
        </CardTitle>
        <Badge variant={TONE[state] ?? 'default'}>{SPEND_LABELS[state]}</Badge>
      </CardHeader>

      <CardContent dir="auto" className="rtl:text-right">
        <Trans>To <Beneficiary address={spend.beneficiary} /></Trans>
      </CardContent>

      <CardDescription>
        {state === 'waiting'
          ? i18n._('Claimable from block {value}', { value: spend.validFrom.toLocaleString('en-US') })
          : state === 'ready'
            ? i18n._('Claimable until block {value}, after which the treasury keeps it', { value: spend.expireAt.toLocaleString('en-US') })
            : state === 'expired'
              ? i18n._('Nobody claimed it in time, so the treasury kept it')
              : i18n._('The money has moved, and the record clears itself')}
      </CardDescription>

      {canSign && state === 'ready' && (
        <CardFooter>
          <Button type="button" onClick={() => onPayout(spend)}>
            {i18n._('Pay out')}
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
