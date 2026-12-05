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
    files: ['src/components/ui/**/*.vue'],
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },

  // Keep the frontend provider-agnostic: only an auth provider's own folder may import its SDK.
  // Everything else goes through services/auth.service.ts (see services/authProviders/types.ts).
  {
    name: 'app/auth-provider-boundary',
    files: ['src/**/*.{vue,ts}'],
    ignores: ['src/services/authProviders/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['firebase', 'firebase/*', '@/services/authProviders/*'],
              message:
                'Use authService (@/services/auth.service) or types from @/services/authProviders.',
            },
          ],
        },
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
