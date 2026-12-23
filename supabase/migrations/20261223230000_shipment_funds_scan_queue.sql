-- Read queue membership independently of payment records and packing completion.
-- No order, package, tracker or proof of fulfillment is created by this report.
create or replace function public.shipment_funds_scan_queue(_platform text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' set statement_timeout='12s' as $$
begin
 if not exists (select 1 from public.employees where user_id=auth.uid() and active and lower(role)='admin') then
  raise exception 'Active admin access required' using errcode='42501';
 end if;
 if _platform is null or _platform not in ('all','ebay','tiktok','whatnot') then
  raise exception 'Unknown marketplace';
 end if;
 return (
  with scanned as materialized (
   select p.id, p.tracking_number, p.review_reason,
          (p.delivered_at is not null or p.marketplace_delivered) as delivered
   from public.shipment_watch_packages p
   where p.stopped_at is null and p.accepted_at <= statement_timestamp()
  ), linked as materialized (
   select distinct i.package_id,i.platform,i.order_id,i.order_number,i.buyer,i.label_refs
   from public.shipment_watch_items i join scanned p on p.id=i.package_id
   where _platform='all' or i.platform=_platform
  ), shared as materialized (
   -- A forgotten close leaves no watch item. Require the *same saved label*,
   -- owner, marketplace and full code. Never join on username alone.
   select distinct p.id package_id,z.platform,z.order_number,z.line_id
   from scanned p join linked i on i.package_id=p.id
   join public.shipping_label_scan_index z on z.platform=i.platform
    and z.tracking=p.tracking_number and z.buyer=i.buyer and i.label_refs ? z.label_ref
   where p.review_reason is null and z.label_ref<>''
    and not exists(select 1 from public.shipment_watch_packages other
      where other.tracking_number=p.tracking_number and other.id<>p.id and other.stopped_at is null)
  ), wanted as materialized (
   select platform,order_number from linked
   union select platform,order_number from shared
  ), queue as (
   -- Check every order line, including lines without a watch item.
   select 'ebay'::text platform,o.id::text order_id,o.order_number,o.buyer_username buyer,
    l.id::text line_id,l.line_status in ('pending','partially_fulfilled') is_open
   from wanted w join public.ebay_orders o on w.platform='ebay' and o.order_number=w.order_number
   join public.ebay_order_lines l on l.order_id=o.id
   where _platform in ('all','ebay')
   union all
   -- Same completion, marketplace-only shipment, reversal and cancellation
   -- rules as TikTokOrderQueue.pendingGroups.
   select 'tiktok',o.id::text,o.order_number,o.buyer_username,l.id::text,
    l.fulfilled_at is null and l.cancelled_at is null and o.stage not in ('completed','dispatched')
    and o.marketplace_status not in ('Canceled','Cancelled') and coalesce(o.cancel_return,'')=''
    and not exists(select 1 from public.tiktok_order_cancellations c where c.order_id=o.id and c.pending)
    and (o.reopened_at is not null or o.marketplace_status not in ('Shipped','Completed')
      or bool_or(l.fulfilled_at is not null or a.quantity>a.consumed_quantity) over(partition by o.id) is true)
   from wanted w join public.tiktok_orders o on w.platform='tiktok' and o.order_number=w.order_number
   join public.tiktok_order_lines l on l.order_id=o.id
   left join public.tiktok_inventory_attachments a on a.line_id=l.id
   where _platform in ('all','tiktok')
   union all
   -- Match the Pending view in whatnot_queue_lines without loading photo counts.
   select 'whatnot',o.id,o.id,o.username,l.id,
    public.whatnot_line_scope(l,o)='pending' or (o.status='completed' and l.work_state='pending')
   from wanted w join public.whatnot_orders o on w.platform='whatnot' and o.id=w.order_number
   join public.whatnot_order_lines l on l.order_id=o.id
   where _platform in ('all','whatnot')
  ), status as materialized (
   select platform,order_id,order_number,buyer,bool_or(is_open) is_open,
    array_agg(line_id) filter(where is_open) open_lines
   from queue group by platform,order_id,order_number,buyer
  ), evidence as (
   select i.platform,i.order_id,i.package_id,false as shared_label
   from linked i join scanned p on p.id=i.package_id
   join status q on q.platform=i.platform and q.order_id=i.order_id and q.order_number=i.order_number
   where not p.delivered or q.is_open
   union all
   select q.platform,q.order_id,s.package_id,true
   from shared s join status q on q.platform=s.platform and q.order_number=s.order_number
     and s.line_id=any(q.open_lines)
  ), matches as (
   select platform,order_id,package_id,bool_and(shared_label) shared_label
   from evidence group by platform,order_id,package_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('platform',q.platform,'order_id',q.order_id,
    'order_number',q.order_number,'buyer',q.buyer,'is_open',q.is_open,
    'package_id',m.package_id,'shared_label',m.shared_label)),'[]'::jsonb)
  from matches m join status q using(platform,order_id)
 );
end$$;
revoke all on function public.shipment_funds_scan_queue(text) from public,anon,authenticated;
grant execute on function public.shipment_funds_scan_queue(text) to authenticated;
notify pgrst,'reload schema';
