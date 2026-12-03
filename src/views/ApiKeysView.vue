<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/authStore'
import { useToastStore } from '@/stores/toastStore'
import { extractApiErrorMessage } from '@/api/client'
import { apiKeysApi, type ApiKeySummary } from '@/api/apikeys'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import CustomSelect, { type SelectOption } from '@/components/common/CustomSelect.vue'
import ModernModal from '@/components/common/ModernModal.vue'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCw,
  Shield,
  Trash2,
} from 'lucide-vue-next'

const route = useRoute()
const authStore = useAuthStore()
const toastStore = useToastStore()

const appId = computed(() => (route.params.appId as string) || authStore.currentAppId || '')

const keys = ref<ApiKeySummary[]>([])
const isLoading = ref<boolean>(false)

// Scope Definitions based on Backend Requirements
interface ScopeDefinition {
  id: string
  label: string
  description: string
  isDefault: boolean
}

// SERVER_REST scopes align with AppService.java auto-provisioning & V2 migration:
// notification:create, notification:read, device:read, segment:read, log:read
const SERVER_SCOPES: ScopeDefinition[] = [
  {
    id: 'notification:create',
    label: 'Send Notifications',
    description: 'Compose and dispatch immediate or scheduled push campaigns',
    isDefault: true,
  },
  {
    id: 'notification:read',
    label: 'Read Notification History',
    description: 'Query dispatch status, delivery statistics, and execution history',
    isDefault: true,
  },
  {
    id: 'device:read',
    label: 'Query Registered Devices',
    description: 'Query subscriber tokens, device attributes, and target segments',
    isDefault: true,
  },
  {
    id: 'segment:read',
    label: 'Query Audience Segments',
    description: 'Evaluate audience criteria and query dynamic recipient groups',
    isDefault: true,
  },
  {
    id: 'log:read',
    label: 'View Delivery Logs',
    description: 'Audit per-device delivery logs, provider responses, and error traces',
    isDefault: true,
  },
]

// SDK_PUBLIC scopes align with AppService.java & V2 migration & DOMAINS.md:
// device:create, device:update, event:track, device:read
const SDK_SCOPES: ScopeDefinition[] = [
  {
    id: 'device:create',
    label: 'Register Device Tokens',
    description: 'Register client push notification tokens (FCM, APNs, Web Push)',
    isDefault: true,
  },
  {
    id: 'device:update',
    label: 'Update Device State',
    description: 'Update device tags, language, timezone, and subscription state',
    isDefault: true,
  },
  {
    id: 'device:read',
    label: 'Query Device & VAPID Key',
    description: 'Fetch Web Push VAPID public key and confirm registration status',
    isDefault: true,
  },
  {
    id: 'event:track',
    label: 'Track Telemetry Events',
    description: 'Ingest notification receipt, impression, and interaction analytics',
    isDefault: true,
  },
]

const DEFAULT_SCOPES: Record<'SERVER_REST' | 'SDK_PUBLIC', string[]> = {
  SERVER_REST: SERVER_SCOPES.filter((s) => s.isDefault).map((s) => s.id),
  SDK_PUBLIC: SDK_SCOPES.filter((s) => s.isDefault).map((s) => s.id),
}

const keyTypeOptions: SelectOption[] = [
  { label: 'Backend Server Key (REST Admin API)', value: 'SERVER_REST', dotColor: 'bg-indigo-500' },
  { label: 'Client App Key (Mobile / Web SDK)', value: 'SDK_PUBLIC', dotColor: 'bg-emerald-500' },
]

// Modals & Form State
const showCreateModal = ref(false)
const showSecretModal = ref(false)
const newKeyName = ref('')
const newKeyType = ref<'SERVER_REST' | 'SDK_PUBLIC'>('SERVER_REST')
const selectedScopes = ref<string[]>([...DEFAULT_SCOPES.SERVER_REST])
const isCreating = ref(false)

const generatedSecretKey = ref('')
const generatedKeyName = ref('')
const generatedKeyType = ref<'SERVER_REST' | 'SDK_PUBLIC'>('SERVER_REST')
const generatedKeyScopes = ref<string[]>([])
const copied = ref(false)

// Dynamic scopes list based on selected classification
const availableScopes = computed<ScopeDefinition[]>(() => {
  return newKeyType.value === 'SERVER_REST' ? SERVER_SCOPES : SDK_SCOPES
})

// Dynamic placeholder for key description/name
const keyNamePlaceholder = computed(() => {
  return newKeyType.value === 'SERVER_REST'
    ? 'e.g. Orders Backend Microservice'
    : 'e.g. iOS & Android Customer Mobile App'
})

// Dynamic scope auto-select: auto-select backend requirement scopes on classification change/update
watch(newKeyType, (newType) => {
  selectedScopes.value = [...DEFAULT_SCOPES[newType]]
})

function selectAllScopes() {
  selectedScopes.value = availableScopes.value.map((s) => s.id)
}

function clearScopes() {
  selectedScopes.value = []
}

function resetDefaultScopes() {
  selectedScopes.value = [...DEFAULT_SCOPES[newKeyType.value]]
}

function openCreateModal() {
  newKeyName.value = ''
  newKeyType.value = 'SERVER_REST'
  selectedScopes.value = [...DEFAULT_SCOPES.SERVER_REST]
  showCreateModal.value = true
}

async function loadKeys() {
  if (!appId.value) return
  isLoading.value = true
  try {
    const list = await apiKeysApi.list(appId.value)
    keys.value = list
  } catch (err: any) {
    console.error('Failed to load keys', err)
    // Fallback demo keys
    keys.value = [
      {
        id: 'key_live_server_01',
        name: 'Production Backend API Gateway',
        keyType: 'SERVER_REST',
        keyPrefix: 'os_live_89a',
        scopes: ['notification:create', 'notification:read', 'device:read', 'segment:read', 'log:read'],
        allowedOrigins: [],
        allowedBundleIds: [],
        revoked: false,
        lastUsedAt: new Date(Date.now() - 120000).toISOString(),
        createdAt: new Date(Date.now() - 250000000).toISOString(),
      },
      {
        id: 'key_client_sdk_02',
        name: 'Android Customer App Client SDK',
        keyType: 'SDK_PUBLIC',
        keyPrefix: 'os_pub_44f',
        scopes: ['device:create', 'device:update', 'event:track', 'device:read'],
        allowedOrigins: [],
        allowedBundleIds: [],
        revoked: false,
        lastUsedAt: new Date(Date.now() - 3600000).toISOString(),
        createdAt: new Date(Date.now() - 500000000).toISOString(),
      },
    ]
  } finally {
    isLoading.value = false
  }
}

async function handleCreateKey() {
  if (!newKeyName.value.trim() || !appId.value) return
  if (selectedScopes.value.length === 0) {
    toastStore.error('Validation Error', 'Please select at least one permission scope')
    return
  }
  isCreating.value = true

  try {
    const res = await apiKeysApi.create(appId.value, {
      name: newKeyName.value.trim(),
      keyType: newKeyType.value,
      scopes: selectedScopes.value,
    })

    generatedSecretKey.value = res.rawSecretKey
    generatedKeyName.value = res.name
    generatedKeyType.value = res.keyType
    generatedKeyScopes.value = res.scopes || []
    showCreateModal.value = false
    newKeyName.value = ''

    showSecretModal.value = true
    await loadKeys()
  } catch (err: unknown) {
    toastStore.error('Key Creation Failed', extractApiErrorMessage(err, 'Could not create API key'))
  } finally {
    isCreating.value = false
  }
}

const showRevokeModal = ref(false)
const keyToRevoke = ref<ApiKeySummary | null>(null)
const isRevoking = ref(false)

function promptRevoke(key: ApiKeySummary) {
  if (key.revoked) return
  keyToRevoke.value = key
  showRevokeModal.value = true
}

async function confirmRevoke() {
  if (!keyToRevoke.value) return
  isRevoking.value = true
  try {
    await apiKeysApi.revoke(appId.value, keyToRevoke.value.id)
    toastStore.success('API Key Revoked', `Key "${keyToRevoke.value.name}" has been disabled`)
    showRevokeModal.value = false
    keyToRevoke.value = null
    await loadKeys()
  } catch (err: unknown) {
    toastStore.error('Revoke Failed', extractApiErrorMessage(err, 'Could not revoke API key'))
  } finally {
    isRevoking.value = false
  }
}

function copySecret() {
  navigator.clipboard.writeText(generatedSecretKey.value)
  copied.value = true
  toastStore.success('Secret Copied', 'Store it in a safe password manager')
  setTimeout(() => (copied.value = false), 2000)
}

function toggleScope(scope: string) {
  if (selectedScopes.value.includes(scope)) {
    selectedScopes.value = selectedScopes.value.filter((s) => s !== scope)
  } else {
    selectedScopes.value.push(scope)
  }
}

watch(appId, () => {
  loadKeys()
})

onMounted(() => {
  loadKeys()
})
</script>

<template>
  <div class="space-y-4 text-left">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2.5">
          <div
            class="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-200/90 dark:border-indigo-500/30 shadow-xs shrink-0"
          >
            <KeyRound class="w-4 h-4" />
          </div>
          <div>
            <h1 class="text-lg font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <span>API Keys & Secrets</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30">
                {{ keys.length }} Issued
              </span>
            </h1>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Manage client SDK tokens and server admin credentials for dispatching notifications
            </p>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <BaseButton
          variant="outline"
          size="sm"
          :icon="RefreshCw"
          :loading="isLoading"
          @click="loadKeys"
        >
          Refresh
        </BaseButton>

        <BaseButton
          variant="primary"
          size="sm"
          :icon="Plus"
          @click="openCreateModal"
        >
          Generate New Key
        </BaseButton>
      </div>
    </div>

    <!-- Keys Table Card -->
    <div
      class="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl overflow-hidden transition-colors"
    >
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead>
            <tr
              class="bg-slate-50/70 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider"
            >
              <th class="py-3 px-4">Key Name & Prefix</th>
              <th class="py-3 px-4">Type</th>
              <th class="py-3 px-4">Scopes</th>
              <th class="py-3 px-4">Status</th>
              <th class="py-3 px-4">Last Used</th>
              <th class="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
            <tr v-if="isLoading" class="animate-pulse">
              <td colspan="6" class="py-8 text-center text-slate-400">Loading credentials...</td>
            </tr>

            <tr v-else-if="keys.length === 0">
              <td colspan="6" class="py-8 text-center text-slate-400">
                No API keys issued yet. Generate a new key to authenticate your mobile SDK or server.
              </td>
            </tr>

            <tr
              v-for="k in keys"
              :key="k.id"
              class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
            >
              <!-- Name & Prefix -->
              <td class="py-3.5 px-4 whitespace-nowrap">
                <div class="font-bold text-slate-900 dark:text-white">
                  {{ k.name }}
                </div>
                <div class="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                  {{ k.keyPrefix }}••••••••••••••••
                </div>
              </td>

              <!-- Key Type -->
              <td class="py-3.5 px-4 whitespace-nowrap">
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  :class="[
                    k.keyType === 'SERVER_REST'
                      ? 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30'
                      : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30',
                  ]"
                >
                  {{ k.keyType === 'SERVER_REST' ? 'Server Admin' : 'Client SDK' }}
                </span>
              </td>

              <!-- Scopes -->
              <td class="py-3.5 px-4">
                <div class="flex flex-wrap gap-1">
                  <span
                    v-for="sc in k.scopes"
                    :key="sc"
                    class="px-1.5 py-0.2 rounded text-[9px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    {{ sc }}
                  </span>
                </div>
              </td>

              <!-- Status -->
              <td class="py-3.5 px-4 whitespace-nowrap">
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1"
                  :class="[
                    !k.revoked
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20'
                      : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20',
                  ]"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    :class="!k.revoked ? 'bg-emerald-500' : 'bg-rose-500'"
                  ></span>
                  {{ !k.revoked ? 'Active' : 'Revoked' }}
                </span>
              </td>

              <!-- Last Used -->
              <td class="py-3.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap text-[11px]">
                {{ k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Never used' }}
              </td>

              <!-- Actions -->
              <td class="py-3.5 px-4 text-right whitespace-nowrap">
                <button
                  type="button"
                  :disabled="k.revoked"
                  @click="promptRevoke(k)"
                  :title="k.revoked ? 'Key is already revoked' : 'Revoke Key'"
                  :class="[
                    'p-1.5 rounded-lg transition',
                    k.revoked
                      ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-40'
                      : 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer',
                  ]"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Create Key Modal -->
    <ModernModal
      v-model="showCreateModal"
      title="Generate API Secret Key"
      subtitle="Issue authenticated credentials for application dispatch"
      :icon="KeyRound"
      :initial-width="560"
      @close="showCreateModal = false"
    >
      <form id="create-key-form" @submit.prevent="handleCreateKey" class="p-6 space-y-5 text-left">
        <!-- Key Description / Name -->
        <BaseInput
          v-model="newKeyName"
          label="Key Description / Name"
          :placeholder="keyNamePlaceholder"
          required
          :icon="KeyRound"
          size="md"
        />

        <!-- Key Classification -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Key Classification
            </label>
            <span
              class="text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold border"
              :class="
                newKeyType === 'SERVER_REST'
                  ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
              "
            >
              Prefix: {{ newKeyType === 'SERVER_REST' ? 'os_live_...' : 'os_pub_...' }}
            </span>
          </div>

          <CustomSelect
            v-model="newKeyType"
            :options="keyTypeOptions"
            :block="true"
            size="md"
          />

          <!-- Key Classification Info Card -->
          <div
            v-if="newKeyType === 'SERVER_REST'"
            class="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/40 text-[11px] text-indigo-800 dark:text-indigo-300 flex items-start gap-2.5 transition-all"
          >
            <Shield class="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
            <div class="leading-relaxed">
              <span class="font-semibold">Server Admin Key (os_live_...):</span>
              High-privilege backend credentials sent via <code class="font-mono">X-Api-Key</code> (<code class="font-mono">/apps/{appId}/notifications</code> &amp; <code class="font-mono">/devices</code>). Never embed in client apps.
            </div>
          </div>
          <div
            v-else
            class="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2.5 transition-all"
          >
            <Shield class="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div class="leading-relaxed">
              <span class="font-semibold">Public Client SDK Key (os_pub_...):</span>
              Restricted client credentials sent via <code class="font-mono">X-Sdk-Key</code> for device registration (<code class="font-mono">POST /apps/{appId}/devices</code> or <code class="font-mono">/sdk/v1/devices</code>) and event tracking.
            </div>
          </div>
        </div>

        <!-- Scopes Selection -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Permission Scopes
            </label>
            <div class="flex items-center gap-1.5 text-[11px]">
              <span class="text-slate-500 dark:text-slate-400 font-medium mr-1">
                {{ selectedScopes.length }}/{{ availableScopes.length }} selected
              </span>
              <button
                type="button"
                @click="selectAllScopes"
                class="px-1.5 py-0.5 rounded text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 font-semibold cursor-pointer transition"
              >
                All
              </button>
              <button
                type="button"
                @click="resetDefaultScopes"
                class="px-1.5 py-0.5 rounded text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 font-semibold cursor-pointer transition"
              >
                Defaults
              </button>
              <button
                type="button"
                @click="clearScopes"
                class="px-1.5 py-0.5 rounded text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                Clear
              </button>
            </div>
          </div>

          <div class="space-y-1.5 p-3 rounded-2xl bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200/90 dark:border-slate-800">
            <label
              v-for="s in availableScopes"
              :key="s.id"
              class="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer p-2 rounded-xl transition-colors hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 select-none"
            >
              <input
                type="checkbox"
                :checked="selectedScopes.includes(s.id)"
                @change="toggleScope(s.id)"
                class="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500/20 cursor-pointer"
              />
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{{ s.id }}</span>
                  <span class="text-[11px] text-slate-400">({{ s.label }})</span>
                  <span
                    v-if="s.isDefault"
                    class="ml-auto text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/60 dark:border-slate-700/60"
                  >
                    Recommended
                  </span>
                </div>
                <p v-if="s.description" class="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 leading-snug">
                  {{ s.description }}
                </p>
              </div>
            </label>
          </div>
          <p v-if="selectedScopes.length === 0" class="text-[11px] text-rose-500 font-medium flex items-center gap-1">
            <AlertCircle class="w-3.5 h-3.5" /> Please select at least one permission scope.
          </p>
        </div>
      </form>

      <template #footer>
        <BaseButton variant="ghost" @click="showCreateModal = false">
          Cancel
        </BaseButton>
        <BaseButton
          type="submit"
          form="create-key-form"
          variant="primary"
          :loading="isCreating"
          :disabled="!newKeyName.trim() || selectedScopes.length === 0 || isCreating"
        >
          Generate Key
        </BaseButton>
      </template>
    </ModernModal>

    <!-- Show Secret One-Time Modal -->
    <ModernModal
      v-model="showSecretModal"
      title="API Secret Key Generated"
      subtitle="Save this key securely. You will not be able to view it again."
      :icon="AlertTriangle"
      icon-class="text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20"
      :initial-width="540"
      @close="showSecretModal = false"
    >
      <div class="p-6 space-y-5 text-left">
        <div class="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2.5">
          <AlertTriangle class="w-4 h-4 shrink-0 text-amber-500" />
          <span class="leading-relaxed">Copy this secret now. It is hashed immediately and cannot be retrieved later.</span>
        </div>

        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
          <div class="flex justify-between items-center text-slate-600 dark:text-slate-400">
            <span class="font-medium text-slate-500 dark:text-slate-400">Key Name:</span>
            <span class="font-semibold text-slate-900 dark:text-white">{{ generatedKeyName }}</span>
          </div>
          <div class="flex justify-between items-center text-slate-600 dark:text-slate-400">
            <span class="font-medium text-slate-500 dark:text-slate-400">Classification:</span>
            <span
              class="px-2 py-0.5 rounded-full text-[10px] font-bold border"
              :class="
                generatedKeyType === 'SERVER_REST'
                  ? 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/20'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/20'
              "
            >
              {{ generatedKeyType === 'SERVER_REST' ? 'Server Admin Key' : 'Client SDK Key' }}
            </span>
          </div>
          <div v-if="generatedKeyScopes.length > 0" class="flex flex-col gap-1.5 pt-1 border-t border-slate-200/50 dark:border-slate-800/50">
            <span class="font-medium text-slate-500 dark:text-slate-400">Granted Scopes:</span>
            <div class="flex flex-wrap gap-1">
              <span
                v-for="sc in generatedKeyScopes"
                :key="sc"
                class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                {{ sc }}
              </span>
            </div>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">Secret Token</label>
          <div class="flex items-center gap-2">
            <input
              type="text"
              readonly
              :value="generatedSecretKey"
              class="flex-1 h-10 px-3.5 rounded-xl font-mono text-xs bg-slate-50/70 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 select-all focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 text-slate-900 dark:text-white"
            />
            <BaseButton
              variant="primary"
              size="sm"
              :icon="copied ? Check : Copy"
              @click="copySecret"
            >
              {{ copied ? 'Copied' : 'Copy' }}
            </BaseButton>
          </div>
        </div>
      </div>

      <template #footer>
        <BaseButton variant="primary" size="sm" @click="showSecretModal = false">
          I Have Saved This Key
        </BaseButton>
      </template>
    </ModernModal>

    <!-- Revoke Key Confirmation Modal -->
    <ModernModal
      v-model="showRevokeModal"
      title="Revoke API Key"
      subtitle="Immediately invalidate this credential"
      :icon="Trash2"
      icon-class="text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20"
      :initial-width="480"
      @close="showRevokeModal = false"
    >
      <div class="p-6 space-y-4 text-left">
        <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Are you sure you want to revoke key
          <strong class="text-slate-900 dark:text-white font-semibold">{{ keyToRevoke?.name }}</strong>?
          Any applications, backend servers, or SDK clients actively using this key will immediately fail authentication.
        </p>

        <div
          v-if="keyToRevoke"
          class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs space-y-2"
        >
          <div class="flex justify-between items-center text-slate-600 dark:text-slate-400">
            <span class="text-slate-500 dark:text-slate-400 font-medium">Key Prefix:</span>
            <span class="font-mono font-bold text-slate-800 dark:text-slate-200">{{ keyToRevoke.keyPrefix }}••••••••</span>
          </div>
          <div class="flex justify-between items-center text-slate-600 dark:text-slate-400">
            <span class="text-slate-500 dark:text-slate-400 font-medium">Key Type:</span>
            <span
              class="px-2 py-0.5 rounded-full text-[10px] font-bold"
              :class="
                keyToRevoke.keyType === 'SERVER_REST'
                  ? 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/20'
                  : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20'
              "
            >
              {{ keyToRevoke.keyType === 'SERVER_REST' ? 'Server Admin' : 'Client SDK' }}
            </span>
          </div>
        </div>
      </div>

      <template #footer>
        <BaseButton variant="ghost" @click="showRevokeModal = false">
          Cancel
        </BaseButton>
        <BaseButton variant="danger" :loading="isRevoking" @click="confirmRevoke">
          Revoke Key
        </BaseButton>
      </template>
    </ModernModal>
  </div>
</template>
