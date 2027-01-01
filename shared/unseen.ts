/**
 * A line break, a control character, one that shows nothing, or half of an
 * emoji on its own, which can't go in a link. Names and emails people type
 * are turned away when they hold one.
 */
export const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u
