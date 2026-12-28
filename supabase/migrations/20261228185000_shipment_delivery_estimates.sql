begin;
-- Keep delivery windows and open hold estimates on the same order snapshot as
-- the scan summary. Only return dates, never the full fulfillment/payment data.
do $patch$
declare
  f text := pg_get_functiondef('public.shipment_funds_worklist(text)'::regprocedure);
  ebay_fields constant text := 'ci.changed,ci.n,a.order_number is not null) revision';
  other_fields constant text := 'jsonb_build_array(tt.updated_at,wn.source_updated_at,refund.changed,settled.checked,refund.unresolved) revision';
begin
  if strpos(f,'Active admin access required')=0 or strpos(f,ebay_fields)=0
     or strpos(f,other_fields)=0 or strpos(f,'p.last_movement_at,p.movement_checked_at')=0 then
    raise exception 'Unexpected shipment funds worklist';
  end if;
  if strpos(f,'delivery_windows')=0 then
    f := replace(f,'p.last_movement_at,p.movement_checked_at',
      'p.last_movement_at,p.movement_checked_at,p.estimated_delivery_date,p.eta_checked_at');
    f := replace(f,ebay_fields,ebay_fields||$fields$,
     (select jsonb_agg(jsonb_build_array(d->>'minEstimatedDeliveryDate',d->>'maxEstimatedDeliveryDate'))
      from jsonb_path_query(e.raw_payload,'$.order.fulfillmentStartInstructions[*]') d) delivery_windows,
     (select jsonb_agg(h->>'expectedReleaseDate')
      from jsonb_path_query(e.raw_payload,'$.order.paymentSummary.payments[*].paymentHolds[*] ? (@.holdState == "HELD")') h) release_estimates$fields$);
    execute replace(f,other_fields,other_fields||', null::jsonb delivery_windows, null::jsonb release_estimates');
  end if;
end $patch$;
notify pgrst,'reload schema';
commit;
