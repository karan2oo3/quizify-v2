export type PipState = 'empty' | 'done' | 'current' | 'right' | 'wrong';

/** The ten-pip strip: quiz progress while playing, right and wrong on results, score in history. */
export function Pips({ states, label }: { states: PipState[]; label: string }) {
  return (
    <div className="pips" role="img" aria-label={label}>
      {states.map((state, i) => (
        <span key={i} className={`pip ${state}`} />
      ))}
    </div>
  );
}
