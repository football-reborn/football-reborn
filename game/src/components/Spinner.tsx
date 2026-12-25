// Spinner: a slanted sodium bar turning in hard steps; still under reduced motion. It names what it waits for to screen readers.
export function Spinner({ label }: { label: string }) {
  return <span className="spinner" role="img" aria-label={label} />
}
