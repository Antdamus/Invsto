-- Use the same carrier exceptions for the staff index, detail report,
-- sale credits, exports and 48-hour forecast. A closed buyer case does
-- not erase a carrier's unresolved return-to-sender scan.
set local lock_timeout='5s';
alter function public.shipment_order_checks(jsonb) rename to shipment_marketplace_checks;
revoke all on function public.shipment_marketplace_checks(jsonb) from public,anon,authenticated;
create function public.shipment_order_checks(_orders jsonb)
returns table(key text, issues_checked_at timestamptz, issues jsonb, exclusions jsonb, hold_memos jsonb)
language sql stable set search_path='' as $checks$
 with exceptions as materialized (
   select i.platform,i.order_id,i.order_number,i.buyer,i.label_refs,p.tracking_number,
          case p.carrier_status when 'RETURNED' then 'Carrier return to sender' else 'Carrier reported delivery failure' end reason
   from public.shipment_watch_packages p join public.shipment_watch_items i on i.package_id=p.id
   where p.stopped_at is null and p.carrier_status in ('RETURNED','FAILURE')
 ), shared as (
   select z.platform,z.order_number,e.reason from exceptions e
   join public.shipping_label_scan_index z on z.platform=e.platform and z.buyer=e.buyer
     and z.tracking=e.tracking_number and z.label_ref<>'' and e.label_refs ? z.label_ref
   where z.order_number<>e.order_number
 ), affected as (
   select platform,order_id,reason from exceptions
   union all
   select s.platform,coalesce(e.id::text,t.id::text,s.order_number),s.reason from shared s
   left join public.ebay_orders e on s.platform='ebay' and e.order_number=s.order_number
   left join public.tiktok_orders t on s.platform='tiktok' and t.order_number=s.order_number
 ), flags as (
   select platform||':'||order_id k,jsonb_agg(distinct reason) reasons
   from affected group by platform,order_id
 )
 select c.key,c.issues_checked_at,c.issues,c.exclusions||coalesce(f.reasons,'[]'::jsonb),c.hold_memos
 from public.shipment_marketplace_checks(_orders) c left join flags f on f.k=c.key
$checks$;
revoke all on function public.shipment_order_checks(jsonb) from public,anon,authenticated;

-- Only pending items need the operational warning. Do not expose team
-- notes in the staff package index or treat a reversed close as permission
-- to close the item again.
create function public.shipment_open_order_note(_platform text,_order text)
returns text language sql stable set search_path='' as $note$
 select case when _platform='ebay' then (
   select coalesce(
     (select 'Active hold: '||left(coalesce(nullif(trim(b.reason),''),'Review the packing hold'),180)
       from public.pending_order_work_blockers b join public.pending_order_work_blocker_lines bl on b.id=bl.blocker_id
       join public.ebay_order_lines l on l.id=bl.order_line_id
       where l.order_id::text=_order and l.line_status in ('pending','partially_fulfilled')
         and b.released_at is null order by b.created_at desc limit 1),
     (select 'Reopened: '||left(coalesce(nullif(trim(r.notes),''),'Review the reversal before closing'),180)
       from public.ebay_order_revert_events r join public.ebay_order_lines l on l.id=any(r.order_line_ids)
       where l.order_id::text=_order and l.line_status in ('pending','partially_fulfilled')
       order by r.created_at desc limit 1)
   )
 ) end
$note$;
revoke all on function public.shipment_open_order_note(text,text) from public,anon,authenticated;

-- Distinguish a saved label from a packed order on mixed and split packages.
-- Both report paths retain their original permission and marketplace checks.
create function public.shipment_label_order_keys(_package uuid)
returns jsonb language sql stable set search_path='' as $links$
 select jsonb_agg(i.platform||':'||i.order_id)
 from public.shipment_watch_items i where i.package_id=_package and i.label_only
$links$;
revoke all on function public.shipment_label_order_keys(uuid) from public,anon,authenticated;
do $patch$
declare f text;
begin
 f:=pg_get_functiondef('public.shipment_funds_scan_queue(text)'::regprocedure);
 if strpos(f,'and p.accepted_at <= statement_timestamp()')=0 or strpos(f,'''shared_label'',m.shared_label')=0
    or strpos(f,'Active admin access required')=0 then raise exception 'Unexpected scan queue';end if;
 f:=replace(f,'and p.accepted_at <= statement_timestamp()',
   'and (p.accepted_at <= statement_timestamp() or (p.source=''saved_label'' and (p.marketplace_delivered or p.delivered_at<=statement_timestamp())))');
 f:=replace(f,'''shared_label'',m.shared_label',$note$'shared_label',m.shared_label,
    'packing_note',case when q.is_open then public.shipment_open_order_note(q.platform,q.order_id) end$note$);
 execute f;
 f:=pg_get_functiondef('public.shipment_funds_worklist(text)'::regprocedure);
 if strpos(f,'public.shipment_watch_state(p) state,o.orders')=0 or strpos(f,'Active admin access required')=0 then
   raise exception 'Unexpected shipment worklist';
 end if;
 execute replace(f,'public.shipment_watch_state(p) state,o.orders',
    'public.shipment_watch_state(p) state,o.orders,public.shipment_label_order_keys(p.id) label_orders');
 f:=pg_get_functiondef('public.shipment_watch_index(text,text,text)'::regprocedure);
 if strpos(f,'p.marketplace_delivered,p.stopped_at,public.shipment_watch_state(p) state')=0 or strpos(f,'public.shipment_order_checks(')=0 then
   raise exception 'Unexpected shipment watch index';
 end if;
 execute replace(f,'p.marketplace_delivered,p.stopped_at,public.shipment_watch_state(p) state',
    'p.marketplace_delivered,p.stopped_at,public.shipment_watch_state(p) state,public.shipment_label_order_keys(p.id) label_orders');
end $patch$;
notify pgrst,'reload schema';
