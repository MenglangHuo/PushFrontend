import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import AppsView from '@/views/AppsView.vue'
import { useAuthStore } from '@/stores/authStore'
import { appsApi, type AppSummary, type CreatedAppResult } from '@/api/apps'

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/api/apps', () => ({
  appsApi: {
    list: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('AppsView Component & Quickstart Credentials Modal', () => {
  const mockApps: AppSummary[] = [
    {
      id: 'app-bronx-1',
      organizationId: 'org-test-123',
      name: 'Existing App 1',
      description: 'First app',
      configuredProviders: ['FCM', 'WEBPUSH'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    },
  ]

  const mockCreatedApp: CreatedAppResult = {
    id: 'app-newly-created',
    organizationId: 'org-test-123',
    name: 'New Mobile App',
    description: 'New production app',
    configuredProviders: ['WEBPUSH'],
    createdAt: '2026-11-17T10:00:00Z',
    updatedAt: '2026-11-17T10:00:00Z',
    defaultServerKey: {
      id: 'key-srv-1',
      name: 'Default Server Key',
      keyType: 'SERVER_REST',
      keyPrefix: 'os_live_srv',
      rawSecretKey: 'os_live_srv_super_secret_token_12345',
      scopes: ['notification:send', 'app:read'],
    },
    defaultClientSdkKey: {
      id: 'key-sdk-1',
      name: 'Default SDK Key',
      keyType: 'SDK_PUBLIC',
      keyPrefix: 'os_pub_sdk',
      rawSecretKey: 'os_pub_sdk_client_token_67890',
      scopes: ['device:register'],
    },
    vapidPublicKey: 'BCDEF_vapid_public_key_mock_123',
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    const authStore = useAuthStore()
    authStore.currentOrgId = 'org-test-123'
    authStore.currentAppId = 'app-bronx-1'
    vi.clearAllMocks()
    vi.mocked(appsApi.list).mockResolvedValue(mockApps)
    vi.mocked(appsApi.create).mockResolvedValue(mockCreatedApp)

    // Mock clipboard
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    })
  })

  it('renders application list successfully on mount', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: true,
          BaseButton: true,
          BaseInput: true,
        },
      },
    })

    await flushPromises()
    expect(appsApi.list).toHaveBeenCalledWith('org-test-123')
    expect(wrapper.text()).toContain('Existing App 1')
  })

  it('provisions app and keeps quickstart modal open with credentials', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: {
            props: ['modelValue', 'closeOnBackdrop', 'closeOnEscape'],
            template: `
              <div v-if="modelValue" class="modern-modal-stub" :data-backdrop="closeOnBackdrop" :data-escape="closeOnEscape">
                <slot />
                <slot name="footer" />
              </div>
            `,
          },
          BaseButton: {
            template: '<button @click="$emit(\'click\')"><slot /></button>',
          },
          BaseInput: true,
        },
      },
    })

    await flushPromises()

    // Trigger app registration
    const vm = wrapper.vm as any
    vm.newAppName = 'New Mobile App'
    vm.newAppDescription = 'New production app'
    await vm.handleCreateApp()
    await flushPromises()

    expect(appsApi.create).toHaveBeenCalledWith('org-test-123', {
      name: 'New Mobile App',
      description: 'New production app',
    })

    // Modal state must stay open and newlyCreatedApp must be set
    expect(vm.showQuickstartModal).toBe(true)
    expect(vm.newlyCreatedApp).not.toBeNull()
    expect(vm.newlyCreatedApp.id).toBe('app-newly-created')
    expect(vm.newlyCreatedApp.defaultServerKey.rawSecretKey).toBe('os_live_srv_super_secret_token_12345')

    // Quickstart modal stub attributes
    const modalStub = wrapper.find('.modern-modal-stub')
    expect(modalStub.exists()).toBe(true)
    expect(modalStub.attributes('data-backdrop')).toBe('false')
    expect(modalStub.attributes('data-escape')).toBe('false')

    // Template displays credentials
    expect(wrapper.text()).toContain('New Mobile App is Live')
    expect(wrapper.text()).toContain('app-newly-created')
    expect(wrapper.text()).toContain('os_live_srv_super_secret_token_12345')
  })

  it('allows copying Public App ID, Server REST API Key, and all credentials', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: {
            props: ['modelValue'],
            template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>',
          },
          BaseButton: {
            template: '<button @click="$emit(\'click\')"><slot /></button>',
          },
        },
      },
    })

    await flushPromises()
    const vm = wrapper.vm as any
    vm.newlyCreatedApp = mockCreatedApp
    vm.showQuickstartModal = true
    await flushPromises()

    // Copy single key
    await vm.copyToClipboard(mockCreatedApp.defaultServerKey!.rawSecretKey, 'serverKey')
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('os_live_srv_super_secret_token_12345')
    expect(vm.hasCopiedServerKey).toBe(true)

    // Copy all credentials
    await vm.copyAllCredentials()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Public App ID: app-newly-created'),
    )
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Server REST API Key: os_live_srv_super_secret_token_12345'),
    )
  })

  it('warns user via modern modal when trying to close modal before copying Server REST API Key', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: true,
          BaseButton: true,
        },
      },
    })

    await flushPromises()
    const vm = wrapper.vm as any
    vm.newlyCreatedApp = mockCreatedApp
    vm.showQuickstartModal = true
    vm.hasCopiedServerKey = false

    // Trigger close without copying
    vm.closeQuickstartModal()
    expect(vm.showUncopiedKeyWarningModal).toBe(true)
    expect(vm.showQuickstartModal).toBe(true)

    // User cancels warning modal
    vm.showUncopiedKeyWarningModal = false
    expect(vm.showQuickstartModal).toBe(true)

    // User confirms proceed without key
    vm.proceedWithoutKey()
    expect(vm.showUncopiedKeyWarningModal).toBe(false)
    expect(vm.showQuickstartModal).toBe(false)
  })

  it('safeguards app deletion by requiring exact app name input (GitHub-style)', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: true,
          BaseButton: true,
          BaseInput: true,
        },
      },
    })

    await flushPromises()
    const vm = wrapper.vm as any

    // Open delete modal for existing app
    vm.promptDelete(mockApps[0])
    expect(vm.showDeleteModal).toBe(true)
    expect(vm.appToDelete).toEqual(mockApps[0])
    expect(vm.deleteConfirmName).toBe('')
    expect(vm.isDeleteMatch).toBe(false)

    // Attempting confirmDelete without typing app name must NOT trigger API
    await vm.confirmDelete()
    expect(appsApi.delete).not.toHaveBeenCalled()

    // Typing mismatched name
    vm.deleteConfirmName = 'Wrong App Name'
    expect(vm.isDeleteMatch).toBe(false)
    await vm.confirmDelete()
    expect(appsApi.delete).not.toHaveBeenCalled()

    // Typing exact app name
    vm.deleteConfirmName = 'Existing App 1'
    expect(vm.isDeleteMatch).toBe(true)

    // Confirm delete executes successfully
    vi.mocked(appsApi.delete).mockResolvedValue(undefined as any)
    await vm.confirmDelete()
    await flushPromises()

    expect(appsApi.delete).toHaveBeenCalledWith('app-bronx-1')
    expect(vm.showDeleteModal).toBe(false)
    expect(vm.appToDelete).toBeNull()
    expect(vm.deleteConfirmName).toBe('')
  })

  it('resets confirmation name and state when delete modal is closed', async () => {
    const wrapper = mount(AppsView, {
      global: {
        stubs: {
          ModernModal: true,
          BaseButton: true,
          BaseInput: true,
        },
      },
    })

    await flushPromises()
    const vm = wrapper.vm as any

    vm.promptDelete(mockApps[0])
    vm.deleteConfirmName = 'Partial text'
    expect(vm.showDeleteModal).toBe(true)

    vm.closeDeleteModal()
    expect(vm.showDeleteModal).toBe(false)
    expect(vm.deleteConfirmName).toBe('')
    expect(vm.appToDelete).toBeNull()
  })
})
