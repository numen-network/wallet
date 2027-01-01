import { i18n } from '@/i18n'
import { toast, toastProblem } from './Toast'

/**
 * Every copy in the wallet goes through here, so the feedback is always the
 * same. The clipboard API only exists on a secure page, and a page served over
 * plain http has to say so rather than throw.
 */
export function copyText(text: string): void {
  if (!navigator.clipboard) {
    toastProblem(i18n._('Copying needs a page served over https'))
    return
  }

  navigator.clipboard.writeText(text).then(
    () => toast(i18n._('Copied')),
    () => toastProblem(i18n._('Could not reach the clipboard')),
  )
}
