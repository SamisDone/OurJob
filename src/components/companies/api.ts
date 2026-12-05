import { api } from "@/lib/api-client";
import type { CompaniesApi } from "./add-company";

/** The Companies screen's calls to its route handlers. Previews pass their own. */
export const companiesApi: CompaniesApi = {
  detect: (url) => api("/api/companies/detect", { method: "POST", json: { url } }),
  add: (input) => api("/api/companies", { method: "POST", json: input }),
  update: async (id, change) => {
    await api(`/api/companies/${id}`, { method: "PATCH", json: change });
  },
  remove: async (id) => {
    await api(`/api/companies/${id}`, { method: "DELETE" });
  },
};
