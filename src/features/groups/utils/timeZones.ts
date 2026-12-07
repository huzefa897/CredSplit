// The IANA time zones a group can use, with the current one first if the browser doesn't list it.
export function timeZoneOptions(current: string): string[] {
  // Not in every TypeScript lib yet; every current browser has it.
  const all = (
    Intl as unknown as { supportedValuesOf(key: 'timeZone'): string[] }
  ).supportedValuesOf('timeZone')
  return all.includes(current) ? all : [current, ...all]
}
