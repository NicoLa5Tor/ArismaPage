-- 17TRACK follows Servientrega Colombia under carrier 100495 (its list tags it Ecuador, but its site is servientrega.com
-- and its phone is Bogotá's). Its tracking page also takes the guide in the address, so the shopper's link opens the
-- guide itself. Only filled where the store left them empty, so what the store typed is kept.
UPDATE carrier SET tracking_key = 100495, updated_at = now() WHERE code = 'servientrega' AND tracking_key IS NULL;
UPDATE carrier SET link_template = 'https://www.servientrega.com/wps/portal/rastreo-envio/detalle?id={guia}', updated_at = now()
  WHERE code = 'servientrega' AND link_template IS NULL;
