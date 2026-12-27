export const startWords = {
  road: 'The renderer could not prepare the road. Reload to try again.',
  graphics:
    'The road needs WebGL to render. Enable hardware acceleration in your browser, then reload to try again.',
  old: 'This browser is too old for the game. Update it and come back.',
}

export const avifPixel =
  'data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAB4AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAmbWRhdBIACgc4AAaQENBpMhEf8mKE7///8WfgAJA1jjx+3A=='

export const avifPatience = 1000

export async function readsAvif(
  picture: Pick<HTMLImageElement, 'src' | 'decode'> = new Image(),
  patience = avifPatience,
) {
  picture.src = avifPixel
  const late = new Promise<boolean>((resolve) => setTimeout(resolve, patience, true))
  try {
    return await Promise.race([picture.decode().then(() => true), late])
  } catch {
    return false
  }
}

export async function explainFailure(
  usual: string,
  drawsWebGl2 = typeof WebGL2RenderingContext !== 'undefined',
  reads: () => Promise<boolean> = readsAvif,
) {
  return drawsWebGl2 && (await reads()) ? usual : startWords.old
}
