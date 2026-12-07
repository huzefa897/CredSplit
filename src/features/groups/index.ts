// The groups feature's public surface (see features/auth/index.ts).
export { useGroupsStore } from '@/features/groups/stores/groups'
export { groupService } from '@/features/groups/services/group.service'
export { default as GroupList } from '@/features/groups/components/GroupList.vue'
export type * from '@/features/groups/types/group'
