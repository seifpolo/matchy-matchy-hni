import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { LeaderEntry, PublicSession } from '../lib/types';
import { Banner, BrandCircles, HniLogo, LeaderList, Logo, Spinner } from '../components/ui';
import { loadPlayer } from '../lib/storage';
import { Podium, TieBreakNote } from './admin/Podium';

export default function Results() {
  const { code = '' } = useParams();
  const [data, setData] = useState<{ session: PublicSession; leaderboard: LeaderEntry[] } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api(`/sessions/${encodeURIComponent(code)}/results`).then(setData).catch((e) => setErr(e.message)); }, [code]);
  const me = loadPlayer(code);
  return (
    <main className="relative min-h-dvh overflow-hidden bg-magenta px-5 pb-10 pt-8 text-white">
      <BrandCircles />
      <div className="relative mx-auto max-w-2xl space-y-6">
        <HniLogo light height={30} />
        <Logo size="md" light />
        {err && <Banner tone="error">{err}</Banner>}
        {!data && !err && <Spinner label="Loading results" />}
        {data && (
          <>
            <div>
              <h1 className="text-4xl">{data.session.eventName}</h1>
              <p className="text-white/90">{data.session.status === 'finished' ? `Final results · ${data.session.totalMatches} matches made` : 'The game is still going — these are live standings.'}</p>
            </div>
            {data.leaderboard.length >= 1 && <Podium entries={data.leaderboard} />}
            <div className="rounded-[24px] bg-paper p-4 text-ink shadow-lift">
              <LeaderList entries={data.leaderboard} highlight={me?.participantId} />
            </div>
            <TieBreakNote light />
          </>
        )}
      </div>
    </main>
  );
}
