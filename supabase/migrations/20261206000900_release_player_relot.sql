-- When an admin releases an auctioned player from a squad, return their lot
-- to "unsold" so the purse is refunded and they can be re-auctioned.
create or replace function public.on_squad_player_released()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.lot_id is not null then
    update public.auction_lots
       set status = 'unsold', sold_to_team_id = null, sold_price = null,
           current_bid = null, current_team_id = null, closed_at = now()
     where id = old.lot_id and status = 'sold';
  end if;
  return old;
end;
$$;
create trigger squad_players_release after delete on public.squad_players
  for each row execute function public.on_squad_player_released();
