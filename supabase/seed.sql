-- Datos de demostración (no reales). Aplicar después del esquema.
with b as (
  insert into brands (name, whatsapp) values ('Tienda Bebés (demo)', '570000000000') returning id
), p as (
  insert into products (brand_id, name, description, price_cop)
  select id, 'Kit de bienvenida para bebé', 'Producto de ejemplo para probar el recorrido completo.', 99900 from b
  returning id, brand_id
), c as (
  insert into campaigns (brand_id, product_id, slug, internal_name, video_src, status)
  select brand_id, id, 'demo-bebes', 'Demo bebés', 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', 'published' from p
  returning id
)
insert into scheduled_comments (campaign_id, at_second, display_name, body)
select c.id, v.t, v.n, v.b from c, (values
  (2, 'Ana', '¡Bienvenidos al live! 👋'),
  (6, 'Ana', 'Hoy les muestro el kit completo'),
  (12, 'Equipo Bebés', 'Envío contra entrega a toda Colombia'),
  (20, 'Ana', 'Miren la calidad de la tela 😍'),
  (30, 'Equipo Bebés', 'Toca «Visitar tienda» para pedirlo')
) as v(t, n, b);
