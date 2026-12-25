import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'user';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server environment is missing Supabase keys.' }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const payload = await req.json();
    const action = String(payload?.action ?? '');

    // -----------------------------------------------------------------------
    // PUBLIC: Self-register a new Shop + Shop Admin account from Login Page
    // -----------------------------------------------------------------------
    if (action === 'register_shop') {
      const shopName = String(payload.shopName ?? '').replace(/\s+/g, ' ').trim();
      const shopCode = payload.shopCode ? String(payload.shopCode).trim() : null;
      const address = payload.address ? String(payload.address).trim() : null;
      const adminUsername = String(payload.adminUsername ?? '').trim();
      const adminFullName = String(payload.adminFullName ?? adminUsername).trim();
      const phone = payload.phone ? String(payload.phone).trim() : null;
      const adminPassword = String(payload.adminPassword ?? '');

      if (!shopName || !adminUsername || adminPassword.length < 6) {
        return jsonResponse(
          { error: 'Shop name, username, and password (6+ chars) are required.' },
          400,
        );
      }

      const normShopName = shopName.toLowerCase().replace(/\s+/g, ' ').trim();
      const { data: existingShop } = await supabaseAdmin
        .from('shops')
        .select('id, name')
        .ilike('name_normalized', normShopName)
        .maybeSingle();

      if (existingShop) {
        return jsonResponse(
          { error: `A shop named "${existingShop.name}" already exists. Please login instead.` },
          400,
        );
      }

      const trialDays = 30;
      const expiresAt = new Date(Date.now() + trialDays * 86400 * 1000).toISOString();

      const { data: shop, error: shopErr } = await supabaseAdmin
        .from('shops')
        .insert({
          name: shopName,
          code: shopCode || null,
          address,
          default_commission_pct: 1.0,
          status: 'active',
          expires_at: expiresAt,
        })
        .select('*')
        .single();

      if (shopErr || !shop) {
        return jsonResponse({ error: shopErr?.message ?? 'Could not register shop.' }, 400);
      }

      const authEmail = `${slugify(adminUsername)}.${shop.id.slice(0, 8)}.${crypto.randomUUID().slice(0, 6)}@shop.empmanage.app`;
      const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password: adminPassword,
        email_confirm: true,
        app_metadata: { role: 'shop_admin', shop_id: shop.id },
      });

      if (authErr || !createdAuth.user) {
        await supabaseAdmin.from('shops').delete().eq('id', shop.id);
        return jsonResponse({ error: authErr?.message ?? 'Could not create owner account.' }, 400);
      }

      const { data: adminStaff, error: staffErr } = await supabaseAdmin
        .from('staff_accounts')
        .insert({
          auth_user_id: createdAuth.user.id,
          auth_email: authEmail,
          shop_id: shop.id,
          role: 'shop_admin',
          username: adminUsername,
          full_name: adminFullName,
          phone,
          is_active: true,
          must_change_password: false,
        })
        .select('*')
        .single();

      if (staffErr) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuth.user.id);
        await supabaseAdmin.from('shops').delete().eq('id', shop.id);
        return jsonResponse({ error: staffErr.message }, 400);
      }

      return jsonResponse({ shop, adminStaff, authEmail });
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization header.' }, 401);
    }
    const jwt = authHeader.replace('Bearer ', '').trim();
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Invalid or expired session.' }, 401);
    }

    const { data: caller, error: callerErr } = await supabaseAdmin
      .from('staff_accounts')
      .select('id, shop_id, role, is_active')
      .eq('auth_user_id', userData.user.id)
      .maybeSingle();

    if (callerErr || !caller || !caller.is_active) {
      return jsonResponse({ error: 'Caller account is inactive or not found.' }, 403);
    }

    // -----------------------------------------------------------------------
    // SUPER ADMIN: Create a new shop + its Shop Admin account
    // -----------------------------------------------------------------------
    if (action === 'create_shop') {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Only Super Admin can create shops.' }, 403);
      }

      const shopName = String(payload.shopName ?? '').trim();
      const shopCode = payload.shopCode ? String(payload.shopCode).trim() : null;
      const address = payload.address ? String(payload.address).trim() : null;
      const adminUsername = String(payload.adminUsername ?? '').trim();
      const adminFullName = String(payload.adminFullName ?? adminUsername).trim();
      const adminPassword = String(payload.adminPassword ?? '');
      const licenceDays = Math.max(1, Number(payload.licenceDays ?? 30));
      const defaultCommissionPct = Number(payload.defaultCommissionPct ?? 1);

      if (!shopName || !adminUsername || adminPassword.length < 6) {
        return jsonResponse({ error: 'Shop name, admin username, and password (6+ chars) are required.' }, 400);
      }

      const expiresAt = new Date(Date.now() + licenceDays * 86400 * 1000).toISOString();

      const { data: shop, error: shopErr } = await supabaseAdmin
        .from('shops')
        .insert({
          name: shopName,
          code: shopCode || null,
          address,
          default_commission_pct: defaultCommissionPct,
          status: 'active',
          expires_at: expiresAt,
        })
        .select('*')
        .single();

      if (shopErr || !shop) {
        return jsonResponse({ error: shopErr?.message ?? 'Could not create shop.' }, 400);
      }

      const authEmail = `${slugify(adminUsername)}.${shop.id.slice(0, 8)}.${crypto.randomUUID().slice(0, 6)}@shop.empmanage.app`;
      const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password: adminPassword,
        email_confirm: true,
        app_metadata: { role: 'shop_admin', shop_id: shop.id },
      });

      if (authErr || !createdAuth.user) {
        await supabaseAdmin.from('shops').delete().eq('id', shop.id);
        return jsonResponse({ error: authErr?.message ?? 'Could not create shop admin auth user.' }, 400);
      }

      const { data: adminStaff, error: staffErr } = await supabaseAdmin
        .from('staff_accounts')
        .insert({
          auth_user_id: createdAuth.user.id,
          auth_email: authEmail,
          shop_id: shop.id,
          role: 'shop_admin',
          username: adminUsername,
          full_name: adminFullName,
          is_active: true,
          must_change_password: Boolean(payload.mustChangePassword ?? false),
        })
        .select('*')
        .single();

      if (staffErr) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuth.user.id);
        await supabaseAdmin.from('shops').delete().eq('id', shop.id);
        return jsonResponse({ error: staffErr.message }, 400);
      }

      return jsonResponse({ shop, adminStaff });
    }

    // -----------------------------------------------------------------------
    // SUPER ADMIN: Update Shop Details + Optional Shop Admin Credentials
    // -----------------------------------------------------------------------
    if (action === 'update_shop_details') {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Only Super Admin can update shop details.' }, 403);
      }
      const shopId = String(payload.shopId ?? '').trim();
      const name = String(payload.name ?? '').replace(/\s+/g, ' ').trim();
      const code = payload.code ? String(payload.code).trim() : null;
      const address = payload.address ? String(payload.address).trim() : null;
      const defaultCommissionPct = Number(payload.defaultCommissionPct ?? 1);
      const geofenceRadiusM = Math.max(10, Number(payload.geofenceRadiusM ?? 200));
      const status = String(payload.status ?? 'active');
      const expiresAt = String(payload.expiresAt ?? '');

      if (!shopId || !name) {
        return jsonResponse({ error: 'Shop ID and Shop Name are required.' }, 400);
      }

      const { data: updatedShop, error: shopUpdErr } = await supabaseAdmin
        .from('shops')
        .update({
          name,
          code,
          address,
          default_commission_pct: defaultCommissionPct,
          geofence_radius_m: geofenceRadiusM,
          status,
          expires_at: expiresAt,
        })
        .eq('id', shopId)
        .select('*')
        .single();

      if (shopUpdErr) {
        return jsonResponse({ error: shopUpdErr.message }, 400);
      }

      if (payload.adminStaffId) {
        const staffId = String(payload.adminStaffId);
        const { data: target } = await supabaseAdmin
          .from('staff_accounts')
          .select('id, auth_user_id')
          .eq('id', staffId)
          .maybeSingle();

        if (target) {
          const staffUpdates: Record<string, unknown> = {};
          if (payload.adminUsername) {
            staffUpdates.username = String(payload.adminUsername).trim();
          }
          if (typeof payload.mustChangePassword === 'boolean') {
            staffUpdates.must_change_password = payload.mustChangePassword;
          }
          if (payload.newPassword && String(payload.newPassword).length >= 6) {
            const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(
              target.auth_user_id,
              { password: String(payload.newPassword) },
            );
            if (pwErr) return jsonResponse({ error: pwErr.message }, 400);
          }
          if (Object.keys(staffUpdates).length > 0) {
            const { error: stErr } = await supabaseAdmin
              .from('staff_accounts')
              .update(staffUpdates)
              .eq('id', target.id);
            if (stErr) return jsonResponse({ error: stErr.message }, 400);
          }
        }
      }

      return jsonResponse({ shop: updatedShop });
    }

    // -----------------------------------------------------------------------
    // SUPER ADMIN: Update Shop Admin credentials / force password update popup
    // -----------------------------------------------------------------------
    if (action === 'update_shop_credentials') {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Only Super Admin can update shop credentials.' }, 403);
      }

      const staffId = String(payload.staffId ?? '');
      const { data: target, error: targetErr } = await supabaseAdmin
        .from('staff_accounts')
        .select('id, auth_user_id, username')
        .eq('id', staffId)
        .maybeSingle();

      if (targetErr || !target) {
        return jsonResponse({ error: 'Target account not found.' }, 404);
      }

      const updates: Record<string, unknown> = {};
      if (payload.username) updates.username = String(payload.username).trim();
      if (typeof payload.mustChangePassword === 'boolean') {
        updates.must_change_password = payload.mustChangePassword;
      }

      if (payload.newPassword && String(payload.newPassword).length >= 6) {
        const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
          password: String(payload.newPassword),
        });
        if (pwErr) return jsonResponse({ error: pwErr.message }, 400);
      }

      if (Object.keys(updates).length > 0) {
        const { error: updErr } = await supabaseAdmin
          .from('staff_accounts')
          .update(updates)
          .eq('id', target.id);
        if (updErr) return jsonResponse({ error: updErr.message }, 400);
      }

      return jsonResponse({ ok: true });
    }

    // -----------------------------------------------------------------------
    // SHOP ADMIN / OWNER / SUPER ADMIN: Create Employee or additional Shop Owner
    // -----------------------------------------------------------------------
    if (action === 'create_staff') {
      const targetShopId = caller.role === 'super_admin' ? String(payload.shopId ?? '') : String(caller.shop_id ?? '');
      const role = String(payload.role ?? 'employee');
      if (!targetShopId) {
        return jsonResponse({ error: 'shopId is required.' }, 400);
      }
      if (caller.role !== 'super_admin' && !['shop_admin', 'shop_owner'].includes(caller.role)) {
        return jsonResponse({ error: 'Permission denied.' }, 403);
      }
      if (caller.role !== 'super_admin' && !['employee', 'shop_owner'].includes(role)) {
        return jsonResponse({ error: 'Shop managers can only create employees or shop owners.' }, 403);
      }

      // Check shop active status
      const { data: shopRow } = await supabaseAdmin
        .from('shops')
        .select('id, status, expires_at')
        .eq('id', targetShopId)
        .maybeSingle();

      if (!shopRow) return jsonResponse({ error: 'Shop not found.' }, 404);
      if (caller.role !== 'super_admin' && (shopRow.status !== 'active' || new Date(shopRow.expires_at) <= new Date())) {
        return jsonResponse({ error: 'Shop access has expired. Contact Super Admin.' }, 403);
      }

      const username = String(payload.username ?? '').trim();
      const fullName = String(payload.fullName ?? username).trim();
      const password = String(payload.password ?? '');
      const phone = payload.phone ? String(payload.phone).trim() : null;
      const commissionPct = payload.commissionPct !== undefined && payload.commissionPct !== ''
        ? Number(payload.commissionPct)
        : null;

      if (!username || password.length < 6) {
        return jsonResponse({ error: 'Username and password (6+ chars) are required.' }, 400);
      }

      const authEmail = `${slugify(username)}.${targetShopId.slice(0, 8)}.${crypto.randomUUID().slice(0, 6)}@shop.empmanage.app`;
      const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        app_metadata: { role, shop_id: targetShopId },
      });

      if (authErr || !createdAuth.user) {
        return jsonResponse({ error: authErr?.message ?? 'Failed to create auth user.' }, 400);
      }

      const { data: staff, error: staffErr } = await supabaseAdmin
        .from('staff_accounts')
        .insert({
          auth_user_id: createdAuth.user.id,
          auth_email: authEmail,
          shop_id: targetShopId,
          role,
          username,
          full_name: fullName,
          phone,
          commission_pct: commissionPct,
          is_active: true,
          must_change_password: false,
        })
        .select('*')
        .single();

      if (staffErr) {
        await supabaseAdmin.auth.admin.deleteUser(createdAuth.user.id);
        return jsonResponse({ error: staffErr.message }, 400);
      }

      return jsonResponse({ staff });
    }

    // -----------------------------------------------------------------------
    // SHOP ADMIN / OWNER / SUPER ADMIN: Delete staff member (and auth user)
    // -----------------------------------------------------------------------
    if (action === 'delete_staff') {
      const staffId = String(payload.staffId ?? '');
      const { data: target } = await supabaseAdmin
        .from('staff_accounts')
        .select('id, auth_user_id, shop_id, role')
        .eq('id', staffId)
        .maybeSingle();

      if (!target) return jsonResponse({ error: 'Staff member not found.' }, 404);
      if (target.role === 'super_admin') {
        return jsonResponse({ error: 'Cannot delete Super Admin.' }, 403);
      }
      if (caller.role !== 'super_admin') {
        if (!['shop_admin', 'shop_owner'].includes(caller.role) || caller.shop_id !== target.shop_id) {
          return jsonResponse({ error: 'Permission denied.' }, 403);
        }
        if (target.role === 'shop_admin') {
          return jsonResponse({ error: 'Only Super Admin can delete the Shop Admin.' }, 403);
        }
      }

      await supabaseAdmin.from('staff_accounts').delete().eq('id', target.id);
      await supabaseAdmin.auth.admin.deleteUser(target.auth_user_id);
      return jsonResponse({ ok: true });
    }

    // -----------------------------------------------------------------------
    // SHOP ADMIN / OWNER / SUPER ADMIN: Reset staff password
    // -----------------------------------------------------------------------
    if (action === 'reset_staff_password') {
      const staffId = String(payload.staffId ?? '');
      const newPassword = String(payload.newPassword ?? '');
      if (newPassword.length < 6) {
        return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400);
      }
      const { data: target } = await supabaseAdmin
        .from('staff_accounts')
        .select('id, auth_user_id, shop_id, role')
        .eq('id', staffId)
        .maybeSingle();

      if (!target) return jsonResponse({ error: 'Staff member not found.' }, 404);
      if (caller.role !== 'super_admin') {
        if (!['shop_admin', 'shop_owner'].includes(caller.role) || caller.shop_id !== target.shop_id) {
          return jsonResponse({ error: 'Permission denied.' }, 403);
        }
      }
      const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
        password: newPassword,
      });
      if (pwErr) return jsonResponse({ error: pwErr.message }, 400);
      return jsonResponse({ ok: true });
    }

    // -----------------------------------------------------------------------
    // SUPER ADMIN: Delete entire shop + all cascaded data + auth users
    // -----------------------------------------------------------------------
    if (action === 'delete_shop') {
      if (caller.role !== 'super_admin') {
        return jsonResponse({ error: 'Only Super Admin can delete shops.' }, 403);
      }
      const targetShopId = String(payload.shopId ?? '').trim();
      if (!targetShopId) {
        return jsonResponse({ error: 'shopId is required.' }, 400);
      }

      const { data: shopStaff } = await supabaseAdmin
        .from('staff_accounts')
        .select('id, auth_user_id')
        .eq('shop_id', targetShopId);

      // Clean up selfie files in storage under <shopId>/
      const { data: attRows } = await supabaseAdmin
        .from('attendance_logs')
        .select('selfie_path')
        .eq('shop_id', targetShopId)
        .not('selfie_path', 'is', null);

      const paths = (attRows || [])
        .map((r) => r.selfie_path)
        .filter((p): p is string => Boolean(p));
      if (paths.length > 0) {
        await supabaseAdmin.storage.from('attendance-selfies').remove(paths);
      }

      const { error: delShopErr } = await supabaseAdmin
        .from('shops')
        .delete()
        .eq('id', targetShopId);
      if (delShopErr) {
        return jsonResponse({ error: delShopErr.message }, 400);
      }

      for (const st of shopStaff || []) {
        if (st.auth_user_id) {
          await supabaseAdmin.auth.admin.deleteUser(st.auth_user_id);
        }
      }

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse({ error: message }, 500);
  }
});
