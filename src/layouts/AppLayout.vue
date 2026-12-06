<script setup lang="ts">
import BottomNav from '@/components/layout/BottomNav.vue'
</script>

<template>
  <div class="min-h-dvh bg-background">
    <!-- One centred column on every screen size; the room under it is the floating bar's. -->
    <main
      class="mx-auto w-full max-w-2xl animate-page-in px-4 pt-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8"
    >
      <slot />
    </main>

    <div
      data-testid="bottom-nav"
      class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div
        class="pointer-events-auto w-full max-w-md rounded-lg border border-border bg-card p-1 shadow-lg"
      >
        <BottomNav />
      </div>
    </div>
  </div>
</template>
