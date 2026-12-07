import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import UploadDropzone from '@/features/statements/components/UploadDropzone.vue'

const pdf = new File(['%PDF-'], 'december.pdf', { type: 'application/pdf' })

function choose(wrapper: ReturnType<typeof mount>, files: File[]) {
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: files, configurable: true })
  return input.trigger('change')
}

describe('UploadDropzone', () => {
  it('says what it takes', () => {
    const wrapper = mount(UploadDropzone)
    expect(wrapper.text()).toContain('PDF only, up to 10 MB and 30 pages')
    expect(wrapper.get('[data-state-text]').text()).toContain('choose a file')
    expect(wrapper.get('input').attributes('accept')).toContain('pdf')
  })

  it('emits the file that was chosen', async () => {
    const wrapper = mount(UploadDropzone)
    await choose(wrapper, [pdf])
    expect(wrapper.emitted('select')).toEqual([[pdf]])
  })

  it('emits nothing when the picker is cancelled', async () => {
    const wrapper = mount(UploadDropzone)
    await choose(wrapper, [])
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('emits a dropped file and highlights while one is dragged over', async () => {
    const wrapper = mount(UploadDropzone)
    const zone = wrapper.get('[data-testid="dropzone"]')
    await zone.trigger('dragover')
    expect(zone.classes()).toContain('bg-accent')
    expect(wrapper.get('[data-state-text]').text()).toBe('Release to attach it')
    await zone.trigger('drop', { dataTransfer: { files: [pdf] } })
    expect(wrapper.emitted('select')).toEqual([[pdf]])
    expect(zone.classes()).not.toContain('bg-accent')
  })

  it('does not decide by the file name: the backend checks the content', async () => {
    const wrapper = mount(UploadDropzone)
    const odd = new File(['x'], 'notes.txt')
    await choose(wrapper, [odd])
    expect(wrapper.emitted('select')).toEqual([[odd]])
  })

  it('shows why a file was refused, as an alert', () => {
    const wrapper = mount(UploadDropzone, { props: { error: 'This PDF is password protected.' } })
    expect(wrapper.get('[role="alert"]').text()).toBe('This PDF is password protected.')
  })

  it('is disabled while a file is being read', () => {
    const wrapper = mount(UploadDropzone, { props: { busy: true } })
    expect(wrapper.get('[data-state-text]').text()).toBe('Reading…')
    expect(wrapper.get('input').attributes('disabled')).toBeDefined()
  })
})
