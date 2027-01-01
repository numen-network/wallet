import { StrictMode } from 'react'
import { Direction } from 'radix-ui'
import { direction } from '@/i18n/languages'
import { I18nProvider, useLingui } from '@lingui/react'
import { activateLanguage, i18n, initialLanguage } from '@/i18n'
import { LucideProvider } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cryptoWaitReady } from '@polkadot/util-crypto'
import { ChainProvider } from '@/chain/provider'
import { toastProblem } from '@/ui/Toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { App } from './App'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

function LocalizedApp() {
  const { i18n } = useLingui()
  return (
    <Direction.Provider dir={direction(i18n.locale)}>
      <App />
    </Direction.Provider>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

// sr25519 comes from wasm. Waiting once here keeps every key path synchronous
await Promise.all([
  cryptoWaitReady(),
  activateLanguage(initialLanguage()).catch(() => {
    toastProblem(i18n._('Could not load this language'))
  }),
])

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ChainProvider>
        <LucideProvider size={14}>
          <TooltipProvider>
            <I18nProvider i18n={i18n}>
              <LocalizedApp />
            </I18nProvider>
          </TooltipProvider>
        </LucideProvider>
      </ChainProvider>
    </QueryClientProvider>
  </StrictMode>,
)
