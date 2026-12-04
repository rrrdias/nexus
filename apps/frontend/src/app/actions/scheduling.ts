"use server"

import { fetchFromApi } from "./api"
import { revalidatePath } from "next/cache"

export async function getLocals(options: { todos?: boolean } = {}) {
  try {
    const url = options.todos ? '/api/scheduling/locals?todos=true' : '/api/scheduling/locals';
    const res = await fetchFromApi(url, { method: 'GET' });
    return Array.isArray(res) ? res : [];
  } catch (err: any) {
    console.error('[getLocals Action Error]:', err?.message);
    return [];
  }
}

export async function createLocal(data: { nome: string; endereco: string; linkLocal?: string; telefone?: string }) {
  try {
    const res = await fetchFromApi('/api/scheduling/locals', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao cadastrar polo." };
  }
}

export async function updateLocal(id: string, data: Partial<{ nome: string; endereco: string; linkLocal: string; telefone: string; status: boolean }>) {
  try {
    const res = await fetchFromApi(`/api/scheduling/locals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao atualizar polo." };
  }
}

export async function getOptions(filters: { localId?: string; data?: string; apenasDisponiveis?: boolean; incluirInativos?: boolean } = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.localId) params.append('localId', filters.localId);
    if (filters.data) params.append('data', filters.data);
    if (filters.apenasDisponiveis) params.append('apenasDisponiveis', 'true');
    if (filters.incluirInativos) params.append('incluirInativos', 'true');
    
    const res = await fetchFromApi(`/api/scheduling/options?${params.toString()}`, { method: 'GET' });
    return Array.isArray(res) ? res : [];
  } catch (err: any) {
    console.error('[getOptions Action Error]:', err?.message);
    return [];
  }
}

export async function createOption(data: { localId: string; data: string; horaInicio: string; horaFim: string; vagas: number }) {
  try {
    const res = await fetchFromApi('/api/scheduling/options', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao criar horários e vagas." };
  }
}

export async function updateOption(id: string, data: Partial<{ vagas: number; status: boolean }>) {
  try {
    const res = await fetchFromApi(`/api/scheduling/options/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao atualizar horário." };
  }
}

export async function getStudentProfile(matricula: string, periodo: string) {
  try {
    const data = await fetchFromApi(`/api/scheduling/profile/${matricula}/${periodo}`, { method: 'GET' });
    return { success: true, data };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Estudante não encontrado no banco sincronizado.' };
  }
}

export async function getBookings(filters: {
  matricula?: string;
  localId?: string;
  periodo?: string;
  data?: string;
  status?: string;
  page?: number;
  size?: number;
} = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.matricula) params.append('matricula', filters.matricula);
    if (filters.localId) params.append('localId', filters.localId);
    if (filters.periodo) params.append('periodo', filters.periodo);
    if (filters.data) params.append('data', filters.data);
    if (filters.status) params.append('status', filters.status);
    if (filters.page) params.append('page', String(filters.page));
    if (filters.size) params.append('size', String(filters.size));

    const res = await fetchFromApi(`/api/scheduling/bookings?${params.toString()}`, { method: 'GET' });
    return res && res.data ? res : { data: [], total_records: 0, total_pages: 1, page: 1, size: 15, counts: { presente: 0, ausente: 0, cancelado: 0 } };
  } catch (err: any) {
    console.error('[getBookings Action Error]:', err?.message);
    return { data: [], total_records: 0, total_pages: 1, page: 1, size: 15, counts: { presente: 0, ausente: 0, cancelado: 0 } };
  }
}

export async function createBooking(data: { opcaoId: string; matricula: string; periodo: string }) {
  try {
    const res = await fetchFromApi('/api/scheduling/bookings', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao criar agendamento." };
  }
}

export async function concludeBooking(id: string) {
  try {
    const res = await fetchFromApi(`/api/scheduling/bookings/${id}/conclude`, {
      method: 'POST'
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao registrar presença." };
  }
}

export async function markAbsentBooking(id: string) {
  try {
    const res = await fetchFromApi(`/api/scheduling/bookings/${id}/absent`, {
      method: 'POST'
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao registrar falta." };
  }
}

export async function cancelBooking(id: string) {
  try {
    const res = await fetchFromApi(`/api/scheduling/bookings/${id}`, {
      method: 'DELETE'
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao cancelar agendamento." };
  }
}

export async function importBookings(bookings: any[]) {
  try {
    const res = await fetchFromApi('/api/scheduling/import', {
      method: 'POST',
      body: JSON.stringify({ bookings })
    });
    revalidatePath("/admin/scheduling");
    return { success: true, data: res };
  } catch (err: any) {
    return { success: false, error: err.message || "Erro ao importar agendamentos." };
  }
}

export async function getPeriods(): Promise<string[]> {
  try {
    const res = await fetchFromApi('/api/scheduling/periods', { method: 'GET' });
    return Array.isArray(res) && res.length > 0 ? res : ['2026-2', '2026-1', '2025-2'];
  } catch {
    return ['2026-2', '2026-1', '2025-2'];
  }
}

export async function getAttendanceList(filters: {
  localId?: string;
  data?: string;
  periodo?: string;
} = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.localId && filters.localId !== 'all') params.append('localId', filters.localId);
    if (filters.data) params.append('data', filters.data);
    if (filters.periodo) params.append('periodo', filters.periodo);

    const res = await fetchFromApi(`/api/scheduling/attendance-list?${params.toString()}`, { method: 'GET' });
    return Array.isArray(res) ? res : [];
  } catch (err: any) {
    console.error('[getAttendanceList Action Error]:', err?.message);
    return [];
  }
}
