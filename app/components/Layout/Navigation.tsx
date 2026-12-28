'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CFB_CONFERENCE_METADATA, CFB_AVAILABLE_CONFERENCES } from '@/lib/cfb/constants';
import { getConferenceMetadata } from '@/lib/constants';
import { NFL_CONFERENCES, getTeamsInDivision, type NflDivisionId } from '@/lib/nfl/constants';
import { cn } from '@/lib/utils';
import TeamLogo from '@/app/components/Common/TeamLogo';
import { nflConfLogo, nflTeamLogo } from '@/app/nfl/utils';
import { useUIState } from '@/app/store/useUI';

interface NavLinkProps {
  href: string;
  className: string;
  children: React.ReactNode;
}

interface NavMenuProps {
  name: 'NFL' | 'CFB';
  isNonProd: boolean;
  isActive: boolean;
  className: string;
  children: React.ReactNode;
}

const NFL_DIVISION_NAMES = ['North', 'South', 'East', 'West'] as const;

const CFB_CONFERENCE_LOGOS: Record<string, string> = {
  sec: '/logos/conferences/sec.svg',
  acc: '/logos/conferences/acc.svg',
  b1g: '/logos/conferences/b1g.svg',
  big12: '/logos/conferences/b12.svg',
  pac: '/logos/conferences/pac.svg',
  aac: '/logos/conferences/aac.svg',
  mac: '/logos/conferences/mac.svg',
  cusa: '/logos/conferences/cusa.svg',
  mwc: '/logos/conferences/mwc.svg',
  sunbelt: '/logos/conferences/sbc.svg',
};

const useHoverable = () =>
  useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    () => false
  );

const NavLink = ({ href, className, children }: NavLinkProps) => {
  const isCurrent = usePathname() === href;

  return (
    <Link
      data-testid={`nav-link-${href}`}
      href={href}
      prefetch={false}
      className={cn(className, isCurrent && 'bg-base-200 text-primary dark:text-accent')}
    >
      {children}
    </Link>
  );
};

const NavMenu = ({ name, isNonProd, isActive, className, children }: NavMenuProps) => {
  const hoverable = useHoverable();
  const [closed, setClosed] = useState(false);
  const buttonRef = useRef<HTMLLabelElement>(null);

  const reopen = () => setClosed(false);

  const closeOnChoice = (e: React.MouseEvent<HTMLUListElement>) => {
    const link = (e.target as HTMLElement).closest('a');
    if (!link) return;
    link.blur();
    setClosed(true);
  };

  const closeOnEscape = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    buttonRef.current?.focus();
    setClosed(true);
  };

  const reopenOnKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    reopen();
  };

  return (
    <div
      className={cn(
        'dropdown dropdown-end max-sm:static',
        hoverable && 'dropdown-hover',
        closed && 'dropdown-close'
      )}
      onPointerEnter={reopen}
      onKeyDown={closeOnEscape}
    >
      <label
        ref={buttonRef}
        data-testid={`nav-${name}`}
        tabIndex={0}
        onFocus={reopen}
        onClick={reopen}
        onKeyDown={reopenOnKey}
        className={cn(
          'btn btn-ghost btn-sm font-semibold uppercase',
          isNonProd ? 'text-white hover:bg-white/20' : 'text-base-content',
          isActive && 'underline underline-offset-4'
        )}
      >
        {name}
      </label>
      <ul
        data-testid={`nav-menu-${name}`}
        onClick={closeOnChoice}
        className={cn(
          'dropdown-content menu z-[1] rounded-lg border-2 border-stroke bg-base-100 p-2 shadow-lg max-sm:right-4 max-sm:max-w-[calc(100vw-2rem)]',
          className
        )}
      >
        {children}
      </ul>
    </div>
  );
};

const NflDropdown = ({ isNonProd }: { isNonProd: boolean }) => {
  const pathname = usePathname();

  return (
    <NavMenu
      name="NFL"
      isNonProd={isNonProd}
      isActive={pathname.startsWith('/nfl')}
      className="w-80"
    >
      <li>
        <NavLink href="/nfl" className="flex items-center gap-2 font-semibold">
          <Image
            src="https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png"
            alt="NFL"
            width={20}
            height={20}
            className="h-5 w-5 object-contain"
            unoptimized
          />
          Full League
        </NavLink>
      </li>
      <div className="divider my-0" />
      <div className="grid grid-cols-2">
        {NFL_CONFERENCES.map((conf) => {
          const confPath = `/nfl/${conf.toLowerCase()}`;
          return (
            <div key={conf}>
              <li>
                <NavLink href={confPath} className="flex items-center gap-2 font-semibold">
                  <TeamLogo
                    src={nflConfLogo(conf)}
                    alt={conf}
                    width={20}
                    height={20}
                    className="h-5 w-5"
                    unoptimized
                  />
                  {conf}
                </NavLink>
              </li>
              <div className="divider my-0" />
              {NFL_DIVISION_NAMES.map((div, i) => {
                const divPath = `${confPath}/${div.toLowerCase()}`;
                const teams = getTeamsInDivision(`${conf} ${div}` as NflDivisionId);
                return (
                  <div key={div}>
                    {i > 0 && <div className="divider my-0" />}
                    <li>
                      <NavLink href={divPath} className="text-xs font-bold uppercase tracking-wide">
                        {div}
                      </NavLink>
                    </li>
                    {teams.map((t) => (
                      <li key={t.espnId}>
                        <NavLink
                          href={`${divPath}/${t.abbrev.toLowerCase()}`}
                          className="flex items-center gap-2 py-1 text-sm"
                        >
                          <TeamLogo
                            src={nflTeamLogo(t.abbrev)}
                            alt={t.abbrev}
                            width={16}
                            height={16}
                            className="h-4 w-4"
                            unoptimized
                          />
                          {t.abbrev}
                        </NavLink>
                      </li>
                    ))}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </NavMenu>
  );
};

const CfbDropdown = ({ isNonProd }: { isNonProd: boolean }) => {
  const pathname = usePathname();
  const currentConf = pathname.startsWith('/cfb/') ? pathname.split('/')[2] : undefined;
  const { setTheme } = useUIState();

  useEffect(() => {
    const metadata = currentConf && getConferenceMetadata(currentConf);
    if (metadata) setTheme(metadata.theme);
  }, [currentConf, setTheme]);

  return (
    <NavMenu name="CFB" isNonProd={isNonProd} isActive={!!currentConf} className="w-52">
      {CFB_AVAILABLE_CONFERENCES.map((key) => {
        const metadata = CFB_CONFERENCE_METADATA[key];
        const logo = CFB_CONFERENCE_LOGOS[key];
        return (
          <li key={key}>
            <NavLink href={`/cfb/${key}`} className="flex items-center gap-2 font-semibold">
              {logo && (
                <Image
                  src={logo}
                  alt={metadata.name}
                  width={20}
                  height={20}
                  className="conference-logo h-5 w-5 object-contain"
                  unoptimized
                />
              )}
              {metadata.name}
            </NavLink>
          </li>
        );
      })}
    </NavMenu>
  );
};

const Navigation = ({ isNonProd }: { isNonProd: boolean }) => (
  <div className="flex items-center gap-1">
    <NflDropdown isNonProd={isNonProd} />
    <CfbDropdown isNonProd={isNonProd} />
  </div>
);

export default Navigation;
