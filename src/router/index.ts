import { createRouter, createWebHashHistory } from 'vue-router';
import HomePage from '../pages/HomePage.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomePage,
    },
    {
      path: '/import',
      component: () => import('../pages/import/ImportLayout.vue'),
      children: [
        {
          path: '',
          redirect: '/import/select',
        },
        {
          path: 'select',
          name: 'import-select',
          component: () => import('../pages/import/ImportSelectPage.vue'),
          meta: { title: '选择导入方式', back: '/' },
        },
        {
          path: 'json',
          name: 'import-json',
          component: () => import('../pages/import/ImportJsonPage.vue'),
          meta: { title: '上传 JSON', back: '/import/select' },
        },
        {
          path: 'table',
          name: 'import-table',
          component: () => import('../pages/import/ImportTablePage.vue'),
          meta: { title: '导入 Excel', back: '/import/select' },
        },
        {
          path: 'cloud',
          name: 'import-cloud',
          component: () => import('../pages/import/ImportCloudPage.vue'),
          meta: { title: '云端题库', back: '/import/select' },
        },
        {
          path: 'wrong',
          name: 'import-wrong',
          component: () => import('../pages/import/ImportWrongPage.vue'),
          meta: { title: '导入错题', back: '/import/select' },
        },
        {
          path: 'cloud-progress',
          name: 'import-cloud-progress',
          component: () =>
            import('../pages/import/ImportCloudProgressPage.vue'),
          meta: { title: '下载进度', back: '/import/cloud' },
        },
        {
          path: 'preview',
          name: 'import-preview',
          component: () => import('../pages/import/ImportPreviewPage.vue'),
          meta: { title: '预览与确认', back: '/import/select' },
        },
      ],
    },
    {
      path: '/banks/manage',
      name: 'bank-manage',
      component: () => import('../pages/BankManagePage.vue'),
      meta: { title: '管理题库' },
    },
    {
      path: '/papers',
      name: 'papers',
      component: () => import('../pages/PaperSelectPage.vue'),
      meta: { title: '试卷管理' },
    },
    {
      path: '/papers/create',
      name: 'paper-create',
      component: () => import('../pages/PaperCreatePage.vue'),
      meta: { title: '创建试卷' },
    },
    {
      name: 'quiz',
      path: '/quiz/:paperId/attempt/:attemptId',
      component: () => import('../pages/QuizPage.vue'),
      meta: { title: '答题模式' },
    },
    {
      path: '/review/:paperId/attempt/:attemptId',
      name: 'review',
      component: () => import('../pages/ReviewPage.vue'),
      meta: { title: '结果回顾' },
    },
    {
      path: '/wrong-review/:paperId/attempt/:attemptId',
      name: 'wrong-review',
      component: () => import('../pages/WrongReviewPage.vue'),
      meta: { title: '错题回顾' },
    },
    {
      path: '/wrong-questions',
      name: 'wrong-questions',
      component: () => import('../pages/GlobalWrongReviewPage.vue'),
      meta: { title: '错题本' },
    },
    {
      path: '/wrong-questions/export',
      name: 'wrong-export',
      component: () => import('../pages/ExportWrongBookPage.vue'),
      meta: { title: '导出错题本', back: '/wrong-questions' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('../pages/SettingsPage.vue'),
      meta: { title: '设置', back: '/' },
    },
  ],
  scrollBehavior() {
    return { top: 0 };
  },
});

export default router;
