import { BriefingCard } from './BriefingCard';
import { XrayCard } from './XrayCard';
import { TaxCard } from './TaxCard';
import { GoalTracker } from './GoalTracker';
import { CasImport } from './CasImport';
import { useState } from 'react';

/**
 * Portfolio intelligence on the Overview page: daily briefing, X-ray, tax view, goal tracker and CAS import.
 * Each card reads one /v1/insights endpoint (the same data the agent's tools use). Education only, never advice.
 */
export function Insights() {
  const [version, setVersion] = useState(0); // bumps after a CAS import so every card reloads
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3 stagger">
        <BriefingCard key={`b${version}`} />
        <XrayCard key={`x${version}`} />
        <TaxCard key={`t${version}`} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1.6fr_1fr] stagger">
        <GoalTracker key={`g${version}`} />
        <CasImport onImported={() => setVersion((v) => v + 1)} />
      </div>
      <p className="text-xs text-ink-3">Educational estimates, not investment, tax or legal advice. Banana never tells you to buy, sell or switch.</p>
    </div>
  );
}
