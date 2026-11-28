begin;
set local lock_timeout='5s';

-- Return/request families use eBay's exact case links, not buyer or order
-- grouping. Index the JSON link so each family check need not unpack every
-- escalated case's provider payload.
create index if not exists customer_issue_case_return_link_idx
 on public.ebay_return_cases ((raw_payload#>>'{ebayDetail,returnId}'))
 where source_lane='case';

do $$
declare definition text;old_rows text;new_rows text;
begin
 definition:=pg_get_functiondef('public.list_customer_issues(text,text,text,integer,integer,text,text,uuid,text,text,text)'::regprocedure);
 old_rows:='jsonb_agg(to_jsonb(p)-''focus_position'' order by focus_position)';
 new_rows:='jsonb_agg((to_jsonb(p)-''focus_position'') || jsonb_build_object(''provider_outcome'',public.customer_issue_outcome_summary(p.id)) order by focus_position)';
 if strpos(definition,'public.customer_issue_outcome_summary(c.id) provider_outcome,')=0 or strpos(definition,old_rows)=0
  or strpos(pg_get_functiondef('public.customer_issue_requires_action(jsonb)'::regprocedure),'provider_outcome')>0
  or strpos(pg_get_functiondef('public.customer_issue_dispute_state(jsonb)'::regprocedure),'provider_outcome')>0 then
  raise exception 'Review the queue outcome dependencies before optimizing';end if;
 -- Counts, filters and sorting use the existing provider status fields.
 -- Fetch the richer appeal/outcome card only for the visible page, not every
 -- historical case included in the counters.
 definition:=replace(definition,'public.customer_issue_outcome_summary(c.id) provider_outcome,','');
 execute replace(definition,old_rows,new_rows);

 definition:=pg_get_functiondef('public.customer_issue_history_preview()'::regprocedure);
 if strpos(definition,'checked as (')=0 then raise exception 'Unexpected History preview definition';end if;
 -- Every reason is reused by several totals and by the per-case action. Keep
 -- one evaluation per active case while retaining all current eligibility rules.
 execute replace(definition,'checked as (','checked as materialized (');
end$$;

notify pgrst,'reload schema';
commit;
