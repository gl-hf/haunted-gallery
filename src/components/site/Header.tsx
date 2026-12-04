'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { sound } from '@/sound';
import { ScenePicker } from '@/backdrop/ScenePicker';
import { GhostMark, SearchIcon } from './icons';
import { MuteToggle } from './MuteToggle';
import { ThemeToggle } from './ThemeToggle';
import { openSearch } from './searchStore';
import { useIsMac } from './useIsMac';
import s from './Header.module.css';

export const NAV_LINKS = [
  { href: '/', label: 'Index' },
  { href: '/gallery', label: 'Gallery' },
  { href: '/artists', label: 'Artists' },
  { href: '/info', label: 'Info' },
] as const;

/** Series and artwork pages belong to the Gallery section. */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/gallery') return pathname.startsWith('/gallery') || pathname.startsWith('/series/') || pathname.startsWith('/artwork/');
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Header() {
  const pathname = usePathname() ?? '/';
  const isMac = useIsMac();

  return (
    <header className={s.header} data-site-header>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className={s.left}>
        <Link
          href="/"
          className={s.logo}
          aria-label="Haunted Gallery, index"
          onMouseEnter={() => sound.play('logo')}
        >
          <GhostMark />
        </Link>
        <nav aria-label="Main">
          <ul className={s.nav}>
            {NAV_LINKS.map((l) => {
              const active = isNavActive(pathname, l.href);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className={s.navLink}
                    data-active={active || undefined}
                    aria-current={pathname === l.href ? 'page' : undefined}
                    onMouseEnter={() => sound.play('ui-short')}
                  >
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className={s.right}>
        <button
          type="button"
          className={s.search}
          aria-label="Search"
          aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
          data-testid="search-button"
          onMouseEnter={() => sound.play('ui-short')}
          onClick={() => {
            sound.play('click');
            openSearch();
          }}
        >
          <SearchIcon size={15} className={s.searchIcon} />
          <span className={s.searchLabel}>Search</span>
          <kbd className={s.kbd}>{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
        </button>
        <ScenePicker />
        <MuteToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}
