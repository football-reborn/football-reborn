// The only module that calls the transcendental Math functions and `**`. ECMAScript leaves them
// implementation-approximated, so a port to another JS engine replaces this file (DEC-11).

export const PI = Math.PI
export const ln = (x: number): number => Math.log(x)
export const exp = (x: number): number => Math.exp(x)
export const pow = (x: number, y: number): number => x ** y
export const sqrt = (x: number): number => Math.sqrt(x)
export const cos = (x: number): number => Math.cos(x)
/** x held between lo and hi. */
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
