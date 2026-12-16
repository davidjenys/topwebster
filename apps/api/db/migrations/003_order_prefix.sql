-- 003: značka TopWebster → čísla zakázek TW-RRRR-NNNN. Čítač je společný, jen se doplní roky z případných TW- zakázek.
INSERT INTO order_counters (year, n)
  SELECT split_part(id, '-', 2)::int, max(split_part(id, '-', 3)::int) FROM orders WHERE id ~ '^TW-\d{4}-\d{4}$' GROUP BY 1
ON CONFLICT (year) DO UPDATE SET n = GREATEST(order_counters.n, EXCLUDED.n);
