-- Keep barcode, item ID and bulk-bag identities ahead of every keyword match.
create or replace function public.lookup_pending_checkout_items(_term text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_term text:=lower(btrim(coalesce(_term,''))); v_items jsonb; v_words text[];
begin
 if not public.can_manage_inventory() then raise exception 'Inventory access required' using errcode='42501'; end if;
 if length(v_term) not between 1 and 200 then raise exception 'Enter a barcode or item name' using errcode='22023'; end if;
 -- Search exact identities before descriptions; never silently choose a duplicate barcode.
 select jsonb_agg(to_jsonb(m)) into v_items from (
  select i.id,i.title,i.description,i.barcode,i.sale_price,i.photo_url,i.photos,i.categories,i.weight,
   case when lower(btrim(i.barcode))=v_term or i.id::text=v_term then null
    else (select jsonb_agg(b.id) from public.bulk_batches b where b.item_type_id=i.id and lower(btrim(b.bag_barcode))=v_term) end as checkout_batch_ids
  from public.item_types i where i.deleted_at is null and i.deletion_status='active'
   and (lower(btrim(i.barcode))=v_term or i.id::text=v_term or exists(
    select 1 from public.bulk_batches b where b.item_type_id=i.id and lower(btrim(b.bag_barcode))=v_term))
  order by i.title,i.id limit 25
 ) m;
 if v_items is not null then return jsonb_build_object('exact',true,'items',v_items); end if;

 -- Each word must occur, in any order, including across title and description.
 -- Literal substrings keep characters like % and _ from acting as wildcards.
 v_words := regexp_split_to_array(btrim(v_term, E' \t\n\r'), '[[:space:]]+');
 if v_words[1] = '' then raise exception 'Enter a barcode or item name' using errcode='22023'; end if;
 select jsonb_agg(to_jsonb(m)) into v_items from (
  select i.id,i.title,i.description,i.barcode,i.sale_price,i.photo_url,i.photos,i.categories,i.weight
  from public.item_types i
  where i.deleted_at is null and i.deletion_status='active'
   and not exists (
    select 1 from unnest(v_words) as words(word)
    where strpos(lower(concat_ws(' ',i.title,i.description,i.barcode,array_to_string(i.categories,' '))),word) = 0
   )
  order by (lower(i.title) = v_term) desc nulls last,
    (strpos(lower(i.title),v_term) > 0) desc nulls last, i.title,i.id
  limit 25
 ) m;
 return jsonb_build_object('exact',false,'items',coalesce(v_items,'[]'::jsonb));
end $$;
