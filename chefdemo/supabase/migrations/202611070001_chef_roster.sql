begin;
-- Chef roster for the FCS CRM: every registered chef with a live status.
-- Read only, server key only (GET /api/integrations/chefs); never exposed to
-- signed-in members.
--
-- Status, in order: pending / rejected (approval) -> booked -> offline -> available.
-- Booked (the same holds as chef_busy, limited to work not yet over):
--   * a won bid on an awarded order (deposit pending) that has not ended, or
--   * a booking that is upcoming and has not ended, or is in progress (even
--     past its scheduled end, while the service runs over).
-- "current" is the booked engagement that starts first.
create function public.chef_roster() returns jsonb language sql stable security definer set search_path = '' as $$
  with engagements as (
    select b.chef_id, 'awarded_bid' kind, o.code, o.service, o.customer, o.region, o.location,
      o.scheduled_start, o.scheduled_end, b.amount
    from public.bids b join public.orders o on o.id = b.order_id
    where b.status = 'won' and o.status = 'awarded' and o.scheduled_end > now()
    union all
    select k.chef_id, 'booking', k.code, k.service, k.customer, k.region, k.location,
      k.scheduled_start, k.scheduled_end, k.base_amount
    from public.bookings k
    where k.status = 'in_progress' or (k.status = 'upcoming' and k.scheduled_end > now())
  ), roster as (
    select p.*, u.created_at registered_at, cur.job,
      (select count(*) from public.bids b join public.orders o on o.id = b.order_id
        where b.chef_id = p.id and b.status = 'active' and o.status = 'open') open_bids
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join lateral (
      select jsonb_build_object('kind', e.kind, 'code', e.code, 'service', e.service, 'customer', e.customer,
        'region', e.region, 'location', e.location, 'scheduled_start', e.scheduled_start,
        'scheduled_end', e.scheduled_end, 'amount', e.amount) job
      from engagements e where e.chef_id = p.id order by e.scheduled_start, e.code limit 1
    ) cur on true
    where p.role = 'chef'
  )
  select jsonb_build_object('generated_at', now(), 'chefs', coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'name', r.name, 'phone', r.phone, 'email', r.email, 'chef_type', r.chef_type,
      'cuisine', r.cuisine, 'experience', r.experience, 'region', r.region, 'location', r.location,
      'online', r.online, 'approval_status', r.approval_status, 'registered_at', r.registered_at,
      'status', case when r.approval_status <> 'approved' then r.approval_status
        when r.job is not null then 'booked' when not r.online then 'offline' else 'available' end,
      'current', case when r.approval_status = 'approved' then r.job end,
      'open_bids', r.open_bids
    ) order by r.name, r.id), '[]'))
  from roster r
$$;

revoke execute on function public.chef_roster() from public, anon, authenticated;
grant execute on function public.chef_roster() to service_role;
commit;
