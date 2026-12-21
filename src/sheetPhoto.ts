/**
 * A photo of a moto sheet, made small enough to send (user, 2026-12-16): its
 * long edge at most 2000 pixels, as the photos Moto was tested on, which it
 * read in full; a phone's own photo is four times the pixels.
 */
export const PHOTO_EDGE = 2000
const QUALITY = 0.85

/**
 * The photo as a JPEG, in base64, upright as it was taken, or turned
 * clockwise by `turn` degrees when the sheet on it was read sideways or
 * upside down (user, 2026-12-20).
 */
export async function shrinkPhoto(file: Blob, turn = 0): Promise<string> {
  return jpegOf(file, PHOTO_EDGE, QUALITY, turn)
}

/**
 * A small copy of the sheet's photo, shown in the conversation like a photo
 * in a text (user, 2026-12-17), and kept with it for the visit.
 */
export const THUMB_EDGE = 360
const THUMB_QUALITY = 0.7

/** The small copy, ready to show as an image's address, turned as the photo was. */
export async function thumbnailOf(file: Blob, turn = 0): Promise<string> {
  return `data:image/jpeg;base64,${await jpegOf(file, THUMB_EDGE, THUMB_QUALITY, turn)}`
}

/** The photo as a JPEG, its long edge at most `edge`, turned `turn` degrees clockwise, in base64. */
async function jpegOf(file: Blob, edge: number, quality: number, turn: number) {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  })
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const sideways = turn % 180 !== 0
  const canvas = document.createElement('canvas')
  canvas.width = sideways ? height : width
  canvas.height = sideways ? width : height
  const drawing = canvas.getContext('2d')
  if (!drawing) throw new Error('No canvas.')
  // Turned about the middle: a canvas turns clockwise for a positive angle.
  drawing.translate(canvas.width / 2, canvas.height / 2)
  drawing.rotate((turn * Math.PI) / 180)
  drawing.drawImage(bitmap, -width / 2, -height / 2, width, height)
  bitmap.close()
  const jpeg = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/jpeg', quality),
  )
  if (!jpeg) throw new Error('No JPEG.')
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(jpeg)
  })
  return url.slice(url.indexOf(',') + 1)
}
