import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import ApiKeysView from '@/views/ApiKeysView.vue'
import { useAuthStore } from '@/stores/authStore'
import { apiKeysApi, type ApiKeySummary, type ApiKeyCreated } from '@/api/apikeys'

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { appId: 'app-test-uuid-123' }, query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/api/apikeys', () => ({
  apiKeysApi: {
    list: vi.fn(),
    create: vi.fn(),
    rotate: vi.fn(),
    revoke: vi.fn(),
  },
}))

describe('ApiKeysView Dynamic Scope Auto-Selection & Modal Enhancements', () => {
  const mockKeys: ApiKeySummary[] = [
    {
      id: 'key-1',
      name: 'Server Production Key',
      keyType: 'SERVER_REST',
      keyPrefix: 'os_live_demo',
      scopes: ['notification:create', 'notification:read', 'device:read', 'segment:read', 'log:read'],
      allowedOrigins: [],
      allowedBundleIds: [],
      revoked: false,
      lastUsedAt: '2026-11-17T09:00:00Z',
      createdAt: '2026-11-16T10:00:00Z',
    },
  ]

  const mockCreatedKey: ApiKeyCreated = {
    id: 'key-new-2',
    name: 'Mobile SDK Client Key',
    keyType: 'SDK_PUBLIC',
    keyPrefix: 'os_pub_client',
    rawSecretKey: 'os_pub_client_raw_secret_xyz123',
    scopes: ['device:create', 'device:update', 'device:read', 'event:track'],
    allowedOrigins: ['https://retail.acme.com'],
    allowedBundleIds: ['com.acme.shop'],
    createdAt: '2026-11-17T11:00:00Z',
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    const authStore = useAuthStore()
    authStore.currentAppId = 'app-test-uuid-123'

    vi.clearAllMocks()
    vi.mocked(apiKeysApi.list).mockResolvedValue(mockKeys)
    vi.mocked(apiKeysApi.create).mockResolvedValue(mockCreatedKey)
  })

  it('auto-selects SERVER_REST scopes by default when opening the modal', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    // Click Generate New Key button
    const openBtn = wrapper.findAll('button').find((b) => b.text().includes('Generate New Key'))
    expect(openBtn).toBeDefined()
    await openBtn!.trigger('click')
    await flushPromises()

    const modalForm = wrapper.find('form#create-key-form')
    expect(modalForm.exists()).toBe(true)

    // Modal should be open
    expect(wrapper.text()).toContain('Generate API Secret Key')
    expect(modalForm.text()).toContain('Prefix: os_live_...')
    expect(modalForm.text()).toContain('Server Admin Key (os_live_...)')

    // Verify all 5 SERVER_REST scopes are displayed and checked inside modal
    const checkboxes = modalForm.findAll('input[type="checkbox"]')
    expect(checkboxes.length).toBe(5)

    // Check scope IDs present
    expect(modalForm.text()).toContain('notification:create')
    expect(modalForm.text()).toContain('notification:read')
    expect(modalForm.text()).toContain('device:read')
    expect(modalForm.text()).toContain('segment:read')
    expect(modalForm.text()).toContain('log:read')

    // All 5 should be checked by default
    checkboxes.forEach((cb) => {
      expect((cb.element as HTMLInputElement).checked).toBe(true)
    })
    expect(modalForm.text()).toContain('5/5 selected')
  })

  it('dynamically switches available scopes and auto-selects SDK_PUBLIC scopes when key classification changes', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    // Open modal
    const openBtn = wrapper.findAll('button').find((b) => b.text().includes('Generate New Key'))
    await openBtn!.trigger('click')
    await flushPromises()

    // Switch Key Classification to SDK_PUBLIC
    const customSelect = wrapper.findComponent({ name: 'CustomSelect' })
    expect(customSelect.exists()).toBe(true)

    await customSelect.vm.$emit('update:modelValue', 'SDK_PUBLIC')
    await flushPromises()

    const modalForm = wrapper.find('form#create-key-form')

    // Verify classification info updated
    expect(modalForm.text()).toContain('Prefix: os_pub_...')
    expect(modalForm.text()).toContain('Public Client SDK Key (os_pub_...)')

    // Verify scopes changed dynamically to SDK scopes
    expect(modalForm.text()).toContain('device:create')
    expect(modalForm.text()).toContain('device:update')
    expect(modalForm.text()).toContain('device:read')
    expect(modalForm.text()).toContain('event:track')

    // Server-only scopes should NOT be present in the modal form
    expect(modalForm.text()).not.toContain('notification:create')
    expect(modalForm.text()).not.toContain('segment:read')

    // Verify all 4 SDK scopes are auto-selected
    const checkboxes = modalForm.findAll('input[type="checkbox"]')
    expect(checkboxes.length).toBe(4)
    checkboxes.forEach((cb) => {
      expect((cb.element as HTMLInputElement).checked).toBe(true)
    })
    expect(modalForm.text()).toContain('4/4 selected')
  })

  it('dynamically switches back to SERVER_REST scopes when classification is re-selected', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    const openBtn = wrapper.findAll('button').find((b) => b.text().includes('Generate New Key'))
    await openBtn!.trigger('click')
    await flushPromises()

    const customSelect = wrapper.findComponent({ name: 'CustomSelect' })

    // Change to SDK_PUBLIC
    await customSelect.vm.$emit('update:modelValue', 'SDK_PUBLIC')
    await flushPromises()
    expect(wrapper.find('form#create-key-form').text()).toContain('4/4 selected')

    // Change back to SERVER_REST
    await customSelect.vm.$emit('update:modelValue', 'SERVER_REST')
    await flushPromises()

    const modalForm = wrapper.find('form#create-key-form')
    expect(modalForm.text()).toContain('Prefix: os_live_...')
    expect(modalForm.text()).toContain('5/5 selected')
    expect(modalForm.text()).toContain('notification:create')
    expect(modalForm.text()).not.toContain('event:track')
  })

  it('supports quick scope action buttons: Clear, Defaults, and All', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    const openBtn = wrapper.findAll('button').find((b) => b.text().includes('Generate New Key'))
    await openBtn!.trigger('click')
    await flushPromises()

    const modalForm = wrapper.find('form#create-key-form')
    expect(modalForm.text()).toContain('5/5 selected')

    // Click "Clear"
    const clearBtn = modalForm.findAll('button').find((b) => b.text() === 'Clear')
    expect(clearBtn).toBeDefined()
    await clearBtn!.trigger('click')
    await flushPromises()

    expect(modalForm.text()).toContain('0/5 selected')
    expect(modalForm.text()).toContain('Please select at least one permission scope.')

    // Click "Defaults"
    const defaultsBtn = modalForm.findAll('button').find((b) => b.text() === 'Defaults')
    expect(defaultsBtn).toBeDefined()
    await defaultsBtn!.trigger('click')
    await flushPromises()

    expect(modalForm.text()).toContain('5/5 selected')

    // Uncheck one scope via trigger('change')
    const firstCheckbox = modalForm.find('input[type="checkbox"]')
    await firstCheckbox.trigger('change')
    await flushPromises()
    expect(modalForm.text()).toContain('4/5 selected')

    // Click "All"
    const allBtn = modalForm.findAll('button').find((b) => b.text() === 'All')
    expect(allBtn).toBeDefined()
    await allBtn!.trigger('click')
    await flushPromises()
    expect(modalForm.text()).toContain('5/5 selected')
  })

  it('submits form with auto-selected scopes and displays the generated secret modal', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    const openBtn = wrapper.findAll('button').find((b) => b.text().includes('Generate New Key'))
    await openBtn!.trigger('click')
    await flushPromises()

    // Switch to SDK_PUBLIC
    const customSelect = wrapper.findComponent({ name: 'CustomSelect' })
    await customSelect.vm.$emit('update:modelValue', 'SDK_PUBLIC')
    await flushPromises()

    // Fill in key name
    const nameInput = wrapper.find('input[placeholder*="iOS & Android"]')
    expect(nameInput.exists()).toBe(true)
    await nameInput.setValue('Mobile Client Key')

    // Submit form
    const form = wrapper.find('form#create-key-form')
    await form.trigger('submit')
    await flushPromises()

    expect(apiKeysApi.create).toHaveBeenCalledWith('app-test-uuid-123', {
      name: 'Mobile Client Key',
      keyType: 'SDK_PUBLIC',
      scopes: ['device:create', 'device:update', 'device:read', 'event:track'],
    })

    // Show Secret modal should appear
    expect(wrapper.text()).toContain('API Secret Key Generated')
    const secretInput = wrapper.find('input[readonly]')
    expect((secretInput.element as HTMLInputElement).value).toBe('os_pub_client_raw_secret_xyz123')
    expect(wrapper.text()).toContain('Client SDK Key')
  })

  it('opens modern modal when clicking trash icon on an active key and revokes upon confirmation', async () => {
    const wrapper = mount(ApiKeysView, {
      global: {
        stubs: {
          teleport: true,
        },
      },
    })
    await flushPromises()

    // Find the trash button in table row
    const trashBtn = wrapper.find('button[title="Revoke Key"]')
    expect(trashBtn.exists()).toBe(true)

    // Click trash button
    await trashBtn.trigger('click')
    await flushPromises()

    // Revoke confirmation modal should be visible
    expect(wrapper.text()).toContain('Revoke API Key')
    expect(wrapper.text()).toContain('Immediately invalidate this credential')
    expect(wrapper.text()).toContain('Server Production Key')

    // Click Confirm Revoke button in modal
    const confirmBtn = wrapper.findAll('button').find((b) => b.text() === 'Revoke Key')
    expect(confirmBtn).toBeDefined()
    await confirmBtn!.trigger('click')
    await flushPromises()

    expect(apiKeysApi.revoke).toHaveBeenCalledWith('app-test-uuid-123', 'key-1')
  })
})
