import { globalIgnores } from 'eslint/config'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'
import pluginVitest from '@vitest/eslint-plugin'
import pluginOxlint from 'eslint-plugin-oxlint'
import skipFormatting from 'eslint-config-prettier/flat'

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

// --- layering helpers --------------------------------------------------------------------
type Pattern = {
  group: string[]
  message: string
  allowTypeImports?: boolean
}

/** Import paths of a layer: `@/features/<feature>/<layer>/*` and `@/shared/<layer>/*`. */
const layerGroups = (layer: string) => [`@/features/*/${layer}/*`, `@/shared/${layer}/*`]
const layerBans = (layer: string, message: string): Pattern => ({
  group: layerGroups(layer),
  message,
})

const AXIOS_BAN = {
  name: 'axios',
  message: 'Only services talk to external systems: call the API through shared/services/api.',
}

/** The bans every file gets, plus the layer-specific ones passed in. */
const restrict = (...extra: Pattern[]) => ({
  paths: [AXIOS_BAN],
  patterns: [
    {
      group: ['firebase', 'firebase/*', '@/services/authProviders/*'],
      message:
        'Use authService (@/features/auth/services/auth.service) or types from @/services/authProviders.',
    },
    ...extra,
  ],
})

/** Services may import axios (they are the layer that talks to the API); everything else may not. */
const restrictInService = (...extra: Pattern[]) => ({ ...restrict(...extra), paths: [] })

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{vue,ts,mts,tsx}'],
  },

  // backend/ is Python (its virtualenv ships vendored JS); it's checked by its own CI job.
  globalIgnores(['**/dist/**', '**/dist-ssr/**', '**/coverage/**', 'backend/**']),

  ...pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,

  // shadcn-vue generates single-word primitives (Button, Input, ...)
  {
    name: 'app/shadcn-ui',
    files: ['src/shared/ui/**/*.vue'],
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },

  // Layering: views -> components -> stores -> services, each calling only the layer below
  // (docs/architecture.md). The patterns match @/features/<feature>/<layer>/* and @/shared/<layer>/*.
  // ESLint keeps one `no-restricted-imports` config per file, so every block repeats the
  // provider boundary and the vendor SDK bans below.
  //
  // Keep the frontend provider-agnostic: only an auth provider's own folder may import its SDK.
  // Everything else goes through the auth service (see services/authProviders/types.ts).
  // Only services talk to external systems, so only they may import the HTTP client.
  {
    name: 'app/layering',
    files: ['src/**/*.{vue,ts}'],
    ignores: ['src/services/authProviders/**'],
    rules: {
      'no-restricted-imports': ['error', restrict()],
    },
  },
  // Services (the only layer that talks to Firebase and the API) and the provider adapters.
  {
    name: 'app/layering-services',
    files: ['src/features/*/services/**', 'src/shared/services/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrictInService(
          layerBans('stores', 'a service must not depend on a store'),
          layerBans('components', 'a service must not depend on a component'),
          layerBans('views', 'a service must not depend on a view'),
        ),
      ],
    },
  },
  {
    name: 'app/layering-stores',
    files: ['src/features/*/stores/**'],
    ignores: ['src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          layerBans('components', 'a store must not depend on a component'),
          layerBans('views', 'a store must not depend on a view'),
          { group: ['vue-router'], message: 'Stores do not navigate: views own the router.' },
        ),
      ],
    },
  },
  {
    name: 'app/layering-components',
    files: ['src/features/*/components/**', 'src/shared/components/**', 'src/shared/ui/**'],
    ignores: ['src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(layerBans('views', 'a component must not depend on a view'), {
          group: layerGroups('services'),
          allowTypeImports: true,
          message: 'Components do not call services: use a store or emit an event.',
        }),
      ],
    },
  },
  // shared/ is the bottom of the tree: it must not reach into a feature. (Its api client
  // attaches the signed-in person's token, so it alone may import the auth feature.)
  {
    name: 'app/shared-no-features',
    files: ['src/shared/**'],
    ignores: ['src/shared/services/api.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict({
          group: ['@/features/*'],
          message: 'shared/ must not import from a feature.',
        }),
      ],
    },
  },

  {
    ...pluginVitest.configs.recommended,
    files: ['src/**/__tests__/*'],
  },

  ...pluginOxlint.buildFromOxlintConfigFile('.oxlintrc.json'),

  skipFormatting,
)
