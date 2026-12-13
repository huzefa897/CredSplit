import { createRouter, createWebHistory } from 'vue-router'

import { useAuthStore } from '@/features/auth'
import HomeView from '@/features/home/views/HomeView.vue'
import LoginView from '@/features/auth/views/LoginView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    guestOnly?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { requiresAuth: true },
    },
    {
      path: '/create',
      name: 'create-group',
      component: () => import('@/features/statements/views/NewStatementView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/statements',
      name: 'statements',
      component: () => import('@/features/statements/views/StatementsView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/features/auth/views/AccountView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { guestOnly: true },
    },
    {
      path: '/groups',
      name: 'groups',
      component: () => import('@/features/groups/views/GroupsView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/groups/:id',
      name: 'group',
      component: () => import('@/features/groups/views/GroupView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/groups/:id/edit',
      name: 'group-edit',
      component: () => import('@/features/groups/views/GroupEditView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/create/:id/files',
      name: 'create-files',
      component: () => import('@/features/statements/views/StatementUploadView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/statements/:id',
      name: 'statement',
      component: () => import('@/features/statements/views/StatementView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/statements/:id/assign',
      name: 'assign',
      component: () => import('@/features/assignments/views/AssignView.vue'),
      meta: { requiresAuth: true },
    },
    {
      // The same screen as `assign`, but outside the create journey: no stepper, Back returns to
      // the totals, and it opens as the list.
      path: '/statements/:id/edit',
      name: 'assignment-edit',
      component: () => import('@/features/assignments/views/AssignView.vue'),
      meta: { requiresAuth: true, editing: true },
    },
    {
      path: '/statements/:id/summary',
      name: 'statement-summary',
      component: () => import('@/features/assignments/views/StatementSummaryView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/statements/:id/people/:memberId',
      name: 'person-statement',
      component: () => import('@/features/assignments/views/PersonStatementView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/categories',
      name: 'categories',
      component: () => import('@/features/assignments/views/CategoriesView.vue'),
      meta: { requiresAuth: true },
    },
    // Add routes here. Lazy-load screens other than the first ones people see:
    //   { path: '/things', name: 'things', component: () => import('@/views/ThingsView.vue'),
    //     meta: { requiresAuth: true } },
    {
      path: '/:pathMatch(.*)*',
      redirect: { name: 'home' },
    },
  ],
})

// Pinia is installed before the router in main.ts, so the store is available here.
// Guards are UX only: the backend enforces authentication on every request.
router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  // The auth provider restores a saved session asynchronously; decide only once it has.
  await authStore.init()

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: 'login' }
  }

  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return { name: 'home' }
  }
})

export default router
