import api from './api'

export const inventoryService = {
  async getAll(params = {})        { return (await api.get('/inventories', { params })).data },
  async getValuation()             { return (await api.get('/inventories/valuation')).data },
  async getOne(id)                 { return (await api.get(`/inventories/${id}`)).data },
  async create(data)               { return (await api.post('/inventories', data)).data },
  async saveItems(id, items)       { return (await api.patch(`/inventories/${id}/items`, { items })).data },
  async validate(id)               { return (await api.post(`/inventories/${id}/validate`)).data },
  async cancel(id)                 { return (await api.post(`/inventories/${id}/cancel`)).data },
}
