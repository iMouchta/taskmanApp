/**
 * Los atajos del manifest llegan como `?x=1`, y el router parsea ese valor como
 * número, no como cadena (D-052). Se aceptan las tres formas.
 */
export function isFlagOn(value: unknown): boolean {
  return value === 1 || value === "1" || value === true || value === "true";
}
