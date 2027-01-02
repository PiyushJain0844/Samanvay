import { apiClient } from './apiClient.js';

export const reportService = {
  async fetchReport(category, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get(`/reports/${category}`, { params: cleanParams });
    return {
      ...data.data,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async downloadExport(category, format, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries({ ...params, format }).filter(([, v]) => v !== undefined && v !== '')
    );
    const response = await apiClient.get(`/reports/${category}/export`, {
      params: cleanParams,
      responseType: 'blob',
    });
    const contentDisposition = response.headers?.['content-disposition'] || '';
    const match = contentDisposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `samanvay_${category}.${format}`;

    const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
    return filename;
  },
};
