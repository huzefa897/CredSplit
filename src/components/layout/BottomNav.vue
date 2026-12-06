<script setup lang="ts">
import { PhBuildings, PhFiles, PhHouse, PhUserCircle } from '@phosphor-icons/vue'
import { computed, type Component } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

interface Item {
  label: string
  to: string
  icon: Component
  // The current page is this item's when the path is `to` or below it.
  match: (path: string) => boolean
}

const items: Item[] = [
  { label: 'Home', to: '/', icon: PhHouse, match: (p) => p === '/' },
  { label: 'Groups', to: '/groups', icon: PhBuildings, match: (p) => p.startsWith('/groups') },
  {
    label: 'Statements',
    to: '/statements',
    icon: PhFiles,
    match: (p) => p.startsWith('/statements'),
  },
  { label: 'Account', to: '/account', icon: PhUserCircle, match: (p) => p.startsWith('/account') },
]

const route = useRoute()
const current = computed(() => items.find((i) => i.match(route.path))?.to ?? null)
</script>

<template>
  <nav aria-label="Main">
    <ul class="flex items-stretch gap-1">
      <li v-for="item in items" :key="item.to" class="flex-1">
        <RouterLink
          :to="item.to"
          :aria-current="current === item.to ? 'page' : undefined"
          class="relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[16px] px-1 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          :class="
            current === item.to
              ? 'bg-accent font-semibold text-primary'
              : 'font-medium text-muted-foreground hover:text-foreground'
          "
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
  </nav>
</template>
