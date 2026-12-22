import { lazy, memo, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

const pairs = ['YES/NO', 'SUN/MOON', 'KEY/CITY', 'SAIL/LIGHT'];
const underline = <i aria-hidden="true" />;
const AnimatedBackground = lazy(() => import('./animated-background.jsx')
  .catch(() => ({ default: () => underline })));

const PairPicker = memo(function PairPicker({ selected, choose, reduced, restore, blocked }) {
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
    {!restore && <span>Try a pair</span>}
    {controls}
    {restore && <button className="return-work" onClick={restore}>Return to my work</button>}
    {blocked && <p role="alert" className="art-warning basis-full" ref={showError}>Couldn’t return yet. Try again in a moment.</p>}
  </>;
});

function showError(node) {
  node?.scrollIntoView({block:'nearest'});
}

const root = createRoot(document.querySelector('.pairs'));
export function showPairs(pair, choose, reduced, restore, blocked) {
  root.render(<PairPicker selected={pairs.includes(pair) ? pair : null} choose={choose} reduced={reduced} restore={restore} blocked={blocked} />);
}
