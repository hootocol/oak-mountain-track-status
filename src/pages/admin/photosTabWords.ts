export const PhotosTabWords = {
  HEADING: 'Photos and videos',
  ABOUT:
    "Add photos and short clips of the track. Moto picks from them for the track's posts, and you approve every post before it goes up.",
  KIDS: "Only add photos of kids whose parents said it's OK.",
  ADD: 'Add photos and videos',
  ADDING: (n: number, of: number, name: string) =>
    `Adding ${n} of ${of}: ${name}…`,
  ADDED: (n: number) => `Added ${n} ${n === 1 ? 'file' : 'files'}.`,
  LOADING: 'Loading…',
  NONE: 'Nothing here yet. Add photos and clips from your phone with the button above.',
  WHATS_IN_IT: "What's in it?",
  WHATS_IN_IT_HINT: 'For example: the gate drop at Saturday’s race',
  SAVE: 'Save',
  SAVED: 'Saved.',
  DELETE: 'Delete',
  DELETE_FOR_GOOD: 'Delete for good',
  KEEP: 'Keep it',
} as const
