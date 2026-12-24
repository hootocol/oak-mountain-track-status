// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { typesIn, zoomedIn } from './viewport'

describe('zoomedIn', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is true only past a hair over full size', () => {
    vi.stubGlobal('visualViewport', { scale: 1.01 })
    expect(zoomedIn()).toBe(false)
    vi.stubGlobal('visualViewport', { scale: 1.02 })
    expect(zoomedIn()).toBe(true)
    vi.stubGlobal('visualViewport', undefined)
    expect(zoomedIn()).toBe(false)
  })
})

describe('typesIn', () => {
  const made = (html: string) => {
    const box = document.createElement('div')
    box.innerHTML = html
    return box.firstElementChild
  }

  it('is true for the boxes that bring up a keyboard', () => {
    expect(typesIn(made('<input>'))).toBe(true)
    expect(typesIn(made('<input type="email">'))).toBe(true)
    expect(typesIn(made('<textarea></textarea>'))).toBe(true)
    expect(typesIn(made('<div contenteditable="true"></div>'))).toBe(true)
  })

  it('is false for buttons, ticks and the like, and for nothing', () => {
    expect(typesIn(made('<input type="checkbox">'))).toBe(false)
    expect(typesIn(made('<input type="submit">'))).toBe(false)
    expect(typesIn(made('<button></button>'))).toBe(false)
    expect(typesIn(null)).toBe(false)
  })
})
