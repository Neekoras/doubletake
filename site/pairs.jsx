import { lazy, memo, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

const pairs = ['YES/NO', 'SUN/MOON', 'LOVE/HATE', 'H/W', 'IN/OUT'];
const underline = <i aria-hidden="true" />;
const AnimatedBackground = lazy(() => import('./animated-background.jsx')
  .catch(() => ({ default: () => underline })));

const PairPicker = memo(function PairPicker({ selected, choose, reduced }) {
  const controls = pairs.map(pair => (
    <button key={pair} type="button" data-pair={pair} aria-pressed={selected === pair}
      onClick={() => choose(pair)}>
      {pair.replace('/', ' / ')}
      {selected === pair && (reduced ? underline : (
        <Suspense fallback={underline}><AnimatedBackground /></Suspense>
      ))}
    </button>
  ));
  return <>
    <span>Try a pair</span>
    {controls}
  </>;
});

const root = createRoot(document.querySelector('.pairs'));
export function showPairs(pair, choose, reduced) {
  root.render(<PairPicker selected={pairs.includes(pair) ? pair : null} choose={choose} reduced={reduced} />);
}
