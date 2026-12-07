<script setup lang="ts">
// The CredSplit mark: a credit card cracked in two along a zigzag, the halves nudged apart.
// It draws in the current text colour, so it sits on any fill.
</script>

<template>
  <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
    <g fill="currentColor">
      <!-- left half, with the card's stripe cut out -->
      <path
        fill-rule="evenodd"
        d="M13 15H34L30 23L36 30L29 37L33 47H13Q7 47 7 41V21Q7 15 13 15ZM7 24H31V28H7Z"
      />
      <!-- right half, dropped and tilted a little, with its chip -->
      <g transform="translate(3 3) rotate(4 46 32)">
        <path
          fill-rule="evenodd"
          d="M36 15H51Q57 15 57 21V41Q57 47 51 47H35L31 37L38 30L32 23ZM44 33H52V39H44Z"
        />
      </g>
    </g>
  </svg>
</template>
