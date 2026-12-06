<script setup lang="ts">
import { PhBuildings, PhClock, PhFiles, PhHouse, PhPlus, PhUserCircle } from '@phosphor-icons/vue'
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { BANKS } from '@/utils/banks'

interface Item {
  label: string
  to: string
  icon: Component
  // The current page is this item's when the path is `to` or below it.
  match: (path: string) => boolean
}

const home: Item = { label: 'Home', to: '/', icon: PhHouse, match: (p) => p === '/' }
const groups: Item = {
  label: 'Groups',
  to: '/groups',
  icon: PhBuildings,
  match: (p) => p.startsWith('/groups'),
}
const statements: Item = {
  label: 'Statements',
  to: '/statements',
  icon: PhFiles,
  match: (p) => p.startsWith('/statements'),
}
const account: Item = {
  label: 'Account',
  to: '/account',
  icon: PhUserCircle,
  match: (p) => p.startsWith('/account'),
}

const left = [home, groups]
const right = [statements, account]

const route = useRoute()
const current = computed(() => [...left, ...right].find((i) => i.match(route.path))?.to ?? null)

// The create button: opens a row of banks above the bar; choosing one starts the upload journey.
const open = ref(false)
const root = ref<HTMLElement | null>(null)

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

function onPointer(event: Event) {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

onMounted(() => {
  document.addEventListener('keydown', onKey)
  document.addEventListener('pointerdown', onPointer)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.removeEventListener('pointerdown', onPointer)
})

const linkClass =
  'relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[16px] px-1 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'
</script>

<template>
  <nav ref="root" aria-label="Main" class="relative">
    <ul class="flex items-stretch gap-1">
      <li v-for="item in left" :key="item.to" class="flex-1">
        <RouterLink
          :to="item.to"
          :aria-current="current === item.to ? 'page' : undefined"
          :class="[
            linkClass,
            current === item.to
              ? 'bg-accent font-semibold text-primary'
              : 'font-medium text-muted-foreground hover:text-foreground',
          ]"
        >
          <span
            v-if="current === item.to"
            data-marker
            aria-hidden="true"
            class="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary"
          />
          <component
            :is="item.icon"
            class="size-6"
            :weight="current === item.to ? 'fill' : 'regular'"
          />
          <span>{{ item.label }}</span>
        </RouterLink>
      </li>

      <li class="flex w-[4.5rem] shrink-0 flex-col items-center justify-end">
        <button
          type="button"
          aria-label="Create"
          aria-haspopup="true"
          :aria-expanded="open"
          aria-controls="create-menu"
          class="brand-shine -mt-7 flex size-14 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          @click="open = !open"
        >
          <PhPlus
            class="size-7 transition-transform duration-200 motion-reduce:transition-none"
            :class="open ? 'rotate-45' : ''"
            weight="bold"
            aria-hidden="true"
          />
        </button>
        <span class="mt-0.5 text-xs font-semibold text-brand" aria-hidden="true">Create</span>
      </li>

      <li v-for="item in right" :key="item.to" class="flex-1">
        <RouterLink
          :to="item.to"
          :aria-current="current === item.to ? 'page' : undefined"
          :class="[
            linkClass,
            current === item.to
              ? 'bg-accent font-semibold text-primary'
              : 'font-medium text-muted-foreground hover:text-foreground',
          ]"
        >
          <span
            v-if="current === item.to"
            data-marker
            aria-hidden="true"
            class="absolute inset-x-4 top-0 h-0.5 rounded-full bg-primary"
          />
          <component
            :is="item.icon"
            class="size-6"
            :weight="current === item.to ? 'fill' : 'regular'"
          />
          <span>{{ item.label }}</span>
        </RouterLink>
      </li>
    </ul>

    <div
      v-if="open"
      id="create-menu"
      role="menu"
      aria-label="New statement from"
      class="glass absolute bottom-full left-1/2 mb-5 w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 animate-rise-in rounded-xl border p-2 shadow-lg"
    >
      <p class="px-3 pt-1 pb-2 text-xs font-semibold text-muted-foreground">New statement from</p>
      <template v-for="bank in BANKS" :key="bank.id">
        <RouterLink
          v-if="bank.available"
          role="menuitem"
          :to="{ name: 'new-statement', query: { bank: bank.id } }"
          class="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          @click="open = false"
        >
          {{ bank.name }}
        </RouterLink>
        <div
          v-else
          role="menuitem"
          aria-disabled="true"
          class="flex min-h-11 cursor-not-allowed items-center justify-between rounded-lg px-3 text-sm text-muted-foreground opacity-80"
        >
          {{ bank.name }}
          <span class="flex items-center gap-1 text-xs">
            <PhClock class="size-3.5" aria-hidden="true" />
            Coming soon
          </span>
        </div>
      </template>
    </div>
  </nav>
</template>
