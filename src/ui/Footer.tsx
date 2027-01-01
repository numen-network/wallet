import { i18n } from '@/i18n'
import type { IconType } from '@icons-pack/react-simple-icons'
import { SiBitcoin, SiDiscord, SiGithub, SiTelegram, SiX, SiYoutube } from '@icons-pack/react-simple-icons'
import { BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { docUrl } from '@/lib/docs'
import { SHELL } from './shell'

const SOCIAL: [label: string, href: string, Mark: IconType][] = [
  ['GitHub', 'https://github.com/numen-network/wallet', SiGithub],
  ['Discord', 'https://discord.gg/ajPKdvrvJK', SiDiscord],
  ['X', 'https://x.com/NumenOnchain', SiX],
  ['Telegram', 'https://t.me/numen_network', SiTelegram],
  ['Bitcointalk', 'https://bitcointalk.org/index.php?action=profile;u=3763959', SiBitcoin],
  ['YouTube', 'https://www.youtube.com/@numen_network', SiYoutube],
]

export function Footer() {
  return (
    <footer className="border-t border-border bg-card">
      <div className={cn(SHELL, 'flex flex-wrap items-center gap-x-8 gap-y-3 py-4 text-xs text-muted-foreground')}>
        <span>{i18n._('© 2026 Numen Network')}</span>
        <span>{i18n._('Build ')}<bdi>{__COMMIT__.slice(0, 7)}</bdi></span>
        <a
          href={docUrl('home')}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground"
        >
          <BookOpen />
          {i18n._('Docs')}
        </a>
        <div className="ms-auto flex items-center">
          {SOCIAL.map(([label, href, Mark]) => (
            <Button key={label} asChild variant="ghost" size="icon">
              <a href={href} target="_blank" rel="noopener" aria-label={label}>
                <Mark size={16} title="" />
              </a>
            </Button>
          ))}
        </div>
      </div>
    </footer>
  )
}
