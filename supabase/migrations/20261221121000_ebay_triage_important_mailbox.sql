begin;
set local lock_timeout='3s';

-- Extend the deployed canonical query in place, as in the bulk task count
-- migration. Keep search, folders, date scoping and pagination in one query.
do $migration$
declare
  signature regprocedure:='public.get_ebay_canonical_mailbox_v2(integer,integer,text,text[],jsonb,jsonb)'::regprocedure;
  definition text:=pg_get_functiondef(signature);
  change record;
begin
  for change in select * from (values
    ('left join mailbox_task_counts task_stats', $new$
    left join public.ebay_triage_state triage on triage.conversation_id=c.id
    left join mailbox_task_counts task_stats$new$),
    ('count(*) as message_row_count,', $new$count(*) as message_row_count,
        count(*) filter(where m.direction<>'outbound' and not coalesce(mr.is_read,false)) as unread_messages,
        max(m.created_at_ebay) filter(where m.is_automated_ack) as last_ack,
        max(coalesce(m.created_at_ebay,m.created_at)) filter(where m.direction='outbound' and not m.is_automated_ack) as last_staff_reply,$new$),
    ($old$filter (where nullif(m.message_body_preview, '') is not null)$old$,
     $new$filter (where not m.is_automated_ack and nullif(m.message_body_preview, '') is not null)$new$),
    ('coalesce(message_stats.team_is_read,false) as team_is_read,', $new$coalesce(message_stats.team_is_read,false) as team_is_read,
      message_stats.unread_messages,
      triage.manual_important,triage.reason as triage_reason,triage.classified_at,coalesce(triage.urgent,false) as urgent,
      coalesce(triage.manual_important,
        coalesce(triage.auto_important,false) or coalesce(triage.needs_review,false) or coalesce(task_stats.pending_task_count,0)>0
        or (triage.classified_at is null and c.conversation_type='FROM_MEMBERS'
          and coalesce(classification_effective.response_need,'') <> 'resolved_closed'
          and coalesce(classification_effective.priority='high' or classification_effective.response_need in
            ('reply_today','needs_refund_decision','needs_return_approval','needs_shipping_follow_up',
            'needs_inventory_check','needs_photos_evidence','escalate_to_manager','waiting_on_carrier','waiting_on_ebay'),false))
      ) as important,
      (message_stats.last_ack is not null and (message_stats.last_staff_reply is null or message_stats.last_ack>message_stats.last_staff_reply)
        and not message_stats.team_is_read) as ack_pending,$new$),
    -- A provider echo can report a read even when nobody on the team saw
    -- the inquiry. Keep the provider flag intact and project the local queue.
    ($old$'unread_count', p.unread_count,$old$,
     $new$'unread_count', case when p.ack_pending then greatest(p.unread_count,p.unread_messages) else p.unread_count end,$new$),
    ($old$'local_read_state', p.local_read_state,$old$,
     $new$'local_read_state', case when p.ack_pending then 'unread' else p.local_read_state end,$new$),
    ($old$select * from matched where v_team_read_state='all' or team_is_read=(v_team_read_state='read')$old$,
     $new$select * from matched where (v_team_read_state='all' or team_is_read=(v_team_read_state='read'))
       and (v_structured_filters->>'importantOnly' is distinct from 'true' or important)$new$),
    ($old$'unread',count(*) filter(where not team_is_read)) from matched$old$,
     $new$'unread',count(*) filter(where not team_is_read),
        'important',coalesce(sum(unread_messages) filter(where important),0)) from matched$new$),
    ('order by activity_at desc nulls last, id desc', $new$order by
      ((v_structured_filters->>'importantOnly') is not distinct from 'true' and urgent) desc nulls last, activity_at desc nulls last, id desc$new$),
    ('order by p.activity_at desc nulls last, p.id desc', $new$order by
          ((v_structured_filters->>'importantOnly') is not distinct from 'true' and p.urgent) desc nulls last, p.activity_at desc nulls last, p.id desc$new$),
    ($old$'activity_at',p.activity_at,$old$, $new$'activity_at',p.activity_at,
          'triage',jsonb_build_object('important',p.important,'manual',p.manual_important,
            'urgent',p.urgent,'reason',p.triage_reason,'classified_at',p.classified_at,'ack_pending',p.ack_pending),$new$)
  ) as changes(old_text,new_text) loop
    if position(change.old_text in definition)=0 then raise exception 'Mailbox query changed. Missing fragment %',change.old_text; end if;
    definition:=replace(definition,change.old_text,change.new_text);
  end loop;
  execute definition;
end $migration$;

notify pgrst,'reload schema';
commit;
