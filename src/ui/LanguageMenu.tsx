import { useRef, useState, type KeyboardEvent } from 'react'
import { useLingui } from '@lingui/react'
import { ArrowUpRight, Check, ChevronDown, Globe, Info, Search, UsersRound, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupInput } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { activateLanguage } from '@/i18n'
import { contributors } from '@/i18n/contributors'
import { preferredLanguages, supported, type Language } from '@/i18n/languages'
import languages from '@/i18n/languages.json'
import { languageOrder } from '@/i18n/order'
import { cn } from '@/lib/cn'
import { BOX } from './Field'
import { toastProblem } from './Toast'
import { ToolButton } from './ToolButton'

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('_', '-')
    .trim()
const english = new Intl.DisplayNames('en', { type: 'language' })
const scripts: Partial<Record<Language, string>> = { 'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant' }

/** Search by language code, native name, English name or the name in the current language. */
export function LanguageMenu() {
  const { i18n } = useLingui()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const active = i18n.locale as Language
  const names = contributors[active] ?? []
  const display = new Intl.DisplayNames(active, { type: 'language' })
  const order = [...new Set([...preferredLanguages(), ...languageOrder[active]!.filter(supported)])]
  const search = i18n._('Search languages')
  const heading = i18n._('Select language')
  const q = normalize(query)
  const visible = order
    .map((code) => {
      const tag = scripts[code] ?? code
      const name = display.of(tag)!
      const label = languages[code]
      const keywords = [code, tag, label, name, english.of(tag)!]
      return { code, name, label, terms: normalize(keywords.join(' ')) }
    })
    .filter((entry) => (supported(q) ? entry.code === q : entry.terms.includes(q)))

  function select(code: Language) {
    setOpen(false)
    void activateLanguage(code, true).catch(() =>
      toastProblem(i18n._('Could not load this language')),
    )
  }

  function filter(next: string) {
    setQuery(next)
    if (list.current) list.current.scrollTop = 0
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
    const { key, target } = event
    const grid = list.current!
    const buttons = Array.from(grid.querySelectorAll('button'))
    if (target === field.current) {
      if (key === 'Enter') buttons[0]?.click()
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault()
        buttons.at(key === 'ArrowDown' ? 0 : -1)?.focus()
      }
      return
    }
    if (target instanceof HTMLAnchorElement) return
    if (key.length === 1 && key !== ' ') {
      event.preventDefault()
      field.current?.focus()
      filter(key)
      return
    }
    const at = buttons.indexOf(target as HTMLButtonElement)
    if (at < 0) return
    const step = document.dir === 'rtl' ? -1 : 1
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const next: Record<string, number> = {
      ArrowRight: at + step,
      ArrowLeft: at - step,
      ArrowDown: at + cols,
      ArrowUp: at - cols,
      Home: 0,
      End: buttons.length - 1,
    }
    const index = next[key]
    if (index === undefined) return
    event.preventDefault()
    const focus = index < 0 ? field.current : buttons[Math.min(index, buttons.length - 1)]
    focus?.focus()
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) filter('')
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild aria-controls="language-menu">
        <ToolButton
          icon={<Globe className="size-4" />}
          label={
            <span className="flex items-center gap-2 max-[50rem]:hidden">
              <bdi>{languages[active]}</bdi>
              <ChevronDown className={cn('size-[15px]', open && 'rotate-180')} />
            </span>
          }
          translate="no"
          aria-label={heading + ' · ' + languages[active]}
          data-language={active}
          className="data-open:border-primary/40 data-open:bg-primary-soft max-[50rem]:gap-0 max-[50rem]:px-1"
        />
      </PopoverTrigger>
      <PopoverContent
        id="language-menu"
        align="end"
        sideOffset={17}
        collisionPadding={{ left: 10, right: 10, bottom: 12 }}
        aria-labelledby="lang-title"
        aria-describedby={names.length ? 'translation-notice translation-credits' : 'translation-notice'}
        className={cn(
          'max-h-(--radix-popover-content-available-height) w-[min(37.5rem,100vw-1.25rem)] gap-0 overflow-hidden p-0',
          'min-[50rem]:mt-0.5 min-[38.75rem]:max-[50rem]:-me-3.5',
        )}
        onKeyDown={keyboard}
        onEscapeKeyDown={(e) => {
          if (query) {
            e.preventDefault()
            filter('')
            field.current?.focus()
          }
        }}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          if (matchMedia('(pointer: coarse)').matches)
            list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
          else field.current?.focus({ preventScroll: true })
        }}
      >
        <div
          className={cn(
            'flex shrink-0 items-center gap-3 border-b border-border py-4 ps-5.5 pe-4.5',
            'max-[38rem]:gap-2 max-[38rem]:py-[0.675rem] max-[38rem]:ps-4 max-[38rem]:pe-3',
          )}
        >
          <h2
            id="lang-title"
            className="me-auto text-[1.1rem] leading-[1.35] font-semibold tracking-[-0.012em] max-[38rem]:sr-only"
          >
            {heading}
          </h2>
          <InputGroup
            className={cn(
              BOX,
              'h-9 w-60 gap-[0.55rem] px-[0.67rem] py-0 max-[38rem]:h-10 max-[38rem]:flex-1',
            )}
          >
            <Search className="size-[17px] shrink-0 text-dim" />
            <InputGroupInput
              ref={field}
              type="search"
              spellCheck={false}
              autoComplete="off"
              placeholder={search}
              aria-label={search}
              value={query}
              onChange={(e) => filter(e.target.value)}
              className="text-sm leading-[1.4] max-[38rem]:text-base max-[38rem]:placeholder:text-[15px]"
            />
          </InputGroup>
          <Button
            type="button"
            size="icon"
            className="-me-1 size-8 max-[38rem]:size-10"
            variant="ghost"
            aria-label={i18n._('Close')}
            onClick={() => setOpen(false)}
          >
            <X className="size-[18px]" />
          </Button>
        </div>
        <div
          ref={list}
          className={cn(
            'lang-list grid min-h-0 auto-rows-max grid-cols-3 gap-x-1.5 gap-y-0.5 overflow-y-auto overscroll-contain scroll-py-3 p-3 [scrollbar-width:thin]',
            'max-[38rem]:grid-cols-2 max-[38rem]:gap-x-1 max-[38rem]:gap-y-px max-[38rem]:p-2',
            'max-[23.5rem]:gap-x-px max-[23.5rem]:p-1.5',
          )}
        >
          {visible.map(({ code, label, name }) => (
            <Button
              key={code}
              type="button"
              variant={code === active ? 'soft' : 'ghost'}
              className={cn(
                'lang-item min-h-[3.375rem] justify-between gap-1 rounded-lg border-0 py-2 ps-[0.6875rem] pe-2.5',
                'text-start text-[0.94rem] leading-[1.3] font-medium whitespace-normal [overflow-wrap:anywhere] focus-visible:ring-inset',
                'max-[38rem]:min-h-[3.13rem] max-[38rem]:px-2 max-[38rem]:py-[0.42rem] max-[38rem]:text-[0.89rem]',
                'max-[23.5rem]:relative max-[23.5rem]:px-1.5 max-[23.5rem]:py-2 max-[23.5rem]:text-[0.855rem]',
                code === active ? 'font-semibold' : 'text-foreground',
              )}
              data-value={code}
              onClick={() => select(code)}
              aria-current={code === active || undefined}
            >
              <span className="min-w-0">
                <bdi translate="no" lang={code}>
                  {label}
                </bdi>
                <small
                  className={cn(
                    'mt-0.5 block text-[0.78rem] font-normal max-[38rem]:text-xs max-[38rem]:leading-[1.3]',
                    code === active ? 'max-[23.5rem]:pe-5' : 'text-muted-foreground',
                  )}
                >
                  {code === active ? i18n._('Current language') : name}
                </small>
              </span>
              {code === active && (
                <Check className="size-[17px] max-[23.5rem]:absolute max-[23.5rem]:end-1.5 max-[23.5rem]:bottom-2 max-[23.5rem]:size-3.5" />
              )}
            </Button>
          ))}
        </div>
        {!visible.length && (
          <p className="px-3 py-6 text-center text-[13.5px] text-dim" role="status">
            {i18n._('No languages found')}
          </p>
        )}
        <TranslationNotice names={names} />
      </PopoverContent>
    </Popover>
  )
}

function TranslationNotice({ names }: { names: readonly string[] }) {
  const { i18n } = useLingui()
  return (
    <div
      className={cn(
        'grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-t border-border px-5.5 py-3.5 text-[13px] leading-5 text-muted-foreground',
        'max-[38rem]:gap-x-2 max-[38rem]:px-4 max-[38rem]:py-3 max-[38rem]:text-xs max-[38rem]:leading-5',
      )}
    >
      <p id="translation-notice" className="flex items-start gap-2 max-[38rem]:gap-1.5">
        <Info className="mt-[2.5px] size-[15px] shrink-0" aria-hidden="true" />
        <span>{i18n._('AI translations may contain errors.')}</span>
      </p>
      <a
        href="https://github.com/numen-network/wallet/issues/new"
        target="_blank"
        rel="noopener noreferrer"
        className="-my-1 inline-flex min-h-7 items-center gap-1 rounded-sm font-medium text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
      >
        {i18n._('Report an issue')}
        <ArrowUpRight aria-hidden="true" className="rtl:-scale-x-100" />
      </a>
      {names.length > 0 && (
        <div id="translation-credits" className="col-span-2 flex min-w-0 items-start gap-2 leading-6 max-[38rem]:gap-1.5">
          <span id="contributors-label" className="inline-flex shrink-0 items-center gap-2 max-[38rem]:gap-1.5">
            <UsersRound className="size-[15px] shrink-0" aria-hidden="true" />
            {i18n._('Contributors')}
          </span>
          <ul
            aria-labelledby="contributors-label"
            className={cn(
              '[--inset:6px] max-[38rem]:[--inset:5px] mt-(--inset) flex max-h-[calc(3lh-var(--inset))] min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-(--inset)',
              'snap-y snap-mandatory overflow-x-hidden overflow-y-auto overscroll-contain font-medium text-foreground [overflow-wrap:anywhere] [scrollbar-width:thin]',
            )}
          >
            {names.map((name) => (
              <li key={name} className="relative -mt-(--inset) max-w-full -scroll-mt-(--inset) snap-start">
                <span aria-hidden="true" className="absolute -start-4 top-0 w-4 text-center text-dim">·</span>
                <bdi translate="no">{name}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
