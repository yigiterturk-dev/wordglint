#!/bin/sh
# Yol hunisi: olay başına toplam (keybuda'daki GoatCounter). Kullanım: sh scripts/olcum.sh [gün=30]
D=$(printf '%d' "${1:-30}") || exit 1
ssh keybuda "docker exec goatcounter-gc-1 goatcounter db query \"
select p.path, sum(h.total) adet from hit_counts h join paths p using(path_id)
where p.path like 'yol/%/%' and h.hour >= datetime('now','-$D days') group by p.path order by p.path\""
