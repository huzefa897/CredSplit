import type { Linter } from 'eslint'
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
  importNames?: string[]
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

const FEATURES = ['auth', 'groups', 'statements', 'home']

/** Another feature's insides: a feature is imported through `@/features/<feature>` only. */
const surface = (own?: string): Pattern[] =>
  FEATURES.filter((f) => f !== own).map((f) => ({
    group: [`@/features/${f}/*`],
    message: `Import ${f} through @/features/${f} (its index.ts): the rest of it is private.`,
  }))

const NO_FEATURES: Pattern = {
  group: ['@/features/*'],
  message: 'shared/ must not import from a feature.',
}

const serviceBans: Pattern[] = [
  layerBans('stores', 'a service must not depend on a store'),
  layerBans('components', 'a service must not depend on a component'),
  layerBans('views', 'a service must not depend on a view'),
]
const storeBans: Pattern[] = [
  layerBans('components', 'a store must not depend on a component'),
  layerBans('views', 'a store must not depend on a view'),
  { group: ['vue-router'], message: 'Stores do not navigate: views own the router.' },
]
const componentBans: Pattern[] = [
  layerBans('views', 'a component must not depend on a view'),
  {
    group: layerGroups('services'),
    allowTypeImports: true,
    message: 'Components do not call services: use a store or emit an event.',
  },
  {
    // A feature's index.ts re-exports its services for stores; components must not use them.
    group: ['@/features/*'],
    importNames: ['groupService', 'statementService'],
    allowTypeImports: true,
    message: 'Components do not call services: use a store or emit an event.',
  },
]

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
  // (docs/architecture.md), and a feature is used only through its index.ts. ESLint keeps one
  // `no-restricted-imports` config per file, so every block below is complete for its files and
  // later blocks win; `restrict()` always adds the provider and axios bans.
  {
    name: 'app/layering',
    files: ['src/**/*.{vue,ts}'],
    ignores: ['src/services/authProviders/**'],
    rules: { 'no-restricted-imports': ['error', restrict()] },
  },
  // App.vue and main.ts: features only through their index.ts.
  {
    name: 'app/layering-root',
    files: ['src/*.{vue,ts}'],
    rules: { 'no-restricted-imports': ['error', restrict(...surface())] },
  },
  // The router loads each feature's views lazily and nothing else of a feature but its index.
  {
    name: 'app/layering-router',
    files: ['src/router/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict({
          group: ['@/features/*/{stores,services,components,types,composables,utils}/*'],
          message: 'The router imports a feature only through its index.ts, plus its views.',
        }),
      ],
    },
  },
  // shared/ is the bottom of the tree: it must not reach into a feature.
  {
    name: 'app/layering-shared',
    files: ['src/shared/**'],
    rules: { 'no-restricted-imports': ['error', restrict(NO_FEATURES)] },
  },
  {
    name: 'app/layering-shared-services',
    files: ['src/shared/services/**'],
    rules: {
      'no-restricted-imports': ['error', restrictInService(NO_FEATURES, ...serviceBans)],
    },
  },
  {
    name: 'app/layering-shared-components',
    files: ['src/shared/components/**', 'src/shared/ui/**'],
    rules: { 'no-restricted-imports': ['error', restrict(NO_FEATURES, ...componentBans)] },
  },
  // Each feature: its layers, and the other features only through their index.ts.
  ...FEATURES.flatMap((feature): Linter.Config[] => [
    {
      name: `app/layering-${feature}`,
      files: [`src/features/${feature}/**`],
      rules: { 'no-restricted-imports': ['error', restrict(...surface(feature))] },
    },
    {
      name: `app/layering-${feature}-services`,
      files: [`src/features/${feature}/services/**`],
      rules: {
        'no-restricted-imports': ['error', restrictInService(...serviceBans, ...surface(feature))],
      },
    },
    {
      name: `app/layering-${feature}-stores`,
      files: [`src/features/${feature}/stores/**`],
      rules: {
        'no-restricted-imports': ['error', restrict(...storeBans, ...surface(feature))],
      },
    },
    {
      name: `app/layering-${feature}-components`,
      files: [`src/features/${feature}/components/**`],
      rules: {
        'no-restricted-imports': ['error', restrict(...componentBans, ...surface(feature))],
      },
    },
  ]),
  // Tests and fakes reach into internals on purpose (they mock a feature's services).
  {
    name: 'app/layering-tests',
    files: ['src/**/__tests__/**', 'src/test/**'],
    ignores: ['src/services/authProviders/**'],
    rules: { 'no-restricted-imports': ['error', restrictInService()] },
  },

  {
    ...pluginVitest.configs.recommended,
    files: ['src/**/__tests__/*'],
  },

  ...pluginOxlint.buildFromOxlintConfigFile('.oxlintrc.json'),

  skipFormatting,
)
