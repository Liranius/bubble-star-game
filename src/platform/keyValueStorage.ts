export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const getBrowserStorage = (): KeyValueStorage | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}
