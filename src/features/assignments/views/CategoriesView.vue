<script setup lang="ts">
import { PhArchive, PhArrowUUpLeft, PhPencilSimple, PhTrash } from '@phosphor-icons/vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import AppLayout from '@/shared/layouts/AppLayout.vue'
import BackBar from '@/shared/components/layout/BackBar.vue'
import LoadingRegion from '@/shared/components/common/LoadingRegion.vue'
import SkeletonRows from '@/shared/components/common/SkeletonRows.vue'
import { Button } from '@/shared/ui/button'
import { useAssignmentsStore } from '@/features/assignments/stores/assignments'

// Your categories: used on every group's statements, so they belong to your account. A category
// in use can be archived (hidden from pickers, kept on past transactions) but not deleted.
const router = useRouter()
const store = useAssignmentsStore()

const loading = ref(true)
const loadError = ref<string | null>(null)
const problem = ref<string | null>(null)
const newName = ref('')
const editing = ref<string | null>(null)
const editName = ref('')
const busy = ref(false)

async function load() {
  loading.value = true
  loadError.value = null
  try {
    await store.loadCategories()
  } catch {
    loadError.value = 'Your categories could not be loaded.'
  }
  loading.value = false
}
onMounted(load)

async function run(action: () => Promise<unknown>) {
  busy.value = true
  problem.value = null
  try {
    await action()
    return true
  } catch (err) {
    problem.value = err instanceof Error ? err.message : 'That could not be saved.'
    return false
  } finally {
    busy.value = false
  }
}

async function add() {
  if (await run(() => store.createCategory(newName.value))) newName.value = ''
}

function startEdit(id: string, name: string) {
  editing.value = id
  editName.value = name
}

async function saveEdit(id: string) {
  if (await run(() => store.updateCategory(id, { name: editName.value }))) editing.value = null
}
</script>

<template>
  <AppLayout>
    <template #bar><BackBar @back="router.back()" /></template>

    <h1 class="mb-1 text-2xl font-semibold tracking-tight">Categories</h1>
    <p class="mb-6 text-sm text-muted-foreground">
      Shared by all your groups. A category in use is archived, not deleted.
    </p>

    <LoadingRegion v-if="loading" label="Loading categories"
      ><SkeletonRows :rows="6"
    /></LoadingRegion>
    <div
      v-else-if="loadError"
      class="rounded-lg border border-destructive/30 bg-destructive/5 p-4"
      role="alert"
    >
      <p class="text-sm text-destructive">{{ loadError }}</p>
      <Button class="mt-3" variant="outline" size="sm" @click="load">Try again</Button>
    </div>

    <template v-else>
      <form class="mb-6 flex gap-2" @submit.prevent="add">
        <label class="sr-only" for="new-category">New category</label>
        <input
          id="new-category"
          v-model="newName"
          class="field min-w-0 flex-1"
          maxlength="40"
          placeholder="New category"
        />
        <Button type="submit" :disabled="busy || !newName.trim()">Add</Button>
      </form>

      <p v-if="problem" class="mb-4 text-sm text-destructive" role="alert">{{ problem }}</p>

      <ul class="divide-y rounded-lg border">
        <li v-for="c in store.categories" :key="c.id" class="flex items-center gap-2 p-2 pl-3">
          <form
            v-if="editing === c.id"
            class="flex min-w-0 flex-1 gap-2"
            @submit.prevent="saveEdit(c.id)"
          >
            <label class="sr-only" :for="`edit-${c.id}`">Rename {{ c.name }}</label>
            <input
              :id="`edit-${c.id}`"
              v-model="editName"
              class="field min-w-0 flex-1"
              maxlength="40"
            />
            <Button type="submit" size="sm" :disabled="busy">Save</Button>
            <Button type="button" size="sm" variant="ghost" @click="editing = null">Cancel</Button>
          </form>
          <template v-else>
            <span
              class="min-w-0 flex-1 truncate"
              :class="c.archived ? 'text-muted-foreground' : ''"
            >
              {{ c.name }}
              <span v-if="c.archived" class="text-xs">(archived)</span>
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              :aria-label="`Rename ${c.name}`"
              @click="startEdit(c.id, c.name)"
            >
              <PhPencilSimple aria-hidden="true" />
            </Button>
            <Button
              v-if="!c.archived"
              size="icon-sm"
              variant="ghost"
              :aria-label="`Archive ${c.name}`"
              :disabled="busy"
              @click="run(() => store.updateCategory(c.id, { archived: true }))"
            >
              <PhArchive aria-hidden="true" />
            </Button>
            <Button
              v-else
              size="icon-sm"
              variant="ghost"
              :aria-label="`Restore ${c.name}`"
              :disabled="busy"
              @click="run(() => store.updateCategory(c.id, { archived: false }))"
            >
              <PhArrowUUpLeft aria-hidden="true" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              class="text-destructive hover:text-destructive"
              :aria-label="`Delete ${c.name}`"
              :disabled="busy"
              @click="run(() => store.deleteCategory(c.id))"
            >
              <PhTrash aria-hidden="true" />
            </Button>
          </template>
        </li>
      </ul>
    </template>
  </AppLayout>
</template>
