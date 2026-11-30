<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { QuestionItem } from '../types/bank';
import {
  AiAnalysisError,
  requestAiAnalysis,
  type AiErrorCode,
} from '../utils/aiAnalysis';
import {
  loadAiAnalysis,
  saveAiAnalysis,
} from '../utils/aiAnalysisCache';
import { loadAiSettings } from '../utils/aiSettings';

const props = withDefaults(
  defineProps<{
    question: QuestionItem;
    selected?: string[];
    /** 错题本等紧凑列表场景，收紧间距 */
    dense?: boolean;
  }>(),
  { selected: () => [], dense: false },
);

const router = useRouter();

const analysis = ref('');
const generatedAt = ref(0);
const isLoading = ref(false);
const error = ref<{ code: AiErrorCode; message: string } | null>(null);

/** 防止切题后旧的异步结果覆盖新题 */
let syncToken = 0;
let activeController: AbortController | null = null;

const canOpenSettings = computed(
  () => error.value?.code === 'not-configured',
);

const generatedAtText = computed(() =>
  generatedAt.value
    ? new Date(generatedAt.value).toLocaleString('zh-CN')
    : '',
);

async function syncCache() {
  const token = ++syncToken;
  activeController?.abort();
  activeController = null;
  isLoading.value = false;
  error.value = null;
  analysis.value = '';
  generatedAt.value = 0;

  const settings = loadAiSettings();
  try {
    const entry = await loadAiAnalysis(
      props.question,
      props.selected,
      settings,
    );
    if (token !== syncToken || !entry) return;
    analysis.value = entry.content;
    generatedAt.value = entry.createdAt;
  } catch (err) {
    console.error('[AI 解析] 读取缓存失败', err);
  }
}

watch(
  () => [props.question.id, props.selected.join(',')],
  () => {
    void syncCache();
  },
  { immediate: true },
);

async function generate() {
  if (isLoading.value) return;

  const token = ++syncToken;
  isLoading.value = true;
  error.value = null;
  analysis.value = '';
  generatedAt.value = 0;

  const settings = loadAiSettings();
  const controller = new AbortController();
  activeController = controller;

  try {
    const content = await requestAiAnalysis({
      question: props.question,
      selected: props.selected,
      settings,
      signal: controller.signal,
    });
    if (token !== syncToken) return;

    const entry = await saveAiAnalysis({
      question: props.question,
      selected: props.selected,
      settings,
      content,
    });
    analysis.value = entry.content;
    generatedAt.value = entry.createdAt;
  } catch (err) {
    if (token !== syncToken) return;
    if (err instanceof AiAnalysisError) {
      if (err.code === 'aborted') return;
      error.value = { code: err.code, message: err.message };
      return;
    }
    console.error('[AI 解析] 请求失败', err);
    error.value = {
      code: 'request-failed',
      message: 'AI 解析失败，请稍后重试。',
    };
  } finally {
    if (token === syncToken) isLoading.value = false;
    if (activeController === controller) activeController = null;
  }
}

function goSettings() {
  void router.push('/settings');
}

onBeforeUnmount(() => {
  activeController?.abort();
});
</script>

<template>
  <div>
    <!-- 已生成（含缓存命中） -->
    <div
      v-if="analysis"
      class="rounded-lg border border-default bg-elevated"
      :class="dense ? 'p-3' : 'p-4'"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-medium text-highlighted">AI 解析</span>
        <UBadge color="primary" variant="soft" size="md">AI 生成</UBadge>
        <span v-if="generatedAtText" class="text-xs text-dimmed">
          {{ generatedAtText }}
        </span>
        <UButton
          size="xs"
          variant="ghost"
          color="neutral"
          icon="i-lucide-refresh-cw"
          label="重新生成"
          class="ml-auto"
          :loading="isLoading"
          @click="generate"
        />
      </div>
      <p
        class="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-default"
      >
        {{ analysis }}
      </p>
    </div>

    <!-- 失败原因 -->
    <div
      v-else-if="error"
      class="rounded-lg border border-error/30 bg-error/5"
      :class="dense ? 'p-3' : 'p-4'"
    >
      <div class="flex items-start gap-2">
        <UIcon
          name="i-lucide-circle-alert"
          class="mt-0.5 size-4 shrink-0 text-error"
        />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-error">AI 解析失败</p>
          <p class="mt-1 text-sm leading-relaxed text-default">
            {{ error.message }}
          </p>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <UButton
              v-if="canOpenSettings"
              size="xs"
              icon="i-lucide-settings"
              label="去设置"
              @click="goSettings"
            />
            <UButton
              size="xs"
              variant="outline"
              color="neutral"
              icon="i-lucide-refresh-cw"
              label="重试"
              :loading="isLoading"
              @click="generate"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 尚未生成 -->
    <div v-else class="flex flex-wrap items-center gap-2">
      <UButton
        size="sm"
        variant="outline"
        color="neutral"
        icon="i-lucide-sparkles"
        :loading="isLoading"
        :label="isLoading ? 'AI 分析中' : 'AI 解析'"
        @click="generate"
      />
      <span v-if="isLoading" class="text-xs text-muted">
        正在分析，请稍候…
      </span>
      <span v-else class="text-xs text-muted">
        本题暂无解析，可让 AI 生成
      </span>
    </div>
  </div>
</template>
