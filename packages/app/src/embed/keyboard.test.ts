import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepTypingInside } from './keyboard'

const onPageKey = vi.fn()

afterEach(() => {
  document.removeEventListener('keydown', onPageKey)
  onPageKey.mockReset()
  document.body.innerHTML = ''
})

function mountRoot(html: string) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = html
  keepTypingInside(root)
  document.addEventListener('keydown', onPageKey)
  return root
}

function press(target: Element, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }))
}

describe('keepTypingInside', () => {
  it('hides keys typed in a text field from the page, but not from the field\'s own ancestors', () => {
    const root = mountRoot('<div><textarea></textarea></div>')
    const onOwnKey = vi.fn()
    root.querySelector('div')!.addEventListener('keydown', onOwnKey)

    press(root.querySelector('textarea')!, 't')

    expect(onOwnKey).toHaveBeenCalledOnce()
    expect(onPageKey).not.toHaveBeenCalled()
  })

  it('covers fields in a nested shadow root', () => {
    const root = mountRoot('<div></div>')
    const nested = root.querySelector('div')!.attachShadow({ mode: 'open' })
    nested.innerHTML = '<textarea></textarea>'

    press(nested.querySelector('textarea')!, 't')

    expect(onPageKey).not.toHaveBeenCalled()
  })

  it('lets Escape and keys pressed outside a text field through', () => {
    const root = mountRoot('<textarea></textarea><button></button>')

    press(root.querySelector('textarea')!, 'Escape')
    press(root.querySelector('button')!, 't')

    expect(onPageKey).toHaveBeenCalledTimes(2)
  })
})
