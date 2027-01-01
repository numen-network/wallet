import { i18n } from '@/i18n'

/** Roughly how long a block count is, since a block count means nothing to read. */
export function waitFor(blocks: number, blockSeconds: number): string {
  if (blocks <= 0) return i18n._('a moment')
  const hours = Math.ceil((blocks * blockSeconds) / 3600)
  if (hours < 24) return i18n._('about {hours, plural, =1 {1 hour} other {{hours} hours}}', { hours })
  const days = Math.ceil(hours / 24)
  return i18n._('about {days, plural, =1 {1 day} other {{days} days}}', { days })
}

/** The same, down to the minute under an hour, for waits a session or two long. */
export function waitToTheMinute(blocks: number, blockSeconds: number): string {
  const minutes = Math.ceil((blocks * blockSeconds) / 60)
  if (blocks <= 0 || minutes >= 60) return waitFor(blocks, blockSeconds)
  return i18n._('about {minutes, plural, =1 {1 minute} other {{minutes} minutes}}', { minutes })
}

const MONTH_DAYS = 30
const YEAR_DAYS = 365

/**
 * A wait in calendar units, since a payout months away reads as nothing in days.
 * A month is 30 days and a year 365, which is what anybody reading a schedule
 * takes them for.
 */
export function daySpan(blocks: number, blockSeconds: number): string {
  const days = Math.max(1, Math.ceil((blocks * blockSeconds) / 86400))
  if (days >= YEAR_DAYS) {
    const years = Math.floor(days / YEAR_DAYS)
    const months = Math.floor((days % YEAR_DAYS) / MONTH_DAYS)
    return months > 0 ? i18n._('{years}y {months}mo', { years, months }) : i18n._('{years}y', { years })
  }
  if (days >= MONTH_DAYS) {
    const months = Math.floor(days / MONTH_DAYS)
    const rest = days % MONTH_DAYS
    return rest > 0 ? i18n._('{months}mo {rest}d', { months, rest }) : i18n._('{months}mo', { months })
  }
  return i18n._('{days}d', { days })
}
