import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import ArchiveConfirm from '@/components/groups/ArchiveConfirm.vue'

describe('ArchiveConfirm', () => {
  it('names the group and says it can be restored', () => {
    const confirm = mount(ArchiveConfirm, { props: { groupName: 'Flat 12' } })

    expect(confirm.text()).toContain('Flat 12')
    expect(confirm.text()).toContain('restore')
  })

  it('confirms or cancels', async () => {
    const confirm = mount(ArchiveConfirm, { props: { groupName: 'Flat 12' } })
    const [archive, cancel] = confirm.findAll('button')
    await archive!.trigger('click')
    await cancel!.trigger('click')

    expect(confirm.emitted('confirm')).toHaveLength(1)
    expect(confirm.emitted('cancel')).toHaveLength(1)
  })
})
