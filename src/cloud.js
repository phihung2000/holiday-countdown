/**
 * Cloud API Client for Supabase Edge Function (holiday-api)
 */
(function (global) {
  const VN = (global.VNCountdown = global.VNCountdown || {});

  const API_BASE =
    'https://ltxcwyoyrenhatjcbtqq.supabase.co/functions/v1/holiday-api';
  const PUBLISHABLE_KEY = 'sb_publishable_00sJBPNSlWTq-ka2IgIimw_r-F-0URs';
  const SESSION_STORAGE_KEY = 'vn_holiday_session_token';

  function getToken() {
    try {
      return global.localStorage.getItem(SESSION_STORAGE_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) {
        global.localStorage.setItem(SESSION_STORAGE_KEY, token);
      } else {
        global.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch (_) {
      // Ignore storage quota / privacy mode errors
    }
  }

  async function request(method, path, body = null) {
    const headers = {
      'Content-Type': 'application/json',
      apikey: PUBLISHABLE_KEY,
    };
    const token = getToken();
    if (token) {
      headers['x-holiday-session'] = token;
    }

    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Lỗi kết nối (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function register(username, password) {
    const data = await request('POST', '/auth/register', { username, password });
    if (data.token) setToken(data.token);
    return data;
  }

  async function login(username, password) {
    const data = await request('POST', '/auth/login', { username, password });
    if (data.token) setToken(data.token);
    return data;
  }

  async function logout() {
    try {
      if (getToken()) {
        await request('POST', '/auth/logout', {});
      }
    } finally {
      setToken('');
    }
  }

  async function sync() {
    if (!getToken()) return null;
    try {
      return await request('GET', '/sync');
    } catch (err) {
      if (err.status === 401) {
        setToken('');
        return null;
      }
      throw err;
    }
  }

  function createEvent(payload) {
    return request('POST', '/events', payload);
  }

  function importLocalEvents(events, groupId = null) {
    return request('POST', '/events/import', { events, groupId });
  }

  function sharePersonalToGroup(groupId) {
    return request('POST', '/events/share-group', { groupId });
  }

  function deleteEvent(dbId) {
    return request('DELETE', `/events/${dbId}`);
  }

  function createGroup(name) {
    return request('POST', '/groups', { name });
  }

  function joinGroup(inviteCode) {
    return request('POST', '/groups/join', { inviteCode });
  }

  function leaveGroup(groupId) {
    return request('POST', '/groups/leave', { groupId });
  }

  VN.cloud = {
    hasSession: () => Boolean(getToken()),
    clearSession: () => setToken(''),
    register,
    login,
    logout,
    sync,
    createEvent,
    importLocalEvents,
    sharePersonalToGroup,
    deleteEvent,
    createGroup,
    joinGroup,
    leaveGroup,
  };
})(window);
