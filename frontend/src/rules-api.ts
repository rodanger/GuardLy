import { api, list } from './api'
import type { DomainRule } from './types'

/** Crea o actualiza la regla de un dominio (la API exige child+domain únicos). */
export async function setDomainRule(child: number, domain: string, action: 'allow' | 'block', note = '') {
  const existing = (await list<DomainRule>(`/domain-rules/?child=${child}`)).find((r) => r.domain === domain.toLowerCase())
  if (existing) return api<DomainRule>(`/domain-rules/${existing.id}/`, 'PATCH', { action, note: note || existing.note })
  return api<DomainRule>('/domain-rules/', 'POST', { child, domain, action, note })
}
