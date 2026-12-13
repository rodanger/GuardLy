export interface Page<T> { count: number; results: T[] }

export interface Child { id: number; name: string; birth_date: string | null }

export interface Device {
  id: number; child: number; name: string; model: string; android_version: string; agent_version: string
  is_enrolled: boolean; enrolled_at: string | null; is_device_owner: boolean; is_locked: boolean; is_online: boolean
  last_seen: string | null; battery_level: number | null; storage_total_bytes: number | null
  storage_free_bytes: number | null; foreground_app: string
}

export interface DeviceCommand { id: number; type: string; status: string; created_at: string }

export interface ScreenTime {
  date: string; limit_minutes: number | null; extra_minutes: number; used_minutes: number; remaining_minutes: number | null
}

export interface UsageSummary {
  child: number; screen_time: ScreenTime
  apps: { package_name: string; app_label: string; minutes: number }[]
}

export type AlertKind = 'app_approval' | 'domain_blocked' | 'limit_reached' | 'tamper' | 'device_offline' | 'info'
export interface Alert {
  id: number; child: number; device: number | null; kind: AlertKind; title: string; message: string
  data: Record<string, unknown>; is_read: boolean; resolved_at: string | null; resolution: string; created_at: string
}

export interface DnsEvent {
  id: number; timestamp: string; domain: string; blocked: boolean; category: string; reason: string
}

export type AppStatus = 'allowed' | 'blocked' | 'pending'
export interface AppRule {
  id: number; child: number; package_name: string; app_label: string; status: AppStatus
  daily_limit_minutes: number | null; always_allowed: boolean
}

export interface DomainRule { id: number; child: number; domain: string; action: 'allow' | 'block'; note: string }
export interface ScreenTimeLimit { id: number; child: number; weekday: number; minutes: number }
export interface Schedule {
  id: number; child: number; name: string; weekdays: number[]; start: string; end: string; enabled: boolean
}
export interface Policy {
  id: number; child: number; require_app_approval: boolean; block_unknown_sources: boolean
  block_factory_reset: boolean; block_safe_mode: boolean; safe_search: boolean; blocked_categories: string[]
}

export interface Me { username: string; email: string; name: string; picture: string }

export interface Statistics {
  child: number; days: number; start: string; end: string; since: string
  totals: { screen_minutes: number; avg_daily_minutes: number; lookups: number; blocked: number; unique_domains: number }
  daily: { date: string; minutes: number; limit_minutes: number | null }[]
  top_apps: { package_name: string; app_label: string; minutes: number; days: number }[]
  recurring_sites: { domain: string; visits: number; days: number; blocked_visits: number; last_seen: string }[]
  hourly: number[]
}

export interface ChildOverview {
  id: number; name: string; screen_time: ScreenTime; devices: number; devices_online: number; open_alerts: number
}
