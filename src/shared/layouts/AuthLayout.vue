<script setup lang="ts">
import CredSplitMark from '@/shared/components/brand/CredSplitMark.vue'

const appName = import.meta.env.VITE_APP_NAME || 'App'
</script>

<template>
  <!-- On the same coloured wash as the app, one centred glass card; phone first. -->
  <main class="flex min-h-dvh flex-col items-center justify-center p-4">
    <div class="mb-6 flex animate-page-in flex-col items-center gap-3">
      <span
        class="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md"
        aria-hidden="true"
      >
        <CredSplitMark class="size-9" />
      </span>
      <p class="text-lg font-semibold tracking-tight">{{ appName }}</p>
    </div>

    <section
      class="w-full max-w-md animate-page-in rounded-xl border glass px-6 py-8 text-card-foreground shadow-lg sm:px-10 sm:py-10"
    >
      <slot />
    </section>
  </main>
</template>
