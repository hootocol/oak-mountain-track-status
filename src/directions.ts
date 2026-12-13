import { TRACK_PLACE } from '../shared/place'

const PLACE = encodeURIComponent(TRACK_PLACE)

/** Google Maps directions to the BMX track, by name (D8). */
export const DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${PLACE}`
export const MAP = `https://maps.google.com/maps?q=${PLACE}&z=14&output=embed`
