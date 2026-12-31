/** A race lead's page (PLAN item 19). */
export const LeadWords = {
  welcome: (name: string | null) =>
    name ? `Signed in as ${name}, race lead` : 'Signed in as a race lead',
  SOON: 'Your crews, and the race leads for every race, show here soon.',
} as const
