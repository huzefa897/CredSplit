import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import CsvUploadBox from '@/features/statements/components/CsvUploadBox.vue'

describe('CsvUploadBox', () => {
  it('says in words that CSV is coming soon and cannot be used', () => {
    const box = mount(CsvUploadBox)

    expect(box.text()).toContain('Statement CSV')
    expect(box.text()).toContain('Coming soon')
    expect(box.attributes('aria-disabled')).toBe('true')
    expect(box.find('input').exists()).toBe(false)
    expect(box.find('button').exists()).toBe(false)
  })
})
