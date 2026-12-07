import './style.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { apiAuth } from '@/features/auth'
import { setApiAuth } from '@/shared/services/api'
import { initTheme } from '@/shared/composables/useTheme'
import { installOverlayScroll } from '@/shared/lib/overlayScroll'

initTheme()
setApiAuth(apiAuth)

const app = createApp(App)
const pinia = createPinia()

// Pinia must be installed before the router so route guards can use stores.
app.use(pinia)
app.use(router)

app.mount('#app')
installOverlayScroll()
