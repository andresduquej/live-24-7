-- Revierte 20261012000018_live_suppressions (la cola de reenvíos y sus funciones). Las supresiones ya hechas en Live
-- (pedidos anonimizados, contactos borrados) NO se deshacen: no hay datos para restaurarlas.
drop function if exists suppression_retry(uuid);
drop function if exists suppression_finish(uuid, uuid, text, integer, timestamptz, text, text, date);
drop function if exists suppression_claim(integer, integer, uuid);
drop function if exists suppress_direct(uuid, text, text);
drop table if exists store_suppressions;
