-- Inbound drop-off is separate from shipping a repaired or exchanged item back.
begin;
set local lock_timeout='3s';

alter table public.repair_cases
  drop constraint repair_cases_label_source_check,
  drop constraint repair_cases_shipping_payer_check,
  drop constraint repair_cases_match_kind_check,
  drop constraint repair_cases_check,
  add constraint repair_return_method check (
    (label_source='in_person' and shipping_payer='not_applicable'
      and label_path is null and tracking is null and carrier=''
      and (received_at is null or match_kind is not distinct from 'in_person'))
    or (label_source in ('store','customer') and shipping_payer in ('customer','store','store_later','undecided')
      and (tracking is not null or label_source='customer'))
  ),
  add constraint repair_receipt_method check (
    match_kind in ('full','carrier_barcode','unique_partial','different','unlisted')
    or (match_kind='in_person' and received_at is not null and received_by is not null
      and scanned_code is null and received_tracking is null)
  );

-- Private intake handler. The public save_repair_case entry point still checks
-- permissions, request replay, outbound labels and completed work.
create or replace function public.save_repair_intake(_request_id uuid, _action text, _details jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  staff uuid:=auth.uid();
  staff_name text;
  c public.repair_cases;
  prev public.repair_case_events;
  snap jsonb;
  scan jsonb;
  method text;
  note text:=btrim(coalesce(_details->>'note',''));
  line uuid;
  qty integer;
  source text;
  payer text;
  tracking_no text;
  file_path text;
begin
  if not public.can_access_customer_followups() then raise exception 'Active inventory staff access required' using errcode='42501'; end if;
  if _request_id is null or _action is null or _action not in ('create','edit','receive','close','cancel')
    or jsonb_typeof(_details) is distinct from 'object' or length(_details::text)>12000 then
    raise exception 'Invalid service request.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('public.repair_cases',0));
  select * into prev from public.repair_case_events where actor=staff and request_id=_request_id;
  if found then
    if prev.action<>_action or prev.details<>_details then raise exception 'This request was already saved. Refresh before editing.'; end if;
    return (select to_jsonb(r) from public.repair_cases r where r.id=prev.case_id);
  end if;
  select coalesce(nullif(display_name,''),email,'Staff') into staff_name from public.employees where user_id=staff and active limit 1;
  if _action='create' then
    line:=(_details->>'line_id')::uuid;
    perform 1 from public.ebay_order_lines where id=line for share;
    snap:=public.repair_order_item(line);
    if exists(select 1 from public.repair_cases where line_id=line and ended_at is null) then
      raise exception 'This item already has an open case. Refresh to view it.';
    end if;
  else
    select * into c from public.repair_cases where id=(_details->>'id')::uuid for update;
    if not found or c.revision is distinct from (_details->>'revision')::int or c.ended_at is not null then
      raise exception 'This case has changed. Refresh and check its current status.';
    end if;
    snap:=c.order_snapshot;
  end if;

  if _details @> '{"check_in_now":true}' and
    (_action <> 'create' or (_details->>'label_source') is distinct from 'in_person') then
    raise exception 'Confirm a drop-off only when opening an in-person case.';
  end if;
  if _action in ('create','edit') then
    qty:=(_details->>'quantity')::int;
    source:=_details->>'label_source';
    payer:=_details->>'shipping_payer';
    tracking_no:=public.shipping_scan_tracking(public.customer_return_tracking_number(public.shipping_scan_clean(_details->>'tracking')));
    file_path:=nullif(_details->>'label_path','');
    if qty is null or qty<1 or qty>(snap->>'shipped_quantity')::int then raise exception 'Check the shipped quantity.'; end if;
    if source='in_person' then
      if payer is distinct from 'not_applicable' or file_path is not null
        or nullif(btrim(_details->>'tracking'),'') is not null or nullif(btrim(_details->>'carrier'),'') is not null then
        raise exception 'An in-person return cannot include a shipping label, tracking, carrier or shipping cost.';
      end if;
    elsif coalesce(source,'') not in ('store','customer') or coalesce(payer,'') not in ('customer','store','store_later','undecided') then
      raise exception 'Choose the label supplier and payer.';
    end if;
    if coalesce(_details->>'kind','') not in ('repair','exchange')
      or length(btrim(coalesce(_details->>'instructions',''))) not between 1 and 2000 then
      raise exception 'Choose the service and describe the work.';
    end if;
    if (tracking_no is null and (source='store' or file_path is not null or coalesce(btrim(_details->>'tracking'),'')<>''))
      or tracking_no !~ '[0-9]' or tracking_no ~ '^([A-Z0-9])\1+$' then raise exception 'Enter a valid return tracking number.'; end if;
    if file_path is not null and file_path is distinct from c.label_path and (
      split_part(file_path,'/',1)<>staff::text or split_part(file_path,'/',2)<>_request_id::text
      or not exists (select 1 from storage.objects where bucket_id='repair-return-labels' and name=file_path)
    ) then raise exception 'The uploaded return label is missing. Choose the file again.'; end if;
    if _action='edit' and (
      (c.tracking is not null and c.tracking is distinct from tracking_no)
      or (c.label_path is not null and c.label_path is distinct from file_path)
      or (c.received_at is not null and (c.tracking,c.label_path,c.label_source,c.quantity) is distinct from (tracking_no,file_path,source,qty))
    ) then raise exception 'Keep the original label. Scan a different label at check-in if needed.'; end if;
    if tracking_no=public.shipping_scan_tracking(snap->>'outbound_tracking') or
      exists (select 1 from public.shipping_label_scan_index where tracking=tracking_no) then
      raise exception 'This is an outbound shipping label. Use the return label on the incoming package.';
    end if;
    if exists (select 1 from public.repair_cases r where r.status<>'cancelled' and r.id is distinct from c.id
      and tracking_no in (r.tracking,r.received_tracking)
      and (r.ended_at is not null or
        coalesce(nullif(lower(r.order_snapshot->>'buyer_username'),''),r.order_snapshot->>'order_id') is distinct from
        coalesce(nullif(lower(snap->>'buyer_username'),''),snap->>'order_id'))) then
      raise exception 'This return tracking belongs to a different buyer or a finished case.';
    end if;
    if _action='create' then
      insert into public.repair_cases(line_id,order_snapshot,kind,quantity,instructions,label_source,shipping_payer,label_path,tracking,carrier,created_by)
        values (line,snap,_details->>'kind',qty,btrim(_details->>'instructions'),source,payer,file_path,tracking_no,
          btrim(coalesce(_details->>'carrier','')),staff) returning * into c;
    else
      update public.repair_cases set kind=_details->>'kind', quantity=qty, instructions=btrim(_details->>'instructions'),
        label_source=source,shipping_payer=payer,label_path=file_path,tracking=tracking_no,carrier=btrim(coalesce(_details->>'carrier','')),
        revision=revision+1 where id=c.id returning * into c;
    end if;
  elsif _action='receive' then
    if c.status<>'awaiting_delivery' then raise exception 'This case is already checked in.'; end if;
    if _details->>'verified_method'='in_person' then
      if not (_details @> '{"confirmed_dropoff":true}') or nullif(btrim(_details->>'scan'),'') is not null
        or nullif(btrim(_details->>'verified_tracking'),'') is not null then
        raise exception 'Confirm the item was handed over in person without a scan.';
      end if;
      -- Retain any originally planned label. The actual handoff has no barcode.
      method:='in_person';
    else
      if c.label_source='in_person' then raise exception 'Change the return method before scanning a shipped item.'; end if;
      scan:=public.match_repair_scan(_details->>'scan');
      method:=scan->>'match_kind';
      if method='unlisted' then
        if not (_details @> '{"confirm_different":true}') or length(note) not between 1 and 500 then
          raise exception 'Verify the buyer and item, then explain the new tracking number.';
        end if;
        if scan->>'tracking'=public.shipping_scan_tracking(snap->>'outbound_tracking') or
          exists (select 1 from public.shipping_label_scan_index where tracking=scan->>'tracking') then
          raise exception 'This is an outbound shipping label. Check the incoming package.';
        end if;
        if c.tracking is not null then method:='different'; end if;
      elsif not ((scan->'case_ids') ? c.id::text) then
        raise exception 'This label belongs to another case. Check the buyer and item.';
      end if;
      if (scan->>'tracking') is distinct from (_details->>'verified_tracking')
        or (scan->>'match_kind') is distinct from (_details->>'verified_method') then
        raise exception 'The tracking match has changed. Scan the package again.';
      end if;
    end if;
    update public.repair_cases set status='in_store',received_at=clock_timestamp(),received_by=staff,
      scanned_code=scan->>'code',received_tracking=scan->>'tracking',match_kind=method,receipt_note=note,
      revision=revision+1 where id=c.id returning * into c;
  else
    if (_action='cancel' and c.status<>'awaiting_delivery') or (_action='close' and c.status<>'in_store') then
      raise exception 'Check the case status before finishing.';
    end if;
    if length(note) not between 1 and 1000 then raise exception 'Enter a reason or outcome.'; end if;
    update public.repair_cases set status=case when _action='cancel' then 'cancelled' else 'closed' end,
      outcome=note,ended_at=clock_timestamp(),revision=revision+1 where id=c.id returning * into c;
  end if;
  insert into public.repair_case_events(case_id,revision,action,actor,actor_name,request_id,details)
    values(c.id,c.revision,_action,staff,staff_name,_request_id,_details);
  -- One transaction and two audit entries for an item already in hand.
  -- The caller's original request ID still replays the complete result.
  if _action='create' and _details @> '{"check_in_now":true}' then
    return public.save_repair_intake(gen_random_uuid(),'receive',jsonb_build_object(
      'id',c.id,'revision',c.revision,'verified_method','in_person','confirmed_dropoff',true));
  end if;
  return to_jsonb(c);
end $$;

revoke all on function public.save_repair_intake(uuid,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
