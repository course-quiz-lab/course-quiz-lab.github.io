<script setup lang="ts">
import { computed, ref } from 'vue';
import { AiAnalysisError, testAiConnection } from '../../utils/aiAnalysis';
import {
  AI_REASONING_EFFORT_OPTIONS,
  DEFAULT_AI_PROMPT,
  getAiConfigStatus,
  hasCustomPrompt,
  loadAiSettings,
  normalizeAiSettings,
  saveAiSettings,
} from '../../utils/aiSettings';
import type { AiSettings } from '../../types/settings';

const toast = useToast();

const form = ref<AiSettings>(loadAiSettings());
const savedSettings = ref<AiSettings>({ ...form.value });
const showKey = ref(false);
const isTesting = ref(false);
const testResult = ref<{ ok: boolean; message: string } | null>(null);

const status = computed(() => getAiConfigStatus(form.value));
const savedStatus = computed(() => getAiConfigStatus(savedSettings.value));

const isDirty = computed(
  () =>
    JSON.stringify(normalizeAiSettings(form.value)) !==
    JSON.stringify(savedSettings.value),
);

function persist() {
  const normalized = saveAiSettings(form.value);
  form.value = normalized;
  savedSettings.value = { ...normalized };
  return normalized;
}

function handleSave() {
  const normalized = persist();
  const next = getAiConfigStatus(normalized);
  toast.add({
    title: 'AI 配置已保存',
    description: next.configured
      ? '现在可以在没有解析的题目上使用「AI 解析」'
      : `还需补充：${next.missingFields.join('、')}`,
    icon: next.configured ? 'i-lucide-check' : 'i-lucide-circle-alert',
    color: next.configured ? 'success' : 'warning',
    duration: 3000,
  });
}

async function handleTest() {
  if (isTesting.value) return;
  isTesting.value = true;
  testResult.value = null;
  const normalized = persist();

  try {
    const elapsed = await testAiConnection(normalized);
    testResult.value = {
      ok: true,
      message: `连接成功，耗时 ${elapsed} ms。`,
    };
  } catch (error) {
    if (error instanceof AiAnalysisError) {
      testResult.value = { ok: false, message: error.message };
    } else {
      console.error('[AI 配置] 连接测试失败', error);
      testResult.value = { ok: false, message: '连接测试失败，请稍后重试。' };
    }
  } finally {
    isTesting.value = false;
  }
}

function fillDefaultPrompt() {
  form.value.promptTemplate = DEFAULT_AI_PROMPT;
}

function clearPrompt() {
  form.value.promptTemplate = '';
}
</script>

<template>
  <UCard :ui="{ body: 'p-5 sm:p-6' }">
    <template #header>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="flex items-center gap-2 text-sm font-semibold text-highlighted">
            <UIcon name="i-lucide-sparkles" class="size-4 text-primary" />
            AI 接口配置
          </h2>
          <p class="mt-1 text-xs text-muted">
            浏览器直连 OpenAI 兼容接口，配置只保存在本机，不经过任何服务器。
          </p>
        </div>
        <UBadge
          :color="savedStatus.configured ? 'success' : 'warning'"
          variant="soft"
          size="md"
        >
          {{ savedStatus.configured ? '已配置' : '未配置' }}
        </UBadge>
      </div>
    </template>

    <div class="space-y-5">
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField label="API 地址" required class="sm:col-span-2">
          <UInput
            v-model="form.baseUrl"
            size="lg"
            icon="i-lucide-globe"
            placeholder="https://api.openai.com/v1"
            class="w-full"
          />
          <p class="mt-1 text-xs text-muted">
            填到版本路径即可，如 <code>…/v1</code>；也可直接填完整的
            <code>/chat/completions</code> 地址。
          </p>
        </UFormField>

        <UFormField label="模型名称" required>
          <UInput
            v-model="form.model"
            size="lg"
            icon="i-lucide-cpu"
            placeholder="如 gpt-4o-mini / deepseek-chat"
            class="w-full"
          />
        </UFormField>

        <UFormField label="API Key" required>
          <UInput
            v-model="form.apiKey"
            size="lg"
            :type="showKey ? 'text' : 'password'"
            icon="i-lucide-key"
            placeholder="sk-..."
            autocomplete="off"
            class="w-full"
          >
            <template #trailing>
              <UButton
                color="neutral"
                variant="link"
                size="xs"
                class="px-0"
                :icon="showKey ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                :aria-label="showKey ? '隐藏 API Key' : '显示 API Key'"
                @click="showKey = !showKey"
              />
            </template>
          </UInput>
        </UFormField>
      </div>

      <div>
        <p class="text-sm font-medium text-highlighted">思考深度</p>
        <p class="mt-0.5 text-xs text-muted">
          映射为请求参数 reasoning_effort；部分第三方模型不支持，会自动忽略后重试。
        </p>
        <URadioGroup
          v-model="form.reasoningEffort"
          :items="AI_REASONING_EFFORT_OPTIONS"
          variant="card"
          size="md"
          class="mt-2"
          :ui="{
            fieldset: 'gap-2 sm:grid sm:grid-cols-3',
            item: 'p-3 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5',
          }"
        />
      </div>

      <UFormField label="解析提示词模板">
        <UTextarea
          v-model="form.promptTemplate"
          :rows="8"
          autoresize
          placeholder="留空则使用内置默认提示词"
          class="w-full font-mono text-sm"
        />
        <p class="mt-1 text-xs text-muted">
          留空使用内置默认；题目、选项、你的作答与正确答案会作为固定内容附在提示词之后。
          <span v-if="hasCustomPrompt(form)">当前使用自定义模板。</span>
        </p>
      </UFormField>

      <div class="flex flex-wrap items-center gap-2">
        <UButton
          size="sm"
          variant="outline"
          color="neutral"
          icon="i-lucide-file-text"
          label="填入默认模板"
          @click="fillDefaultPrompt"
        />
        <UButton
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-lucide-rotate-ccw"
          label="清空使用默认"
          @click="clearPrompt"
        />
      </div>

      <div
        v-if="!status.configured"
        class="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-default"
      >
        <span class="font-medium text-warning">还差一步：</span>
        请补充 {{ status.missingFields.join('、') }}，否则无法发起 AI 请求。
      </div>

      <div
        v-if="testResult"
        class="rounded-lg border p-3 text-sm"
        :class="
          testResult.ok
            ? 'border-success/30 bg-success/5 text-default'
            : 'border-error/30 bg-error/5 text-error'
        "
      >
        {{ testResult.message }}
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <UButton
          icon="i-lucide-save"
          label="保存配置"
          :disabled="!isDirty"
          @click="handleSave"
        />
        <UButton
          variant="outline"
          color="neutral"
          icon="i-lucide-plug-zap"
          label="测试连接"
          :loading="isTesting"
          :disabled="!status.configured"
          @click="handleTest"
        />
        <span v-if="isDirty" class="text-xs text-muted">有未保存的修改</span>
      </div>
    </div>
  </UCard>
</template>
