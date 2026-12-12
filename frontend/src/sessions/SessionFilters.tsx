import { useState } from 'react';
import { ChevronDown, SlidersHorizontal, Check } from 'lucide-react';
import {
  Command,
  CommandInput,
  CommandList,
  CommandItem,
  CommandEmpty,
} from '../components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Button } from '../components/ui/button';
import { t } from '../i18n';
import { projectLabel } from './SessionText';
import type { SessionBrowserController } from './useSessionBrowser';

export function SessionFilters({
  browser: b,
  safeText,
}: {
  browser: SessionBrowserController;
  safeText: (text: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const projects = b.list?.projects ?? [];
  const count = Number(!!b.date) + Number(!!b.model) + Number(b.agents !== 'main');
  return (
    <div className="session-filters">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="justify-between min-w-0 px-2"
            aria-label={t('sessions:byProject')}
          >
            <span className="truncate">
              {b.project ? safeText(projectLabel(b.project, projects)) : t('sessions:allProjects')}
            </span>
            <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="p-0" align="start">
          <Command label={t('sessions:byProject')}>
            <CommandInput placeholder={t('sessions:byProject')} />
            <CommandList>
              <CommandEmpty>{t('sessions:noResults')}</CommandEmpty>
              {['', ...projects].map((project, i) => {
                const label = project
                  ? safeText(projectLabel(project, projects))
                  : t('sessions:allProjects');
                return (
                  <CommandItem
                    key={project}
                    value={String(i)}
                    keywords={[label, safeText(project)]}
                    onSelect={() => {
                      b.setProject(project);
                      setOpen(false);
                    }}
                  >
                    <span className="truncate" title={safeText(project)}>
                      {label}
                    </span>
                    {b.project === project && <Check className="ml-auto" />}
                  </CommandItem>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant={count ? 'secondary' : 'ghost'}
            aria-label={t('sessions:filters')}
          >
            <SlidersHorizontal />
            {count || t('sessions:filters')}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="session-options" align="end">
          <label>
            {t('sessions:byDate')}
            <select value={b.date} onChange={(e) => b.setDate(e.target.value)}>
              <option value="">{t('sessions:allDates')}</option>
              {b.list?.dates.map((date) => (
                <option key={date}>{date}</option>
              ))}
            </select>
          </label>
          <label>
            {t('sessions:models')}
            <select
              value={b.model ? String(b.list?.models?.indexOf(b.model) ?? -1) : ''}
              onChange={(e) =>
                b.setModel(e.target.value === '' ? '' : b.list!.models![Number(e.target.value)])
              }
            >
              <option value="">{t('sessions:allModels')}</option>
              {b.list?.models?.map((m, i) => (
                <option value={i} key={m}>
                  {safeText(m)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('sessions:agents')}
            <select value={b.agents} onChange={(e) => b.setAgents(e.target.value)}>
              <option value="main">{t('sessions:main')}</option>
              <option value="sub">{t('sessions:sub')}</option>
              <option value="all">{t('sessions:includeAgents')}</option>
            </select>
          </label>
          <Button
            disabled={!count}
            variant="outline"
            size="sm"
            onClick={() => {
              b.setDate('');
              b.setModel('');
              b.setAgents('main');
            }}
          >
            {t('accounts:clearFilters')}
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
