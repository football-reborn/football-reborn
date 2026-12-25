// a link that leaves the game, opened in a new tab so the game stays where it is: an accent key 44 px high.
export function OutLink({ href, id, children }: { href: string; id: string; children: string }) {
  return <a className="link-key" href={href} target="_blank" rel="noopener" data-testid={id}>{children}</a>
}
