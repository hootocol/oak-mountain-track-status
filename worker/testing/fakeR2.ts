/** What the fake keeps of each file. */
export interface StoredFile {
  bytes: Uint8Array
  contentType: string | undefined
}

/**
 * Just enough of an R2 bucket for the Worker's tests: put, get (with a
 * Range header, as R2 reads one) and delete, kept in memory.
 */
export function fakeR2(): R2Bucket & { files: Map<string, StoredFile> } {
  const files = new Map<string, StoredFile>()
  const fake = {
    files,
    async put(
      key: string,
      value: BodyInit,
      options?: { httpMetadata?: { contentType?: string } },
    ) {
      const bytes = new Uint8Array(await new Response(value).arrayBuffer())
      files.set(key, { bytes, contentType: options?.httpMetadata?.contentType })
      return { key, size: bytes.length }
    },
    async get(key: string, options?: { range?: Headers }) {
      const file = files.get(key)
      if (!file) return null
      const size = file.bytes.length
      const asked = /^bytes=(\d*)-(\d*)$/.exec(
        options?.range?.get('Range') ?? '',
      )
      let range: { offset: number; length?: number } | { suffix: number }
      let start = 0
      let end = size
      if (asked && asked[1] === '') {
        range = { suffix: Number(asked[2]) }
        start = size - Number(asked[2])
      } else if (asked) {
        start = Number(asked[1])
        // Like R2, which refuses a range that starts past the end.
        if (start >= size)
          throw new Error('get: The requested range is not satisfiable')
        end = asked[2] === '' ? size : Number(asked[2]) + 1
        range =
          asked[2] === ''
            ? { offset: start }
            : { offset: start, length: end - start }
      }
      return {
        key,
        size,
        range: asked ? range! : undefined,
        body: new Response(file.bytes.slice(start, end)).body,
      }
    },
    async delete(key: string) {
      files.delete(key)
    },
  }
  return fake as unknown as R2Bucket & { files: Map<string, StoredFile> }
}
