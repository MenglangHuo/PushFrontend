import axios from 'axios'
import { apiClient, ROOT_API_URL } from './client'

export type DeviceSubscriptionStatus = 'SUBSCRIBED' | 'BOUNCED' | 'UNSUBSCRIBED' | 'MISMATCHED_SENDER'

export interface DeviceSummary {
  id: string
  appId: string
  externalUserId?: string
  platform: 'ANDROID' | 'IOS' | 'WEB'
  pushTokenMasked: string
  deviceModel?: string
  osVersion?: string
  appVersion?: string
  language: string
  timezone: string
  active: boolean
  subscriptionStatus?: DeviceSubscriptionStatus
  lastErrorCode?: string | null
  lastErrorMessage?: string | null
  lastActiveAt: string
  createdAt: string
  tags: Record<string, string>
}

export interface DeviceStats {
  totalDevices: number
  activeDevices: number
  androidActive: number
  iosActive: number
  webActive: number
}

export interface RegisterDevicePayload {
  platform: 'ANDROID' | 'IOS' | 'WEB'
  pushToken: string
  webAuthKey?: string
  webP256dhKey?: string
  externalUserId?: string
  deviceModel?: string
  osVersion?: string
  appVersion?: string
  language?: string
  timezone?: string
  tags?: Record<string, string>
}

function getSdkBaseUrl(): string {
  return ROOT_API_URL.replace(/\/+$/, '').replace(/\/admin\/api\/v1$/, '/sdk/v1')
}

export const devicesApi = {
  async list(
    appId: string,
    params?: {
      platform?: 'ANDROID' | 'IOS' | 'WEB'
      active?: boolean
      subscriptionStatus?: DeviceSubscriptionStatus
      page?: number
      size?: number
    },
  ) {
    const res = await apiClient.get<{
      content: DeviceSummary[]
      totalElements: number
      totalPages: number
      number: number
    }>(`/apps/${appId}/devices`, { params })
    return res.data
  },

  async stats(appId: string): Promise<DeviceStats> {
    const res = await apiClient.get<DeviceStats>(`/apps/${appId}/devices/stats`)
    return res.data
  },

  async delete(appId: string, deviceId: string): Promise<void> {
    await apiClient.delete(`/apps/${appId}/devices/${deviceId}`)
  },

  async register(appId: string, payload: RegisterDevicePayload): Promise<DeviceSummary> {
    const res = await apiClient.post<DeviceSummary>(`/apps/${appId}/devices`, payload)
    return res.data
  },

  /**
   * Registers a client device using a public SDK key (`X-Sdk-Key: os_pub_...`) against
   * `/push-notifications/sdk/v1/devices`, bypassing admin JWT headers.
   */
  async registerWithSdkKey(
    _appId: string,
    payload: RegisterDevicePayload,
    sdkKey: string,
  ): Promise<DeviceSummary> {
    const res = await axios.post<DeviceSummary>(`${getSdkBaseUrl()}/devices`, payload, {
      headers: {
        'Content-Type': 'application/json',
        'X-Sdk-Key': sdkKey.trim(),
      },
    })
    return res.data
  },

  async unregisterWithSdkKey(pushToken: string, sdkKey: string): Promise<void> {
    await axios.post(
      `${getSdkBaseUrl()}/devices/unregister`,
      { pushToken },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Sdk-Key': sdkKey.trim(),
        },
      },
    )
  },

  async refreshTokenWithSdkKey(
    oldPushToken: string,
    newPushToken: string,
    sdkKey: string,
  ): Promise<DeviceSummary> {
    const res = await axios.post<DeviceSummary>(
      `${getSdkBaseUrl()}/devices/refresh-token`,
      { oldPushToken, newPushToken },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Sdk-Key': sdkKey.trim(),
        },
      },
    )
    return res.data
  },
}
