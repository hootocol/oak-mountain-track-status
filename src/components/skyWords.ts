/** The corner weather picture's words. */
export const SkyWords = {
  tap: (label: string, temperature: number) =>
    `${label ? `${label}, ` : ''}${temperature}°. Show the weather at the track`,
}
