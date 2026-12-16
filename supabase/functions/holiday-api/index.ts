import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, apikey, Authorization, x-holiday-session",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function getSupabaseAdmin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  let key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!key) {
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    if (secretKeysRaw) {
      try {
        const parsed = JSON.parse(secretKeysRaw);
        key = parsed.default ?? Object.values(parsed)[0] ?? "";
      } catch {
        // ignore
      }
    }
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toHex(new Uint8Array(hash));
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${toHex(salt)}$${toHex(new Uint8Array(derived))}`;
}

async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2") return false;
  const salt = fromHex(parts[1]);
  const expectedHex = parts[2];
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return timingSafeEqualHex(toHex(new Uint8Array(derived)), expectedHex);
}

function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

async function createSession(
  supabase: ReturnType<typeof createClient>,
  userId: number
): Promise<string> {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const rawToken = toHex(tokenBytes);
  const tokenHash = await sha256Hex(rawToken);
  const { error } = await supabase.from("holiday_sessions").insert({
    user_id: userId,
    token_hash: tokenHash,
  });
  if (error) throw error;
  return rawToken;
}

async function authenticateRequest(
  req: Request,
  supabase: ReturnType<typeof createClient>
) {
  const rawToken = (req.headers.get("x-holiday-session") ?? "").trim();
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(rawToken);
  const { data: session, error } = await supabase
    .from("holiday_sessions")
    .select("id, user_id, expires_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await supabase.from("holiday_sessions").delete().eq("id", session.id);
    return null;
  }

  const { data: user } = await supabase
    .from("holiday_users")
    .select("id, username")
    .eq("id", session.user_id)
    .maybeSingle();

  if (!user) return null;
  return { user, sessionId: session.id, tokenHash };
}

async function buildSyncPayload(
  supabase: ReturnType<typeof createClient>,
  user: { id: number; username: string }
) {
  // 1. Groups the user belongs to
  const { data: myMemberships, error: memErr } = await supabase
    .from("holiday_group_members")
    .select("group_id, role, joined_at")
    .eq("user_id", user.id);

  if (memErr) throw memErr;

  const groupIds = (myMemberships ?? []).map((m) => m.group_id);
  const roleByGroup = new Map<number, string>();
  for (const m of myMemberships ?? []) {
    roleByGroup.set(m.group_id, m.role);
  }

  let groups: Array<{
    id: number;
    name: string;
    inviteCode: string;
    role: string;
    ownerId: number;
    memberCount: number;
    members: Array<{ id: number; username: string; role: string }>;
  }> = [];

  const groupNameMap = new Map<number, string>();
  const ownerGroupIds = new Set<number>();

  if (groupIds.length > 0) {
    const [{ data: groupRows, error: gErr }, { data: allMembers, error: amErr }] =
      await Promise.all([
        supabase
          .from("holiday_groups")
          .select("id, name, invite_code, owner_id, created_at")
          .in("id", groupIds)
          .order("created_at", { ascending: true }),
        supabase
          .from("holiday_group_members")
          .select("group_id, user_id, role")
          .in("group_id", groupIds)
          .order("joined_at", { ascending: true }),
      ]);

    if (gErr) throw gErr;
    if (amErr) throw amErr;

    const memberUserIds = Array.from(
      new Set((allMembers ?? []).map((m) => m.user_id))
    );
    const { data: memberUsers } = await supabase
      .from("holiday_users")
      .select("id, username")
      .in("id", memberUserIds);

    const userMap = new Map<number, string>();
    for (const u of memberUsers ?? []) {
      userMap.set(u.id, u.username);
    }

    const membersByGroup = new Map<
      number,
      Array<{ id: number; username: string; role: string }>
    >();
    for (const m of allMembers ?? []) {
      const list = membersByGroup.get(m.group_id) ?? [];
      list.push({
        id: m.user_id,
        username: userMap.get(m.user_id) ?? "Thành viên",
        role: m.role,
      });
      membersByGroup.set(m.group_id, list);
    }

    groups = (groupRows ?? []).map((g) => {
      groupNameMap.set(g.id, g.name);
      if (g.owner_id === user.id) ownerGroupIds.add(g.id);
      const members = membersByGroup.get(g.id) ?? [];
      return {
        id: g.id,
        name: g.name,
        inviteCode: g.invite_code,
        role: roleByGroup.get(g.id) ?? "member",
        ownerId: g.owner_id,
        memberCount: members.length,
        members,
      };
    });
  }

  // 2. Fetch personal events AND group events
  const personalPromise = supabase
    .from("holiday_events")
    .select(
      "id, user_id, group_id, name, tagline, target_timestamp, emoji, theme_key, created_at"
    )
    .eq("user_id", user.id)
    .is("group_id", null);

  const groupEventsPromise =
    groupIds.length > 0
      ? supabase
          .from("holiday_events")
          .select(
            "id, user_id, group_id, name, tagline, target_timestamp, emoji, theme_key, created_at"
          )
          .in("group_id", groupIds)
      : Promise.resolve({ data: [], error: null });

  const [personalRes, groupEventsRes] = await Promise.all([
    personalPromise,
    groupEventsPromise,
  ]);
  if (personalRes.error) throw personalRes.error;
  if (groupEventsRes.error) throw groupEventsRes.error;

  const rawEvents = [
    ...(personalRes.data ?? []),
    ...(groupEventsRes.data ?? []),
  ];

  // Resolve author usernames for events
  const authorIds = Array.from(new Set(rawEvents.map((e) => e.user_id)));
  const authorMap = new Map<number, string>([[user.id, user.username]]);
  const missingAuthors = authorIds.filter((id) => !authorMap.has(id));
  if (missingAuthors.length > 0) {
    const { data: authorRows } = await supabase
      .from("holiday_users")
      .select("id, username")
      .in("id", missingAuthors);
    for (const a of authorRows ?? []) {
      authorMap.set(a.id, a.username);
    }
  }

  const events = rawEvents.map((ev) => ({
    id: `cloud-${ev.id}`,
    dbId: ev.id,
    name: ev.name,
    tagline: ev.tagline || "",
    targetTimestamp: Number(ev.target_timestamp),
    emoji: ev.emoji || "🎉",
    themeKey: ev.theme_key || "gold",
    createdAt: new Date(ev.created_at).getTime(),
    userId: ev.user_id,
    authorName: authorMap.get(ev.user_id) ?? "Thành viên",
    groupId: ev.group_id,
    groupName: ev.group_id ? groupNameMap.get(ev.group_id) ?? "Nhóm" : null,
    canDelete:
      ev.user_id === user.id ||
      (ev.group_id !== null && ownerGroupIds.has(ev.group_id)),
  }));

  return { user, groups, events };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const marker = "/holiday-api";
    const idx = url.pathname.indexOf(marker);
    const route =
      idx >= 0 ? url.pathname.slice(idx + marker.length) || "/" : url.pathname;

    const supabase = getSupabaseAdmin();

    // ==================== PUBLIC AUTH ROUTES ====================
    if (req.method === "POST" && route === "/auth/register") {
      const body = await req.json().catch(() => ({}));
      const rawUsername = typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!rawUsername || !password) {
        return json(
          { error: "Vui lòng nhập tên tài khoản và mật khẩu." },
          400
        );
      }

      const usernameLower = rawUsername.toLowerCase();
      const { data: existing } = await supabase
        .from("holiday_users")
        .select("id")
        .eq("username_lower", usernameLower)
        .maybeSingle();

      if (existing) {
        return json(
          {
            error:
              "Tài khoản này đã tồn tại. Vui lòng chọn tên khác hoặc chuyển sang Đăng nhập.",
          },
          409
        );
      }

      const passwordHash = await hashPassword(password);
      const { data: newUser, error: insErr } = await supabase
        .from("holiday_users")
        .insert({
          username: rawUsername,
          username_lower: usernameLower,
          password_hash: passwordHash,
        })
        .select("id, username")
        .single();

      if (insErr) {
        if (insErr.code === "23505") {
          return json({ error: "Tài khoản này đã tồn tại." }, 409);
        }
        throw insErr;
      }

      const token = await createSession(supabase, newUser.id);
      const syncData = await buildSyncPayload(supabase, newUser);
      return json({ token, ...syncData }, 201);
    }

    if (req.method === "POST" && route === "/auth/login") {
      const body = await req.json().catch(() => ({}));
      const rawUsername = typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!rawUsername || !password) {
        return json(
          { error: "Vui lòng nhập tên tài khoản và mật khẩu." },
          400
        );
      }

      const { data: userRow, error: findErr } = await supabase
        .from("holiday_users")
        .select("id, username, password_hash")
        .eq("username_lower", rawUsername.toLowerCase())
        .maybeSingle();

      if (findErr) throw findErr;
      if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
        return json({ error: "Sai tên tài khoản hoặc mật khẩu." }, 401);
      }

      const token = await createSession(supabase, userRow.id);
      const syncData = await buildSyncPayload(supabase, {
        id: userRow.id,
        username: userRow.username,
      });
      return json({ token, ...syncData });
    }

    // ==================== AUTHENTICATED ROUTES ====================
    const auth = await authenticateRequest(req, supabase);
    if (!auth) {
      return json({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." }, 401);
    }

    if (req.method === "POST" && route === "/auth/logout") {
      await supabase.from("holiday_sessions").delete().eq("id", auth.sessionId);
      return json({ ok: true });
    }

    if (req.method === "GET" && (route === "/sync" || route === "/auth/me")) {
      const syncData = await buildSyncPayload(supabase, auth.user);
      return json(syncData);
    }

    if (req.method === "POST" && route === "/events") {
      const body = await req.json().catch(() => ({}));
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const tagline = typeof body.tagline === "string" ? body.tagline.trim() : "";
      const targetTimestamp = Number(body.targetTimestamp);
      const emoji = typeof body.emoji === "string" && body.emoji ? body.emoji : "🎉";
      const themeKey =
        typeof body.themeKey === "string" && body.themeKey ? body.themeKey : "gold";
      const groupId =
        body.groupId !== null && body.groupId !== undefined && body.groupId !== ""
          ? Number(body.groupId)
          : null;

      if (!name || !Number.isFinite(targetTimestamp)) {
        return json({ error: "Tên sự kiện và thời gian đích không hợp lệ." }, 400);
      }

      if (groupId !== null) {
        const { data: member } = await supabase
          .from("holiday_group_members")
          .select("id")
          .eq("group_id", groupId)
          .eq("user_id", auth.user.id)
          .maybeSingle();

        if (!member) {
          return json({ error: "Bạn không thuộc nhóm này." }, 403);
        }
      }

      const { data: created, error: evErr } = await supabase
        .from("holiday_events")
        .insert({
          user_id: auth.user.id,
          group_id: groupId,
          name: name.slice(0, 80),
          tagline: tagline.slice(0, 140),
          target_timestamp: Math.trunc(targetTimestamp),
          emoji: emoji.slice(0, 16),
          theme_key: themeKey.slice(0, 24),
        })
        .select("id")
        .single();

      if (evErr) throw evErr;

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json({ createdId: `cloud-${created.id}`, ...syncData }, 201);
    }

    if (req.method === "POST" && route === "/events/import") {
      const body = await req.json().catch(() => ({}));
      const items = Array.isArray(body.events) ? body.events : [];
      const groupId =
        body.groupId !== null && body.groupId !== undefined && body.groupId !== ""
          ? Number(body.groupId)
          : null;

      if (groupId !== null) {
        const { data: member } = await supabase
          .from("holiday_group_members")
          .select("id")
          .eq("group_id", groupId)
          .eq("user_id", auth.user.id)
          .maybeSingle();

        if (!member) {
          return json({ error: "Bạn không thuộc nhóm này." }, 403);
        }
      }

      let importedCount = 0;

      if (items.length > 0) {
        const existingQuery = supabase
          .from("holiday_events")
          .select("name, target_timestamp");

        const { data: existingRows } =
          groupId !== null
            ? await existingQuery.eq("group_id", groupId)
            : await existingQuery.eq("user_id", auth.user.id).is("group_id", null);

        const existingKeys = new Set(
          (existingRows ?? []).map(
            (r) => `${r.name.toLowerCase()}__${r.target_timestamp}`
          )
        );

        const toInsert = [];
        for (const item of items.slice(0, 100)) {
          const name = typeof item.name === "string" ? item.name.trim() : "";
          const ts = Number(item.targetTimestamp);
          if (!name || !Number.isFinite(ts)) continue;
          const key = `${name.toLowerCase()}__${Math.trunc(ts)}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          toInsert.push({
            user_id: auth.user.id,
            group_id: groupId,
            name: name.slice(0, 80),
            tagline:
              typeof item.tagline === "string" ? item.tagline.trim().slice(0, 140) : "",
            target_timestamp: Math.trunc(ts),
            emoji: typeof item.emoji === "string" && item.emoji ? item.emoji.slice(0, 16) : "🎉",
            theme_key:
              typeof item.themeKey === "string" && item.themeKey
                ? item.themeKey.slice(0, 24)
                : "gold",
          });
        }

        if (toInsert.length > 0) {
          const { error: batchErr } = await supabase
            .from("holiday_events")
            .insert(toInsert);
          if (batchErr) throw batchErr;
          importedCount = toInsert.length;
        }
      }

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json({ importedCount, ...syncData });
    }

    if (req.method === "POST" && route === "/events/share-group") {
      const body = await req.json().catch(() => ({}));
      const groupId = Number(body.groupId);
      if (!Number.isFinite(groupId)) {
        return json({ error: "groupId không hợp lệ." }, 400);
      }

      const { data: member } = await supabase
        .from("holiday_group_members")
        .select("id")
        .eq("group_id", groupId)
        .eq("user_id", auth.user.id)
        .maybeSingle();

      if (!member) {
        return json({ error: "Bạn không thuộc nhóm này." }, 403);
      }

      const [{ data: personalRows }, { data: groupRows }] = await Promise.all([
        supabase
          .from("holiday_events")
          .select("name, tagline, target_timestamp, emoji, theme_key")
          .eq("user_id", auth.user.id)
          .is("group_id", null),
        supabase
          .from("holiday_events")
          .select("name, target_timestamp")
          .eq("group_id", groupId),
      ]);

      const groupKeys = new Set(
        (groupRows ?? []).map((r) => `${r.name.toLowerCase()}__${r.target_timestamp}`)
      );

      const toInsert = [];
      for (const p of personalRows ?? []) {
        const key = `${p.name.toLowerCase()}__${p.target_timestamp}`;
        if (groupKeys.has(key)) continue;
        groupKeys.add(key);
        toInsert.push({
          user_id: auth.user.id,
          group_id: groupId,
          name: p.name,
          tagline: p.tagline || "",
          target_timestamp: p.target_timestamp,
          emoji: p.emoji || "🎉",
          theme_key: p.theme_key || "gold",
        });
      }

      let sharedCount = 0;
      if (toInsert.length > 0) {
        const { error: insErr } = await supabase
          .from("holiday_events")
          .insert(toInsert);
        if (insErr) throw insErr;
        sharedCount = toInsert.length;
      }

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json({ sharedCount, ...syncData });
    }

    if (req.method === "DELETE" && route.startsWith("/events/")) {
      const dbId = Number(route.slice("/events/".length));
      if (!Number.isFinite(dbId)) {
        return json({ error: "ID sự kiện không hợp lệ." }, 400);
      }

      const { data: ev } = await supabase
        .from("holiday_events")
        .select("id, user_id, group_id")
        .eq("id", dbId)
        .maybeSingle();

      if (!ev) {
        return json({ error: "Không tìm thấy sự kiện." }, 404);
      }

      let allowed = ev.user_id === auth.user.id;
      if (!allowed && ev.group_id !== null) {
        const { data: grp } = await supabase
          .from("holiday_groups")
          .select("owner_id")
          .eq("id", ev.group_id)
          .maybeSingle();
        if (grp && grp.owner_id === auth.user.id) allowed = true;
      }

      if (!allowed) {
        return json({ error: "Bạn không có quyền xóa sự kiện này." }, 403);
      }

      const { error: delErr } = await supabase
        .from("holiday_events")
        .delete()
        .eq("id", dbId);
      if (delErr) throw delErr;

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json(syncData);
    }

    if (req.method === "POST" && route === "/groups") {
      const body = await req.json().catch(() => ({}));
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) {
        return json({ error: "Vui lòng nhập tên nhóm." }, 400);
      }

      let createdGroup = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const inviteCode = generateInviteCode();
        const { data, error } = await supabase
          .from("holiday_groups")
          .insert({
            name: name.slice(0, 60),
            invite_code: inviteCode,
            owner_id: auth.user.id,
          })
          .select("id, name, invite_code, owner_id")
          .single();

        if (!error) {
          createdGroup = data;
          break;
        }
        if (error.code !== "23505") throw error;
      }

      if (!createdGroup) {
        return json({ error: "Không thể tạo mã nhóm, thử lại sau." }, 500);
      }

      const { error: memErr } = await supabase
        .from("holiday_group_members")
        .insert({
          group_id: createdGroup.id,
          user_id: auth.user.id,
          role: "owner",
        });
      if (memErr) throw memErr;

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json({ createdGroupId: createdGroup.id, ...syncData }, 201);
    }

    if (req.method === "POST" && route === "/groups/join") {
      const body = await req.json().catch(() => ({}));
      const code =
        typeof body.inviteCode === "string"
          ? body.inviteCode.trim().toUpperCase()
          : "";
      if (!code) {
        return json({ error: "Vui lòng nhập mã mời nhóm." }, 400);
      }

      const { data: grp, error: gErr } = await supabase
        .from("holiday_groups")
        .select("id, name, invite_code")
        .eq("invite_code", code)
        .maybeSingle();

      if (gErr) throw gErr;
      if (!grp) {
        return json({ error: "Mã mời không đúng hoặc nhóm không tồn tại." }, 404);
      }

      const { data: existingMem } = await supabase
        .from("holiday_group_members")
        .select("id")
        .eq("group_id", grp.id)
        .eq("user_id", auth.user.id)
        .maybeSingle();

      if (!existingMem) {
        const { error: joinErr } = await supabase
          .from("holiday_group_members")
          .insert({
            group_id: grp.id,
            user_id: auth.user.id,
            role: "member",
          });
        if (joinErr) throw joinErr;
      }

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json({
        joinedGroupId: grp.id,
        alreadyMember: Boolean(existingMem),
        ...syncData,
      });
    }

    if (req.method === "POST" && route === "/groups/leave") {
      const body = await req.json().catch(() => ({}));
      const groupId = Number(body.groupId);
      if (!Number.isFinite(groupId)) {
        return json({ error: "groupId không hợp lệ." }, 400);
      }

      const { data: grp } = await supabase
        .from("holiday_groups")
        .select("id, owner_id")
        .eq("id", groupId)
        .maybeSingle();

      if (!grp) {
        return json({ error: "Nhóm không tồn tại." }, 404);
      }

      await supabase
        .from("holiday_group_members")
        .delete()
        .eq("group_id", groupId)
        .eq("user_id", auth.user.id);

      const { data: remaining } = await supabase
        .from("holiday_group_members")
        .select("id, user_id")
        .eq("group_id", groupId)
        .order("joined_at", { ascending: true });

      if (!remaining || remaining.length === 0) {
        await supabase.from("holiday_groups").delete().eq("id", groupId);
      } else if (grp.owner_id === auth.user.id) {
        const nextOwner = remaining[0];
        await Promise.all([
          supabase
            .from("holiday_groups")
            .update({ owner_id: nextOwner.user_id })
            .eq("id", groupId),
          supabase
            .from("holiday_group_members")
            .update({ role: "owner" })
            .eq("id", nextOwner.id),
        ]);
      }

      const syncData = await buildSyncPayload(supabase, auth.user);
      return json(syncData);
    }

    return json({ error: "Endpoint không tồn tại." }, 404);
  } catch (err) {
    console.error("holiday-api error:", err);
    return json({ error: "Lỗi máy chủ, vui lòng thử lại." }, 500);
  }
});
