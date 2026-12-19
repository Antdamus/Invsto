begin;

-- Trading order line references (listing-transaction) survive checkout.
-- These records are deliberately outside the packing, inventory and sales tables.
create table public.ebay_payment_review_items (
  ref text primary key check (ref ~ '^[0-9]{6,20}-[0-9]{1,20}$'),
  item_number text generated always as (split_part(ref,'-',1)) stored,
  unpaid_order text not null, buyer text not null, title text not null, sku text,
  quantity integer not null check(quantity>0), sold_at timestamptz not null,
  amount numeric, currency text, last_seen timestamptz not null,
  tagged boolean not null default false, tagged_by uuid, tagged_at timestamptz,
  paid_line_id uuid unique references public.ebay_order_lines(id) on delete set null,
  paid_order text, paid_at timestamptz, next_check timestamptz not null default now(),
  ticket uuid, ticket_until timestamptz
);
create table public.ebay_payment_review_entries (
  id uuid primary key, ref text not null references public.ebay_payment_review_items(ref),
  author uuid not null, email text not null, created_at timestamptz not null default now(),
  note text, media_path text unique, mime text, receipt_url text,
  transferred_at timestamptz, check(note is not null or media_path is not null)
);
create index payment_review_entries_ref on public.ebay_payment_review_entries(ref,created_at);
alter table public.ebay_payment_review_items enable row level security;
alter table public.ebay_payment_review_entries enable row level security;
revoke all on public.ebay_payment_review_items,public.ebay_payment_review_entries from public,anon,authenticated;
grant select,insert,update on public.ebay_payment_review_items to service_role;

create function public.payment_reviews(_refs text[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff only' using errcode='42501'; end if;
 return coalesce((
   select jsonb_agg((to_jsonb(p)-'ticket'-'ticket_until'-'next_check'-'tagged_by') || jsonb_build_object(
     'event_id',(select min(a.event_id) from public.ebay_live_attempts a
        where a.listing_id=p.item_number having count(distinct a.event_id)=1),
     'entries',coalesce((select jsonb_agg(to_jsonb(e)-'author' order by e.created_at,e.id)
       from public.ebay_payment_review_entries e where e.ref=p.ref),'[]'::jsonb)
   ) order by p.sold_at,p.ref)
   from public.ebay_payment_review_items p where p.ref=any(_refs) or p.tagged
 ),'[]'::jsonb);
end$$;

create function public.save_payment_review(_ref text, _tagged boolean default null,
 _id uuid default null, _note text default null, _media_path text default null, _receipt_url text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
 p public.ebay_payment_review_items; actor uuid:=auth.uid(); mail text:=coalesce(auth.jwt()->>'email','Staff');
 message text:=nullif(btrim(_note),''); media_type text;
begin
 if actor is null or not coalesce(public.can_manage_inventory(),false) then raise exception 'Inventory staff only' using errcode='42501'; end if;
 select * into strict p from public.ebay_payment_review_items where ref=_ref for update;
 if _tagged is not null then
   update public.ebay_payment_review_items set tagged=_tagged,tagged_by=actor,tagged_at=now() where ref=_ref;
   return;
 end if;
 if exists(select from public.ebay_payment_review_entries where id=_id and ref=_ref and author=actor) then return; end if;
 if p.paid_line_id is not null then raise exception 'Already paid. Add new evidence in Awaiting shipment.'; end if;
 if _id is null or length(message)>4000 or num_nonnulls(message,_media_path)<>1 then raise exception 'Add a note or receipt.'; end if;
 if _media_path is not null then
   if _media_path !~ ('^payment-reviews/'||_ref||'/'||actor||'/'||_id||'[.](png|jpg|webp|mp4|mov|webm)$') then raise exception 'Invalid receipt path'; end if;
   select metadata->>'mimetype' into media_type from storage.objects
    where bucket_id='order-evidence-photos' and name=_media_path and owner_id=actor::text;
   if media_type is null or media_type not in ('image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm') then
     raise exception 'Receipt file missing or unsupported';
   end if;
 end if;
 if _receipt_url is not null and (_receipt_url !~ '^https://(www[.])?ebay[.]com/ebaylive/events/[A-Za-z0-9_-]+' or
   _receipt_url !~ ('[?&]selectedItemId='||p.item_number||'(&|$)')) then raise exception 'Wrong receipt item'; end if;
 insert into public.ebay_payment_review_entries(id,ref,author,email,note,media_path,mime,receipt_url)
 values(_id,_ref,actor,mail,message,_media_path,media_type,_receipt_url);
end$$;

-- Called only for exact Trading references returned by eBay on the completed
-- order. Never guess from buyer, amount, sale time, or a listing alone.
create function public.link_paid_payment_review(_ref text,_order text,_paid_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 p public.ebay_payment_review_items; e public.ebay_payment_review_entries;
 l public.ebay_order_lines; o public.ebay_orders; t uuid; attachments jsonb;
 ids uuid[]; message text; photo boolean;
begin
 select * into p from public.ebay_payment_review_items where ref=_ref for update;
 if not found or p.paid_line_id is not null or _order !~ '^[0-9]{2}-[0-9]{5}-[0-9]{5}$' then return false; end if;
 select * into o from public.ebay_orders where order_number=_order;
 if not found or coalesce(o.raw_payload->>'orderPaymentStatus',o.raw_payload#>>'{order,orderPaymentStatus}','')<>'PAID'
   or o.status in ('cancelled','canceled','refunded') then return false; end if;
 select array_agg(id) into ids from public.ebay_order_lines where order_id=o.id and item_number=p.item_number;
 if coalesce(cardinality(ids),0)<>1 then return false; end if;
 select * into strict l from public.ebay_order_lines where id=ids[1];
 if l.quantity is distinct from p.quantity or l.line_status in ('cancelled','canceled','skipped') then return false; end if;

 -- Use the same hidden, resolved note container as add_pending_order_line_note,
 -- preserving the original author's identity even when the worker runs later.
 for e in select * from public.ebay_payment_review_entries where ref=p.ref and transferred_at is null order by created_at,id for update loop
   photo:=e.mime like 'image/%';
   attachments:='[]'::jsonb;
   message:=e.note;
   if e.media_path is not null then
     message:=case when photo then 'Video receipt screenshot uploaded for eBay item ' else 'Video evidence added manually for eBay item ' end||p.item_number||'.';
     attachments:=jsonb_build_array(jsonb_build_object(
       'bucket','order-evidence-photos','path',e.media_path,'mime_type',e.mime,
       'media_type',case when photo then 'image' else 'video' end,
       'label',case when photo then 'Video receipt - ' else 'Item evidence video - ' end||p.item_number,
       'source_path',case when photo then coalesce(e.receipt_url,'manual-video-receipt-screenshot') else 'manual-paste' end,
       'created_at',e.created_at,'signed_by_email',e.email,'order_line_ids',ids,'attachment_scope','line',
       'metadata',jsonb_build_object('source',case when photo then 'manual_video_receipt_screenshot' else 'standalone_order_evidence' end,
         'itemNumber',p.item_number,'selectedItemId',p.item_number,'orderNumber',o.order_number,
         'videoReceiptUrl',case when photo then e.receipt_url end,'itemTitle',l.item_title,'paymentRef',p.ref)));
   end if;
   if t is null then
     insert into public.ebay_order_tasks(order_id,order_line_ids,task_type,title,question,status,priority,latest_note,
       latest_photo_count,resolved_at,resolved_by,resolved_by_email,created_by,created_by_email,metadata,created_at)
     values(o.id,ids,'coordination','Order line notes - '||_order,'Pending payment history','resolved','low',message,
       0,now(),e.author,e.email,e.author,e.email,jsonb_build_object('source','pending_order_line_note','hidden_from_task_board',true,
       'created_from','pending_payment','item_number',p.item_number,'order_number',_order,'paymentRef',p.ref),e.created_at)
     returning id into t;
   end if;
   insert into public.ebay_order_task_events(task_id,order_id,action,old_status,new_status,notes,photo_attachments,
     signed_by,signed_by_email,created_at,payload)
   values(t,o.id,'commented','resolved','resolved',message,attachments,e.author,e.email,e.created_at,
     jsonb_build_object('source','pending_order_line_note','order_line_id',l.id,'order_line_ids',ids,
       'order_number',_order,'item_number',p.item_number,'paymentReviewEntry',e.id,'paymentRef',p.ref));
   update public.ebay_order_tasks set latest_note=message,latest_photo_count=latest_photo_count+jsonb_array_length(attachments),
     updated_at=now() where id=t;
   update public.ebay_payment_review_entries set transferred_at=now() where id=e.id;
 end loop;
 update public.ebay_payment_review_items set paid_line_id=l.id,paid_order=_order,paid_at=coalesce(_paid_at,o.paid_on_date),
   ticket=null,ticket_until=null where ref=p.ref;
 return true;
end$$;

-- Check only annotated or tagged listings that have a possible paid line.
-- This worker does not run the unpaid-order listing or change any order status.
create function public.dispatch_payment_reviews() returns void language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid();
begin
 with candidates as (
   select p.ref from public.ebay_payment_review_items p
   where p.paid_line_id is null and p.next_check<=now()
     and (p.tagged or exists(select from public.ebay_payment_review_entries e where e.ref=p.ref))
     and exists(select from public.ebay_order_lines l join public.ebay_orders o on l.order_id=o.id
       where l.item_number=p.item_number and coalesce(o.raw_payload->>'orderPaymentStatus',o.raw_payload#>>'{order,orderPaymentStatus}')='PAID')
   order by p.next_check limit 20 for update of p skip locked
 )
 update public.ebay_payment_review_items p set ticket=token,ticket_until=now()+interval '2 minutes',next_check=now()+interval '5 minutes'
 from candidates c where p.ref=c.ref;
 if not found then return; end if;
 perform net.http_post(url:='https://byhytmarmigalvawkedi.supabase.co/functions/v1/ebay-pending-payment',
   headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('paymentTicket',token),timeout_milliseconds:=60000);
end$$;

create function public.claim_payment_reviews(_ticket uuid) returns setof text language sql security definer set search_path='' as $$
 update public.ebay_payment_review_items set ticket=null,ticket_until=null
 where ticket=_ticket and ticket_until>now() and paid_line_id is null returning ref;
$$;

revoke all on function public.payment_reviews(text[]),public.save_payment_review(text,boolean,uuid,text,text,text),
 public.dispatch_payment_reviews(),public.claim_payment_reviews(uuid),public.link_paid_payment_review(text,text,timestamptz)
 from public,anon,authenticated;
grant execute on function public.payment_reviews(text[]),public.save_payment_review(text,boolean,uuid,text,text,text) to authenticated;
grant execute on function public.claim_payment_reviews(uuid),public.link_paid_payment_review(text,text,timestamptz) to service_role;
select cron.schedule('invsto-payment-receipts','*/2 * * * *','select public.dispatch_payment_reviews();');
notify pgrst,'reload schema';
commit;
